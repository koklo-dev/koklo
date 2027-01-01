/**
 * Drawing a screen with a local agent (KO-804): the team launches a drawing session for one of the person's agent
 * tokens (KO-709), the agent finds it over MCP, reports its steps and pushes the HTML of each support, which saves a new
 * revision through `saveMockup` (sanitizer, Koklo's check). "L'agent dessine" is the session, not a state of the spec:
 * an abandoned session leaves the screen as it was. Every change emits `mockups.drawingChanged`, which the screens
 * follow live.
 */
import {
  Conflict,
  defineOperation,
  Forbidden,
  NotFound,
  type OperationContext,
  type RowOf,
  z,
} from "@koklo/kit";
import { type DrawingStep, mockupsDrawings } from "../db/tables.ts";
import {
  agentOf,
  DRAWING_STATES,
  isSilent,
  lastActivityOf,
  MAX_STEPS,
  mergeSteps,
  STEP_STATES,
} from "../domain/drawings.ts";
import { drawingInstructions } from "../domain/instructions.ts";
import { type Drawer, saveMockup } from "../domain/save.ts";
import { type DesignSupportRow, keptSupports, SUPPORT_IDS } from "../domain/screens.ts";
import { MOCKUP_KIND } from "../domain/spec.ts";
import { VersionId } from "../domain/stored.ts";
import { message } from "../messages.ts";
import { CheckLineOut, checkOut } from "./check.ts";
import { refuseClient } from "./screens.ts";

const SCREEN_ID = /^S-\d{2,4}$/;
export const ScreenId = z.string().trim().toUpperCase().regex(SCREEN_ID);

type DrawingRow = RowOf<typeof mockupsDrawings>;

/** A retouch asked of a drawer (KO-807): the person's words, and the element selected on the mockup (its data-k). */
export const RetouchRequest = z.object({
  request: z.string().trim().min(1).max(600),
  element: z.string().trim().min(1).max(80).nullable().optional(),
});

export const DrawingOut = z.object({
  id: z.uuid(),
  screen: z.string(),
  /** `agent` for a local agent (one of a person's agent tokens), `koklo` when Koklo draws (KO-805). */
  drawer: z.enum(["agent", "koklo"]),
  /** The token the session waits for, and its name ("Claude Code · poste de Léa"); null when Koklo draws. */
  token: z.object({ id: z.uuid(), name: z.string(), agent: z.string() }).nullable(),
  /** Who launched it: her display name, null for a former member. */
  startedBy: z.object({ name: z.string().nullable() }).nullable(),
  /** The steps the agent reported, in order: done, the current one, those still to come. */
  steps: z.array(z.object({ label: z.string(), state: z.enum(STEP_STATES), at: z.string() })),
  state: z.enum(DRAWING_STATES),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  /** Its last step, else its launch. */
  lastActivityAt: z.string(),
  /** Running with no step for 30 minutes: "L'agent ne répond plus". */
  silent: z.boolean(),
  /**
   * A retouch the team asked for (KO-807, "Envoyer à l'agent"): the person's words, the element selected on the
   * mockup (its data-k) or null, and the revision to start from. Null for a whole drawing.
   */
  retouch: z
    .object({ request: z.string(), element: z.string().nullable(), revision: z.number().int() })
    .nullable(),
});
export type DrawingRead = z.infer<typeof DrawingOut>;

/** A session as the operations give it; `names` holds the launchers' display names. */
function drawingOut(row: DrawingRow, names: ReadonlyMap<string, string>, now: Date): DrawingRead {
  const steps = (row.steps ?? []) as readonly DrawingStep[];
  const state = (DRAWING_STATES as readonly string[]).includes(row.state)
    ? (row.state as DrawingRead["state"])
    : "failed";
  const session = { startedAt: row.startedAt, steps };
  return {
    id: row.id,
    screen: row.screen,
    drawer: row.drawer === "koklo" ? "koklo" : "agent",
    token:
      row.tokenId && row.drawer !== "koklo"
        ? {
            id: row.tokenId,
            name: row.agentName ?? "",
            agent: agentOf(row.agentName ?? ""),
          }
        : null,
    startedBy: row.startedBy ? { name: names.get(row.startedBy) ?? null } : null,
    steps: steps.map((step) => ({
      label: step.label,
      state: step.state ?? "done",
      at: step.at,
    })),
    state,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
    lastActivityAt: lastActivityOf(session).toISOString(),
    silent: state === "running" && isSilent(session, now),
    retouch: row.request
      ? {
          request: row.request,
          element: row.requestElement ?? null,
          revision: row.fromRevision ?? 0,
        }
      : null,
  };
}

