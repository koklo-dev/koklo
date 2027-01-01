/**
 * Koklo draws a screen (KO-805, `Dessiner avec Koklo`): with the organization's AI, Koklo reads the screen's brief (the
 * charte, the features and their criteria, the data, the neighbouring screens' mockups) and writes the HTML of each
 * support kept. The drawing is a drawing session by Koklo (`mockups_drawings`, drawer `koklo`): the Agent tab says
 * "Koklo dessine" with its steps, live, as for a local agent (KO-804). The result goes through `saveMockup` (sanitizer,
 * Koklo's check); when the check finds what Koklo can fix (a colour outside the charte, a criterion, a text or a state
 * missing), Koklo draws once more with the findings. A failure ends the session as failed and leaves the screen as it
 * was: the person reads why in Koklo's words.
 *
 * The model runs in `prepare`, before the write's transaction opens (it may take a minute): the session is opened and
 * its steps reported there through the module's own operations (`ctx.call`, each in its own transaction, so the steps
 * reach the screens while Koklo draws). `run` saves the revision and ends the session in one transaction.
 */
import {
  askKoklo,
  type BoundMessages,
  bindMessages,
  Conflict,
  defineOperation,
  Invalid,
  type OperationContext,
  z,
} from "@koklo/kit";
import { drawInstructions } from "../agent/instructions.ts";
import { mockupsDrawings } from "../db/tables.ts";
import { checkMockup } from "../domain/check.ts";
import {
  type DrawBrief,
  type DrawCharte,
  type DrawFeature,
  type Drawing,
  type DrawNeighbour,
  type DrawSheet,
  drawingOf,
  drawSchemaOf,
  drawSources,
  fixableFindings,
  MAX_NEIGHBOURS,
  retryData,
} from "../domain/draw.ts";
import { retouchData } from "../domain/retouch.ts";
import { DOCUMENT_MAX_BYTES, sanitizeDocument } from "../domain/sanitize.ts";
import { type Drawer, saveMockup } from "../domain/save.ts";
import { SUPPORT_IDS, type SupportId } from "../domain/screens.ts";
import { VersionId } from "../domain/stored.ts";
import { message, mockupsMessages } from "../messages.ts";
import { checkOut } from "./check.ts";
import {
  Documents,
  type DrawingRead,
  emitChanged,
  isKoklo,
  PushOut,
  ScreenId,
  tokenOfActor,
  tokensOf,
} from "./drawings.ts";
import type { MockupRead } from "./mockup.ts";
import type { ScreensRead } from "./screens.ts";
import { refuseClient } from "./screens.ts";

/** What Koklo reads of the screen's sheet (`design.brief`). */
interface BriefRead {
  readonly screen: {
    readonly id: string;
    readonly title: string;
    readonly purpose: string;
    readonly journey: { readonly title: string } | null;
  };
  readonly system: { readonly state: string } | null;
  readonly components: readonly { readonly name: string; readonly role: string | null }[];
  readonly texts: readonly string[];
  readonly states: readonly string[];
  readonly data: { readonly fields: readonly string[] };
  readonly features: readonly {
    readonly id: string;
    readonly title: string | null;
    readonly criteria: number | null;
  }[];
  readonly notes: readonly { readonly support: SupportId; readonly text: string }[];
  readonly supports: readonly { readonly id: SupportId; readonly width: number }[];
}

interface SystemRead {
  readonly system: {
    readonly colors: readonly {
      readonly name: string;
      readonly value: string;
      readonly usage: string;
    }[];
    readonly typography: { readonly titles: Typeface; readonly text: Typeface };
  } | null;
}

interface Typeface {
  readonly font: string;
  readonly fallback: string;
  readonly weight: number;
  readonly sizes: Partial<Record<SupportId, number>>;
  readonly lineHeight: number;
}

export const DrawOut = PushOut.extend({
  /** Who drew the revision: Koklo, or the agent or person who passed the documents. */
  drawnBy: z.object({ kind: z.enum(["agent", "koklo", "person"]), name: z.string() }),
  /** Koklo drew a second time, with the findings of its check of the first drawing. */
  retried: z.boolean(),
  /** Koklo's sentence on what it drew, in the person's language; empty when it gave none. */
  summary: z.string(),
  /** Texts to read next to the drawing, in the person's language. */
  notices: z.array(z.string()),
});
export type DrawRead = z.infer<typeof DrawOut>;