export async function drawingsOut(ctx: OperationContext, rows: readonly DrawingRow[]) {
  const ids = [...new Set(rows.flatMap((row) => (row.startedBy ? [row.startedBy] : [])))];
  const names = ids.length > 0 ? await ctx.people.names(ids) : new Map<string, string>();
  const now = new Date();
  return rows.map((row) => drawingOut(row, names, now));
}

/** `mockups.drawingChanged`: a session was launched, reported a step, was pushed or abandoned. */
export async function emitChanged(ctx: OperationContext, row: DrawingRow) {
  await ctx.emit("mockups.drawingChanged", {
    drawing: row.id,
    screen: row.screen,
    state: row.state,
    steps: (row.steps ?? []).length,
  });
}

/** The agent token calling, when an agent calls over MCP with a personal token. */
export const tokenOfActor = (ctx: OperationContext): string | null =>
  ctx.actor.kind === "agent" && !isKoklo(ctx) ? ctx.actor.agentId : null;

/** Koklo itself on its own door (its conversation): an agent, but no agent token. */
export const isKoklo = (ctx: OperationContext): boolean =>
  ctx.actor.kind === "agent" && ctx.actor.agentId === "koklo";

interface TokenRow {
  readonly id: string;
  readonly name: string;
  readonly revokedAt: unknown;
}

/** The person's own agent tokens, not revoked (`agents.listTokens`, the platform's operation, KO-709). */
export async function tokensOf(ctx: OperationContext): Promise<TokenRow[]> {
  const tokens = await ctx.call<TokenRow[]>("agents.listTokens", {});
  return tokens.filter((token) => !token.revokedAt);
}

/** The session by id in the call's project, or `NotFound`. */
async function sessionOf(ctx: OperationContext, projectId: string, id: string) {
  const [row] = await ctx.db.select(mockupsDrawings, { where: { id, projectId } });
  if (!row) {
    throw new NotFound({
      key: "mockups.error.noDrawing",
      message: `No drawing session ${id} in this project.`,
    });
  }
  return row;
}

/** Only a running session reports or is abandoned. */
function refuseEnded(row: DrawingRow) {
  if (row.state !== "running") {
    throw new Conflict({
      key: "mockups.error.drawingEnded",
      params: { id: row.screen },
      message: `The drawing of ${row.screen} is no longer running (${row.state}).`,
    });
  }
}

/** An agent reaches only the sessions that wait for its own token. */
function refuseOtherAgent(ctx: OperationContext, row: DrawingRow) {
  const token = tokenOfActor(ctx);
  if (token !== null && row.tokenId !== token) {
    throw new Forbidden({
      key: "mockups.error.otherAgent",
      params: { id: row.screen },
      message: `The drawing of ${row.screen} waits for another agent.`,
    });
  }
}

/** The screen's current revision (0 while it is not drawn). */
export async function currentRevisionOf(ctx: OperationContext, screenId: string): Promise<number> {
  const stored = (await ctx.spec.list(MOCKUP_KIND)).find((item) => item.key === screenId);
  return (stored?.data as { revision?: number } | undefined)?.revision ?? 0;
}

interface DesignScreensRead {
  readonly screens: readonly {
    readonly id: string;
    readonly title: string;
    readonly state: string;
    readonly dismissed: unknown;
  }[];
}

/** What opens a drawing session: the screen, who draws (a token of the caller's, or Koklo), and a retouch if any. */
export interface OpenDrawing {
  readonly projectId: string;
  readonly screenId: string;
  readonly drawer: "agent" | "koklo";
  readonly tokenId?: string | undefined;
  /** A retouch asked of the drawer (KO-807): the person's words and the element selected, if any. */
  readonly retouch?:
    | { readonly request: string; readonly element?: string | null | undefined }
    | undefined;
}

/**
 * Opens a drawing session (`mockups.startDrawing`, and `mockups.askRetouch` for a local agent, KO-807): the screen must
 * be on the validated list and the token the caller's own; a session already running on the screen is abandoned. A
 * retouch remembers the revision it starts from.
 */
export async function openDrawing(ctx: OperationContext, input: OpenDrawing): Promise<DrawingRead> {
  await refuseClient(ctx);
  const koklo = input.drawer === "koklo";
  const [screens, tokens] = await Promise.all([
    ctx.call<DesignScreensRead>("design.screens", { projectId: input.projectId }),
    koklo ? Promise.resolve([]) : tokensOf(ctx),
  ]);
  const screen = screens.screens.find(
    (item) => item.id === input.screenId && !item.dismissed && item.state !== "proposed",
  );
  if (!screen) {
    throw new NotFound({
      key: "mockups.error.noScreen",
      params: { id: input.screenId },
      message: `${input.screenId} is not on the validated list of screens.`,
    });
  }
  const token = koklo ? undefined : tokens.find((item) => item.id === input.tokenId);
  if (!koklo && !token) {
    throw new NotFound({
      key: "mockups.error.noToken",
      message: "No such agent token of yours: create one in the Settings' Agents page.",
    });
  }
  const now = new Date();
  const running = await ctx.db.select(mockupsDrawings, {
    where: { projectId: input.projectId, screen: input.screenId, state: "running" },
  });
  for (const before of running) {
    const [ended] = await ctx.db.update(
      mockupsDrawings,
      { id: before.id },
      { state: "abandoned", endedAt: now },
    );
    if (ended) await emitChanged(ctx, ended);
  }
  const row = await ctx.db.insert(mockupsDrawings, {
    projectId: input.projectId,
    screen: input.screenId,
    drawer: input.drawer,
    // Koklo's session keeps the agent token that asked for it, if one did: only that agent reports on it.
    ...(token
      ? { tokenId: token.id, agentName: token.name }
      : tokenOfActor(ctx)
        ? { tokenId: tokenOfActor(ctx) as string }
        : {}),
    startedBy: ctx.actor.kind === "system" ? null : ctx.actor.userId,
    ...(input.retouch
      ? {
          request: input.retouch.request,
          ...(input.retouch.element ? { requestElement: input.retouch.element } : {}),
          fromRevision: await currentRevisionOf(ctx, input.screenId),
        }
      : {}),
    steps: [],
    state: "running",
    startedAt: now,
  });
  await emitChanged(ctx, row);
  const [out] = await drawingsOut(ctx, [row]);
  return out as DrawingRead;
}

export const startDrawing = defineOperation({
  id: "mockups.startDrawing",
  summary:
    'Launches the drawing of a screen by a local agent (KO-804, "Lancer le dessin"): opens a drawing session that waits for one of the caller\'s own agent tokens (`tokenId`, from agents.listTokens, not revoked), which the agent finds with mockups.drawings. A session already running on the screen is abandoned. The screen shows "L\'agent dessine" until the agent pushes (mockups.push) or the session is abandoned; the screen\'s own state does not change. `drawer` `koklo` opens the session mockups.draw follows while Koklo draws (KO-805); to have Koklo draw a screen, call mockups.draw, not this. Team only.',
  permission: "design.write",
  effect: "write",
  input: z
    .object({
      projectId: z.uuid(),
      screenId: ScreenId,
      tokenId: z.uuid().optional(),
      drawer: z.enum(["agent", "koklo"]).default("agent"),
      /** A retouch asked of the drawer (KO-807): use mockups.askRetouch, which opens the session with it. */
      retouch: RetouchRequest.optional(),
    })
    .refine((input) => input.drawer === "koklo" || input.tokenId !== undefined, {
      message: "A local agent's drawing needs the agent token it waits for (tokenId).",
      path: ["tokenId"],
    }),
  output: DrawingOut,
  async run({ input, ctx }) {
    return openDrawing(ctx, input);
  },
  log: ({ output }) =>
    output.drawer === "koklo"
      ? message("mockups.log.kokloStarted", { screen: output.screen })
      : message("mockups.log.drawingStarted", {
          screen: output.screen,
          agent: output.token?.name ?? "",
        }),
});

export const abandonDrawing = defineOperation({
  id: "mockups.abandonDrawing",
  summary:
    'Abandons a running drawing session (KO-804, "Abandonner", typically when the agent stopped answering): the screen goes back to where it stood, nothing of the session is kept in the spec. An agent may abandon only a session that waits for its own token. Team only.',
  permission: "design.write",
  effect: "write",
  input: z.object({ projectId: z.uuid(), drawingId: z.uuid() }),
  output: DrawingOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const row = await sessionOf(ctx, input.projectId, input.drawingId);
    refuseEnded(row);
    refuseOtherAgent(ctx, row);
    const [ended] = await ctx.db.update(
      mockupsDrawings,
      { id: row.id },
      { state: "abandoned", endedAt: new Date() },
    );
    const done = ended ?? row;
    await emitChanged(ctx, done);
    const [out] = await drawingsOut(ctx, [done]);
    return out as DrawingRead;
  },
  log: ({ output }) => message("mockups.log.drawingAbandoned", { screen: output.screen }),
});