export interface Prepared {
  readonly documents: Partial<Record<SupportId, string>>;
  readonly drawnBy: Drawer;
  /** The session Koklo drew in; null when the caller passed the documents (Koklo in its conversation). */
  readonly session: { readonly id: string; readonly steps: readonly Step[] } | null;
  readonly retried: boolean;
  readonly summary: string;
  readonly notices: readonly string[];
}

type Step = { readonly label: string; readonly state: "done" | "current" | "next" };

/** The features' criteria in order, through `functional.get`; null for one the Functional spec cannot give. */
async function featuresOf(ctx: OperationContext, brief: BriefRead): Promise<DrawFeature[]> {
  return Promise.all(
    brief.features.map(async (feature) => {
      try {
        const read = await ctx.call<{
          feature: { title: string; criteria: { text: string }[] };
        }>("functional.get", { projectId: ctx.projectId, feature: feature.id });
        return {
          id: feature.id,
          title: read.feature.title,
          criteria: read.feature.criteria.map((criterion) => criterion.text),
        };
      } catch {
        return { id: feature.id, title: feature.title, criteria: null };
      }
    }),
  );
}

/**
 * The screens before and after this one in its journey (`mockups.screens`), with the HTML of their mockup on their
 * main support when drawn (`mockups.mockup`): Koklo keeps their header, spacing and components.
 */
async function neighboursOf(ctx: OperationContext, screenId: string): Promise<DrawNeighbour[]> {
  try {
    const screens = await ctx.call<ScreensRead>("mockups.screens", { projectId: ctx.projectId });
    const journey = screens.journeys.find((line) =>
      line.screens.some((screen) => screen.id === screenId),
    );
    if (!journey) return [];
    const index = journey.screens.findIndex((screen) => screen.id === screenId);
    const around = [
      { screen: journey.screens[index - 1], place: "before" as const },
      { screen: journey.screens[index + 1], place: "after" as const },
    ].flatMap((item) => (item.screen ? [{ ...item, screen: item.screen }] : []));
    return Promise.all(
      around.slice(0, MAX_NEIGHBOURS).map(async ({ screen, place }) => {
        const base = { id: screen.id, title: screen.title, place };
        if (!screen.mockup) return { ...base, support: null, html: null };
        const read = await ctx
          .call<MockupRead>("mockups.mockup", { projectId: ctx.projectId, screenId: screen.id })
          .catch(() => null);
        const document = read?.mockup?.documents.find((item) => item.html !== null);
        return { ...base, support: document?.support ?? null, html: document?.html ?? null };
      }),
    );
  } catch {
    return [];
  }
}

/** The charte as Koklo reads it, through `design.system`; null while the Design has none. */
async function charteOf(ctx: OperationContext): Promise<DrawCharte | null> {
  const read = await ctx
    .call<SystemRead>("design.system", { projectId: ctx.projectId })
    .catch(() => null);
  const system = read?.system;
  if (!system) return null;
  return {
    colors: system.colors.map((color) => ({ ...color })),
    titles: { ...system.typography.titles },
    text: { ...system.typography.text },
  };
}

type Words = BoundMessages<typeof mockupsMessages>;

/** The supports in the person's words: "téléphone et ordinateur". */
function supportsLine(m: Words, supports: readonly SupportId[]): string {
  const names = supports.map((id) =>
    id === "phone"
      ? m["mockups.koklo.supportPhone"]()
      : id === "desktop"
        ? m["mockups.koklo.supportDesktop"]()
        : m["mockups.koklo.supportTablet"](),
  );
  if (names.length <= 1) return names[0] ?? "";
  return m["mockups.koklo.and"]({ first: names.slice(0, -1).join(", "), last: names.at(-1) ?? "" });
}

/** The screen's sheet as Koklo reads it. */
function sheetOf(brief: BriefRead): DrawSheet {
  return {
    id: brief.screen.id,
    title: brief.screen.title,
    purpose: brief.screen.purpose,
    journey: brief.screen.journey?.title ?? null,
    texts: brief.texts,
    states: brief.states,
    data: brief.data.fields,
    components: brief.components,
    notes: brief.notes,
  };
}