export const reportDrawing = defineOperation({
  id: "mockups.reportDrawing",
  summary:
    'Reports the steps of a running drawing session (KO-804), for the agent drawing the screen: the whole list of steps each time, in order, in the team\'s language, each `done`, `current` (the one being done) or `next` (still to come), for instance "A lu la charte validée" done, "Dessine sur téléphone" current, "Puis sur ordinateur" next. The team sees them live in the Agent tab; a session with no report for 30 minutes shows as silent. `failed` ends the session when the drawer gives up: the screen stays as it was. An agent reports only on a session that waits for its own token (see mockups.drawings).',
  permission: "design.write",
  effect: "write",
  logWindowMinutes: 60,
  input: z.object({
    projectId: z.uuid(),
    drawingId: z.uuid(),
    steps: z
      .array(
        z.object({
          label: z.string().trim().min(1).max(120),
          state: z.enum(STEP_STATES).default("done"),
        }),
      )
      .min(1)
      .max(MAX_STEPS),
    /** The drawer gives up: the session ends as failed and the screen stays as it was. */
    failed: z.boolean().default(false),
  }),
  output: DrawingOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const row = await sessionOf(ctx, input.projectId, input.drawingId);
    refuseEnded(row);
    refuseOtherAgent(ctx, row);
    const now = new Date();
    const steps = mergeSteps(row.steps ?? [], input.steps, now);
    const ended = input.failed ? { state: "failed", endedAt: now } : {};
    const [updated] = await ctx.db.update(mockupsDrawings, { id: row.id }, { steps, ...ended });
    const done = updated ?? { ...row, steps, ...ended };
    await emitChanged(ctx, done);
    const [out] = await drawingsOut(ctx, [done]);
    return out as DrawingRead;
  },
  log: ({ output }) =>
    output.state === "failed"
      ? message("mockups.log.drawingFailed", { screen: output.screen })
      : message("mockups.log.drawingReported", { screen: output.screen }),
});

export const listDrawings = defineOperation({
  id: "mockups.drawings",
  summary:
    "Lists the running drawing sessions (KO-804). Called by a local agent with its personal token, it gives the sessions that wait for that token: the screens the team asked it to draw. Then read each screen's sheet and the drawing instructions (design.brief, or `koklo design pull S-05`), report steps with mockups.reportDrawing and send the HTML with mockups.push (or `koklo design push S-05`). Called by a person, every running session of the project. `screenId` keeps one screen's. Each session: the screen, the token it waits for and its name, who launched it, the steps reported, when it started, its last sign of life, whether it is silent (no step for 30 minutes), and `retouch` when the team asked for a retouch (KO-807: the person's request, the data-k of the element selected, the revision to start from: change only what is asked, from that revision's documents). Team only.",
  permission: "design.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), screenId: ScreenId.optional() }),
  output: z.object({ drawings: z.array(DrawingOut) }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const token = tokenOfActor(ctx);
    const rows = await ctx.db.select(mockupsDrawings, {
      where: {
        projectId: input.projectId,
        state: "running",
        ...(input.screenId ? { screen: input.screenId } : {}),
        // An agent finds the sessions that wait for it to draw, not the ones where it asked Koklo to draw.
        ...(token ? { tokenId: token, drawer: "agent" } : {}),
      },
      orderBy: [{ column: "startedAt", direction: "asc" }],
    });
    return { drawings: await drawingsOut(ctx, rows) };
  },
});

export const Documents = z
  .object({
    phone: z.string().optional(),
    desktop: z.string().optional(),
    tablet: z.string().optional(),
  })
  .refine((documents) => SUPPORT_IDS.some((id) => typeof documents[id] === "string"), {
    message: "Send the HTML of at least one support.",
  });

export const PushOut = z.object({
  screen: z.string(),
  revision: z.number().int(),
  /** The supports the revision holds: those sent, and those kept from the revision before. */
  supports: z.array(z.enum(SUPPORT_IDS)),
  /** What the sanitizer removed, per support sent. */
  removed: z.object({
    phone: z.array(z.string()).optional(),
    desktop: z.array(z.string()).optional(),
    tablet: z.array(z.string()).optional(),
  }),
  /** The screen's state before the push; it is `to_review` after. */
  previousState: z.string(),
  /** Koklo's check of the new revision, as stored with it (the layout is measured by the screens). */
  check: z.object({ lines: z.array(CheckLineOut) }),
  /** The drawing session the push ended; null when none was running for it. */
  drawing: z.uuid().nullable(),
  /** The later version it was saved for (KO-810: the screen's version is locked); null: the screen's own. */
  versionId: z.string().nullable(),
});
export type PushRead = z.infer<typeof PushOut>;

export const pushMockup = defineOperation({
  id: "mockups.push",
  summary:
    "Sends a screen's mockup drawn by a local agent (KO-804, what `koklo design push S-05` calls): the plain HTML document of each support drawn (phone, desktop, tablet; at least one, 512 KB at most each), written with the charte's tokens and the keys Koklo reads (data-k, data-criterion, data-state, data-goto; see the instructions in design.brief). Saves a new revision drawn by the agent (named after its token), sanitized (scripts, event attributes and external URLs removed, and said), sets the screen back to \"to review\", ends the drawing session waiting for the token and returns Koklo's check of the revision: fix its warnings and push again when you can. A support not sent keeps its previous document. `address` is the page's address the desktop's browser bar shows (without its scheme). A mockup follows its screen's versions (KO-810): `versionId` (0.2.0) draws it for that version, and a screen whose version is signed or its Design frozen is drawn for the next open version (`versionId` in the answer says which). Team only; needs design.write.",
  permission: "design.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    screenId: ScreenId,
    documents: Documents,
    address: z.string().trim().min(1).max(200).optional(),
    /** The version it is drawn for (`0.2.0`, KO-810); left out, the screen's own (the next open one if it is locked). */
    versionId: VersionId.optional(),
  }),
  output: PushOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const token = tokenOfActor(ctx);
    const running = await ctx.db.select(mockupsDrawings, {
      where: { projectId: input.projectId, screen: input.screenId, state: "running" },
      orderBy: [{ column: "startedAt", direction: "desc" }],
    });
    const session = token
      ? running.find((row) => row.tokenId === token && row.drawer !== "koklo")
      : running[0];
    let drawnBy: Drawer;
    if (session?.agentName) drawnBy = { kind: "agent", name: session.agentName };
    else if (token) {
      const own = (await tokensOf(ctx)).find((item) => item.id === token);
      drawnBy = { kind: "agent", name: own?.name ?? "" };
    } else {
      const userId = ctx.actor.kind === "system" ? null : ctx.actor.userId;
      const names = userId ? await ctx.people.names([userId]) : new Map<string, string>();
      drawnBy = { kind: "person", name: (userId && names.get(userId)) || "" };
    }
    const documents = Object.fromEntries(
      SUPPORT_IDS.flatMap((id) => {
        const html = input.documents[id];
        return typeof html === "string" ? [[id, html]] : [];
      }),
    );
    const saved = await saveMockup(ctx, {
      screen: input.screenId,
      documents,
      drawnBy,
      ...(input.address ? { address: input.address.replace(/^[a-z]+:\/\//i, "") } : {}),
      versionId: input.versionId,
    });
    if (session) {
      const [ended] = await ctx.db.update(
        mockupsDrawings,
        { id: session.id },
        { state: "pushed", endedAt: new Date() },
      );
      await emitChanged(ctx, ended ?? session);
    }
    return {
      screen: saved.screen,
      revision: saved.revision,
      supports: saved.supports,
      removed: saved.removed,
      previousState: saved.previousState,
      check: checkOut(saved.check) ?? { lines: [] },
      drawing: session?.id ?? null,
      versionId: saved.versionId,
    };
  },
  log: ({ output }) =>
    message("mockups.log.pushed", { screen: output.screen, revision: output.revision }),
});

export const readInstructions = defineOperation({
  id: "mockups.instructions",
  summary:
    "Gives the drawing instructions for a screen (KO-804), in English, for the agent that draws its mockup: the supports kept and their widths, the HTML document's rules (static, the charte's tokens as CSS variables, only the charte's colours and fonts, no script, no external URL, 512 KB at most), the keys Koklo reads (data-k, data-criterion, data-state, data-goto), how to report steps and how to push (`koklo design push S-05` or mockups.push). design.brief gives them with the screen's sheet. Team only.",
  permission: "design.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), screenId: ScreenId }),
  output: z.object({ screen: z.string(), instructions: z.string() }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const supports = await ctx
      .call<{ supports: DesignSupportRow[] }>("design.supports", { projectId: input.projectId })
      .then((read) => keptSupports(read.supports))
      .catch(() => []);
    return {
      screen: input.screenId,
      instructions: drawingInstructions({
        screen: input.screenId,
        supports: supports.map((support) => ({ id: support.id, width: support.width })),
      }),
    };
  },
});