/** The steps of what Koklo read: `A lu la charte validée`, "A lu F-016, F-011 et 5 critères", the neighbours. */
function readSteps(m: Words, brief: DrawBrief, charteValidated: boolean): Step[] {
  const { charte, features, neighbours } = brief;
  const criteria = features.reduce((sum, feature) => sum + (feature.criteria?.length ?? 0), 0);
  const charteLabel = !charte
    ? m["mockups.koklo.stepNoCharte"]()
    : charteValidated
      ? m["mockups.koklo.stepCharteValidated"]()
      : m["mockups.koklo.stepCharte"]();
  const featuresLabel =
    features.length === 0
      ? m["mockups.koklo.stepNoFeature"]()
      : m["mockups.koklo.stepFeatures"]({
          features: features.map((feature) => feature.id).join(", "),
          count: criteria,
        });
  return [
    { label: charteLabel, state: "done" },
    { label: featuresLabel, state: "done" },
    ...(neighbours.some((neighbour) => neighbour.html)
      ? [{ label: m["mockups.koklo.stepNeighbours"](), state: "done" as const }]
      : []),
  ];
}

/** The check of a drawing, as `saveMockup` will compute it: sanitized documents against the charte and the sheet. */
function checkOf(drawing: Drawing, brief: BriefRead, charte: DrawCharte | null) {
  const documents: Partial<Record<SupportId, string>> = {};
  for (const id of SUPPORT_IDS) {
    const html = drawing.documents[id];
    if (html === undefined) continue;
    const clean = sanitizeDocument(html);
    if (!clean.ok) {
      throw new Invalid({
        key: "mockups.error.tooLarge",
        params: {
          support: id,
          size: Math.ceil(clean.bytes / 1024),
          max: Math.ceil(DOCUMENT_MAX_BYTES / 1024),
        },
        message: `Koklo's ${id} document is larger than 512 KB.`,
      });
    }
    documents[id] = clean.html;
  }
  return checkMockup({
    documents,
    charte: charte
      ? {
          colors: charte.colors.map((color) => color.value),
          fonts: [charte.titles.font, charte.text.font],
          fallbacks: [charte.titles.fallback, charte.text.fallback],
        }
      : null,
    texts: brief.texts,
    features: brief.features.map((feature) => ({ id: feature.id, criteria: feature.criteria })),
    states: brief.states,
  });
}

/** Who drew documents passed by the caller: Koklo in its conversation, a local agent by its token, or the person. */
export async function callerDrawer(ctx: OperationContext): Promise<Drawer> {
  if (isKoklo(ctx)) return { kind: "koklo", name: "Koklo" };
  const token = tokenOfActor(ctx);
  if (token) {
    const own = (await tokensOf(ctx).catch(() => [])).find((item) => item.id === token);
    return { kind: "agent", name: own?.name ?? "" };
  }
  const userId = ctx.actor.kind === "system" ? null : ctx.actor.userId;
  const names = userId ? await ctx.people.names([userId]) : new Map<string, string>();
  return { kind: "person", name: (userId && names.get(userId)) || "" };
}

/** What Koklo is asked to draw: the screen, a direction, a depth, or the documents the caller drew itself. */
export interface KokloDrawInput {
  readonly projectId: string;
  readonly screenId: string;
  readonly direction: string;
  readonly depth?: "essential" | "complete" | undefined;
  readonly documents?: Partial<Record<SupportId, string>> | undefined;
  /** The version it is drawn for (`0.2.0`, KO-810); left out, the screen's own. */
  readonly versionId?: string | undefined;
}

/** A retouch Koklo draws (KO-807): the person's words, the element selected, the revision it starts from. */
export interface KokloRetouch {
  readonly request: string;
  readonly element: string | null;
  readonly revision: number;
  readonly documents: Partial<Record<SupportId, string>>;
}

/**
 * Koklo draws the screen (the `prepare` of `mockups.draw` and of `mockups.askRetouch`, KO-807): the session is opened
 * and its steps reported through the module's own operations, the model is asked (once more with the check's
 * findings), and the documents go to `saveKokloDrawing`. A retouch starts from the current revision's documents and
 * gives Koklo the person's request. Documents passed by the caller are saved as they are.
 */
export async function kokloDrawing(
  ctx: OperationContext,
  input: KokloDrawInput,
  retouch?: KokloRetouch,
): Promise<Prepared> {
  await refuseClient(ctx);
  if (input.documents) {
    const documents = Object.fromEntries(
      SUPPORT_IDS.flatMap((id) => {
        const html = input.documents?.[id];
        return typeof html === "string" ? [[id, html]] : [];
      }),
    );
    return {
      documents,
      drawnBy: await callerDrawer(ctx),
      session: null,
      retried: false,
      summary: "",
      notices: [],
    };
  }
  // Koklo's own door is a model run already: Koklo draws in its conversation and passes the documents.
  if (isKoklo(ctx)) {
    throw new Invalid({
      key: "kit.error.agentNested",
      message: "Koklo's door never nests a model run: pass the documents you drew.",
    });
  }
  const opened = await ctx.call<DrawingRead>("mockups.startDrawing", {
    projectId: input.projectId,
    screenId: input.screenId,
    drawer: "koklo",
    ...(retouch ? { retouch: { request: retouch.request, element: retouch.element } } : {}),
  });
  // The steps are stored as the person reads them, in their language, as a local agent reports its own: the module's
  // own catalog, which the platform's translator does not hold.
  const m = bindMessages(mockupsMessages, ctx.locale);
  let steps: Step[] = [];
  const report = async (next: Step[], failed = false) => {
    // A step is a line of at most 120 characters (`mockups.reportDrawing`).
    steps = next.map((step) =>
      step.label.length > 120 ? { ...step, label: `${step.label.slice(0, 119)}…` } : step,
    );
    await ctx.call("mockups.reportDrawing", {
      projectId: input.projectId,
      drawingId: opened.id,
      steps,
      failed,
    });
  };
  try {
    const [brief, charte] = await Promise.all([
      ctx.call<BriefRead>("design.brief", {
        projectId: input.projectId,
        screenId: input.screenId,
        ...(input.versionId ? { versionId: input.versionId } : {}),
      }),
      charteOf(ctx),
    ]);
    const [features, neighbours] = await Promise.all([
      featuresOf(ctx, brief),
      neighboursOf(ctx, input.screenId),
    ]);
    const supports = brief.supports.map((support) => support.id);
    const drawnSupports = supports.length > 0 ? supports : (["phone", "desktop"] as SupportId[]);
    const drawBrief: DrawBrief = {
      sheet: sheetOf(brief),
      charte,
      features,
      supports: brief.supports.map(({ id, width }) => ({ id, width })),
      neighbours,
    };
    const read = readSteps(m, drawBrief, brief.system?.state === "validated");
    const drawLabel = retouch
      ? m["mockups.koklo.stepRetouch"]({
          revision: retouch.revision,
          supports: supportsLine(m, drawnSupports),
        })
      : m["mockups.koklo.stepDraw"]({ supports: supportsLine(m, drawnSupports) });
    const checkLabel = m["mockups.koklo.stepCheck"]();
    await report([
      ...read,
      { label: drawLabel, state: "current" },
      { label: checkLabel, state: "next" },
    ]);
    const schema = drawSchemaOf(drawnSupports);
    const sources = drawSources(drawBrief);
    const ask = async (replaces?: string) => {
      const outcome = await askKoklo(ctx, {
        module: "mockups",
        instructions: drawInstructions,
        schema,
        request: retouch ? retouch.request : input.direction,
        ...(input.depth ? { depth: input.depth } : {}),
        sources,
        ...(replaces ? { replaces } : {}),
        size: "document",
      });
      if (outcome.status === "refused") {
        throw new Invalid({ key: outcome.messageKey, message: "An AI key was pasted" });
      }
      return { drawing: drawingOf(outcome.output, drawnSupports), notices: outcome.notices };
    };
    const first = await ask(retouch ? retouchData(retouch) : undefined);
    if (!first.drawing) {
      throw new Invalid({
        key: "mockups.error.drawingInvalid",
        message: "Koklo's answer is not one HTML document per support.",
      });
    }
    let drawing: Drawing = first.drawing;
    let notices = [...first.notices];
    let retried = false;
    const findings = fixableFindings(checkOf(drawing, brief, charte));
    if (findings.length > 0) {
      // One retry with the check's findings; a second answer out of shape keeps the first drawing.
      retried = true;
      await report([
        ...read,
        { label: drawLabel, state: "done" },
        { label: checkLabel, state: "done" },
        {
          label: m["mockups.koklo.stepRetry"]({ count: findings.length }),
          state: "current",
        },
      ]);
      const second = await ask(retryData(drawing, findings));
      if (second.drawing) {
        drawing = second.drawing;
        notices = [...new Set([...notices, ...second.notices])];
      }
      checkOf(drawing, brief, charte);
    }
    await report(steps.map((step) => ({ ...step, state: "done" as const })));
    return {
      documents: drawing.documents,
      drawnBy: { kind: "koklo", name: "Koklo" },
      session: { id: opened.id, steps },
      retried,
      summary: drawing.summary,
      notices: notices.map((key) => ctx.t(key)),
    };
  } catch (error) {
    // The session ends as failed and the screen stays as it was; the person reads why from the error.
    await report(
      steps.length > 0 ? steps : [{ label: m["mockups.koklo.stepFailed"](), state: "done" }],
      true,
    ).catch(() => undefined);
    throw error;
  }
}

/** Saves what Koklo drew (the `run` of `mockups.draw` and `mockups.askRetouch`) and ends its session as pushed. */
export async function saveKokloDrawing(
  ctx: OperationContext,
  input: {
    readonly projectId: string;
    readonly screenId: string;
    readonly versionId?: string | undefined;
  },
  prepared: Prepared,
): Promise<DrawRead> {
  const { documents, drawnBy, session, retried, summary, notices } = prepared;
  await refuseClient(ctx);
  if (session) {
    // Read again in the write's transaction: someone may have relaunched or abandoned it while Koklo drew.
    const [row] = await ctx.db.select(mockupsDrawings, {
      where: { id: session.id, projectId: input.projectId },
    });
    if (row?.state !== "running") {
      throw new Conflict({
        key: "mockups.error.drawingEnded",
        params: { id: input.screenId },
        message: `The drawing of ${input.screenId} was ended while Koklo drew it.`,
      });
    }
  }
  let saved: Awaited<ReturnType<typeof saveMockup>>;
  try {
    saved = await saveMockup(ctx, {
      screen: input.screenId,
      documents,
      drawnBy,
      versionId: input.versionId,
    });
  } catch (error) {
    // This transaction rolls back: the session ends as failed in its own, and the screen stays as it was (KO-1236
    // aside: `design.markScreenDrawn` runs in its own transaction too).
    if (session) {
      await ctx
        .call("mockups.reportDrawing", {
          projectId: input.projectId,
          drawingId: session.id,
          steps: session.steps,
          failed: true,
        })
        .catch(() => undefined);
    }
    throw error;
  }
  if (session) {
    const [ended] = await ctx.db.update(
      mockupsDrawings,
      { id: session.id },
      { state: "pushed", endedAt: new Date() },
    );
    if (ended) await emitChanged(ctx, ended);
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
    drawnBy,
    retried,
    summary,
    notices: [...notices],
  };
}

export const drawMockup = defineOperation({
  id: "mockups.draw",
  summary:
    'Koklo draws a screen\'s mockup (KO-805, "Dessiner avec Koklo") with the organization\'s AI: it reads the screen\'s sheet (exact texts, states to code, data, notes per support), the charte, the features and their acceptance criteria and the neighbouring screens\' mockups, and writes one plain HTML document per support kept, proportionate (depth `essential` by default, or `complete`; `direction` is an optional sentence such as "plus aéré"). It runs as a drawing session by Koklo whose steps the team follows live (mockups.drawings), saves a new revision drawn by Koklo (sanitized, checked, the screen back to "to review") and, when Koklo\'s check finds a colour outside the charte or a criterion, text or state missing, draws once more with the findings. It returns the revision, what the sanitizer removed, the check, and whether Koklo drew twice. `versionId` (0.2.0) draws the screen as that version has it (KO-810); a screen whose version is signed or its Design frozen is drawn for the next open version. On a failure (no AI key, the provider refused, an answer too long) the session ends as failed and the screen stays as it was. Koklo in its conversation (and a local agent that wants to) draws the documents itself and passes them as `documents` (the HTML of each support, see the instructions in design.brief). Team only; needs design.write.',
  permission: "design.write",
  effect: "write",
  asksKoklo: true,
  input: z.object({
    projectId: z.uuid(),
    screenId: ScreenId,
    direction: z.string().trim().max(300).default(""),
    depth: z.enum(["essential", "complete"]).optional(),
    documents: Documents.optional(),
    /** The version it is drawn for (`0.2.0`, KO-810); left out, the screen's own (the next open one if it is locked). */
    versionId: VersionId.optional(),
  }),
  output: DrawOut,
  // The model's calls run here, before the write's transaction opens: they may take a minute each.
  prepare: ({ input, ctx }) => kokloDrawing(ctx, input),
  run: ({ input, ctx, prepared }) => saveKokloDrawing(ctx, input, prepared as Prepared),
  log: ({ output }) =>
    output.drawnBy.kind === "koklo"
      ? message("mockups.log.drawnByKoklo", { screen: output.screen, revision: output.revision })
      : message("mockups.log.pushed", { screen: output.screen, revision: output.revision }),
});
