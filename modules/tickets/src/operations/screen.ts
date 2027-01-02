/**
 * The screen check (KO-908, boards FinTicketsEcart and FinTicketsComparer): what Marie validated is what gets built.
 * `koklo tickets screen push TK-112` (or an agent over MCP) measures the mockup and the built page in one browser and
 * sends both sets of boxes with a capture; Koklo compares them (a pure function, `compareScreens`) against the Design's
 * `driftLimit`, stores the verdict per support, and the ticket's pull request's check `Écran conforme à l’écran validé`
 * fails while a screen drifts beyond the limit. The comparison page lays the capture beside or over the mockup, and
 * `Demander la correction à l’agent` adds the fix to the ticket's session, which the agent reads in `tickets.mine` and
 * `tickets.brief`. A wanted drift goes through Mockups and Marie: nothing here accepts one.
 */
import {
  Conflict,
  defineOperation,
  Invalid,
  type OperationContext,
  type RowOf,
  z,
} from "@koklo/kit";
import { ticketsScreenCaptures, ticketsScreenChecks, type ticketsTickets } from "../db/tables.ts";
import { CHECK_STATES, screenCheck } from "../domain/checks.ts";
import {
  BOXES_MAX,
  CAPTURE_MAX_BYTES,
  captureOf,
  compareScreens,
  DRIFT_KINDS,
  ELEMENT_ROLES,
  type ScreenComparison,
  type ScreenFact,
  SUPPORTS,
  type Support,
  verdictOf,
} from "../domain/screen.ts";
import { ticketKey } from "../domain/tickets.ts";
import { message } from "../messages.ts";
import { changed, TicketKey, ticketOf } from "./board.ts";
import { noteStep, refreshFacts } from "./pull-request.ts";
import { latestPullRequests } from "./pull-request-rows.ts";
import {
  capitalized,
  DEFAULT_DRIFT_LIMIT,
  latestScreens,
  type ScreenRow,
  sayScreen,
} from "./screen-rows.ts";
import { agentTokenOf } from "./session.ts";

type TicketRow = RowOf<typeof ticketsTickets>;

const Sha = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i);

const Box = z.object({
  key: z.string().trim().min(1).max(100),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().min(0),
  height: z.number().finite().min(0),
  role: z.enum(ELEMENT_ROLES).optional(),
  text: z.string().max(200).optional(),
});

/** Base64 of a PNG of 2 MB at most, with some room for the encoding. */
const CAPTURE_CHARS_MAX = Math.ceil((CAPTURE_MAX_BYTES * 4) / 3) + 1024;

const SupportIn = z.object({
  support: z.enum(SUPPORTS),
  /** The viewport the pages were laid out in, CSS pixels. */
  width: z.number().int().min(200).max(4000),
  height: z.number().int().min(200).max(20000),
  /** The boxes of the mockup's `data-k` elements, then of the built page's, from the page's top left corner. */
  mockup: z.array(Box).min(1).max(BOXES_MAX),
  built: z.array(Box).max(BOXES_MAX),
  /** The built page's capture, a PNG in base64 (2 MB at most). */
  capture: z.string().max(CAPTURE_CHARS_MAX).optional(),
});

/** What the Design's sheet and the client's validation say of the ticket's screen at its version. */
interface ScreenSheet {
  readonly title: string | null;
  readonly limit: number;
  readonly revision: number | null;
  /** The supports to push: those the client validated, else those the mockup is drawn on. */
  readonly expected: readonly Support[];
  readonly documents: readonly { readonly support: Support; readonly html: string }[];
  readonly widths: Readonly<Partial<Record<Support, number>>>;
  readonly validated: {
    readonly by: string | null;
    readonly at: string;
    readonly supports: readonly Support[];
  } | null;
}

interface BriefFacts {
  readonly screen?: { readonly title?: string };
  readonly driftLimit?: number;
  readonly mockup?: {
    readonly supports?: readonly Support[];
    readonly revision?: number | null;
    readonly documents?: readonly { readonly support: Support; readonly html: string }[];
  };
  readonly supports?: readonly { readonly id: Support; readonly width: number }[];
}

/** The screen's sheet at the ticket's version (`design.brief`) and its validation (`mockups.mockup`). */
async function sheetOf(ctx: OperationContext, ticket: TicketRow): Promise<ScreenSheet | null> {
  if (!ticket.screenId) return null;
  const at = { projectId: ticket.projectId, screenId: ticket.screenId, versionId: ticket.version };
  const [brief, mockup] = await Promise.all([
    ctx.call<BriefFacts>("design.brief", at).catch(() => null),
    ctx
      .call<{ validated: { at: string; supports: Support[]; by: string | null } | null }>(
        "mockups.mockup",
        at,
      )
      .catch(() => null),
  ]);
  const validated = mockup?.validated ?? null;
  const drawn = brief?.mockup?.supports ?? [];
  const order = (supports: readonly Support[]) =>
    [...supports].sort((a, b) => {
      const rank = (support: Support) => (drawn.includes(support) ? drawn.indexOf(support) : 9);
      return rank(a) - rank(b);
    });
  return {
    title: brief?.screen?.title ?? null,
    limit: brief?.driftLimit ?? DEFAULT_DRIFT_LIMIT,
    revision: brief?.mockup?.revision ?? null,
    expected: order(validated && validated.supports.length > 0 ? validated.supports : drawn),
    documents: brief?.mockup?.documents ?? [],
    widths: Object.fromEntries((brief?.supports ?? []).map((item) => [item.id, item.width])),
    validated: validated ? { ...validated, supports: order(validated.supports) } : null,
  };
}

/** The ticket and its screen's sheet, read before the transaction opens. */
async function gather(ctx: OperationContext, input: { projectId: string; ticket: number }) {
  const ticket = await ticketOf(ctx, input.projectId, input.ticket);
  return { ticket, sheet: await sheetOf(ctx, ticket) };
}
type Gathered = Awaited<ReturnType<typeof gather>>;

function screenOf(ticket: TicketRow, sheet: ScreenSheet | null) {
  if (!ticket.screenId || !sheet) {
    throw new Invalid({
      key: "tickets.error.noScreen",
      params: { key: ticketKey(ticket.number) },
      message: `${ticketKey(ticket.number)} has no screen to compare.`,
    });
  }
  return { id: ticket.screenId, sheet };
}

/** A capture must be a PNG of 2 MB at most. */
function checkCapture(capture: string | undefined) {
  if (capture === undefined) return;
  const { bytes, png } = captureOf(capture);
  if (!png) {
    throw new Invalid({
      key: "tickets.error.captureNotPng",
      message: "The built screen's capture must be a PNG image.",
    });
  }
  if (bytes > CAPTURE_MAX_BYTES) {
    throw new Invalid({
      key: "tickets.error.captureTooLarge",
      message: "The built screen's capture is larger than 2 MB.",
    });
  }
}

const SupportOut = z.object({
  support: z.enum(SUPPORTS),
  passed: z.boolean(),
  drift: z.number().int(),
  /** The elements drifting beyond the limit, largest first: key, role, text, how and how far. */
  drifts: z.array(
    z.object({
      key: z.string(),
      role: z.enum(ELEMENT_ROLES),
      text: z.string(),
      kind: z.enum(DRIFT_KINDS),
      pixels: z.number().int(),
    }),
  ),
  /** The mockup's keys the built page lacks. */
  missing: z.array(z.string()),
});

const supportOut = (support: Support, comparison: ScreenComparison) => ({
  support,
  passed: comparison.passed,
  drift: comparison.drift,
  drifts: comparison.drifts.map(({ key, role, text, kind, pixels }) => ({
    key,
    role,
    text,
    kind,
    pixels,
  })),
  missing: comparison.missing.map((item) => item.key),
});

export const pushScreen = defineOperation({
  id: "tickets.pushScreen",
  summary: `Pushes the built screen of a ticket (KO-908; \`ticket\` is its key, such as TK-112) to compare it with the mockup validated for its version: for each validated support (desktop, phone, tablet), the viewport \`width\` and \`height\` the pages were laid out in, the boxes of every element carrying a data-k key of the mockup (\`mockup\`: key, x, y, width, height in CSS px from the page's top left corner, and optionally its role, button link heading field image text other, and its text) and of the same keys on the built page (\`built\`), measured in the same browser, and optionally the built page's capture (a PNG in base64, 2 MB at most). \`koklo tickets screen push TK-112 --url <built page>\` measures and sends all this; an agent may send boxes it measured itself. Koklo compares each key's move and resize; a key missing from the built page fails; the check fails when an element drifts more than the Design's drift limit (4 px). Optionally the head commit \`headSha\` (the open pull request's by default). The ticket's pull request's check Écran conforme and its card's drift follow. Refused for a ticket without screen (tickets.error.noScreen), a support the screen is not validated on, a capture that is not a PNG or larger than 2 MB. The agency's, not the Designer's (tickets.manage).`,
  permission: "tickets.manage",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    ticket: TicketKey,
    headSha: Sha.optional(),
    supports: z.array(SupportIn).min(1).max(SUPPORTS.length),
  }),
  output: z.object({
    key: z.string(),
    screen: z.string(),
    limit: z.number().int(),
    passed: z.boolean(),
    drift: z.number().int(),
    supports: z.array(SupportOut),
    /** The pull request's check `Écran conforme`, in the reader's language; null without an open pull request. */
    check: z.object({ state: z.enum(CHECK_STATES), detail: z.string() }).nullable(),
  }),
  prepare: ({ input, ctx }) => gather(ctx, input),
  async run({ input, ctx, prepared }) {
    const { ticket, sheet } = (prepared as Gathered | undefined) ?? (await gather(ctx, input));
    const screen = screenOf(ticket, sheet);
    const key = ticketKey(ticket.number);
    for (const item of input.supports) {
      if (screen.sheet.expected.length > 0 && !screen.sheet.expected.includes(item.support)) {
        throw new Invalid({
          key: "tickets.error.supportNotValidated",
          params: { screen: screen.id, support: item.support },
          message: `Screen ${screen.id} is not validated on ${item.support}.`,
        });
      }
      checkCapture(item.capture);
    }
    const pull = (await latestPullRequests(ctx, [ticket.id])).get(ticket.id);
    const open = pull?.state === "open" ? pull : undefined;
    const headSha = input.headSha?.toLowerCase() ?? open?.headSha ?? null;
    const limit = screen.sheet.limit;
    const token = agentTokenOf(ctx);
    const person = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    const compared = new Map<Support, ScreenComparison>();
    const pushedAt = new Date();
    for (const item of [...input.supports].sort(
      (a, b) => SUPPORTS.indexOf(a.support) - SUPPORTS.indexOf(b.support),
    )) {
      if (compared.has(item.support)) continue;
      const comparison = compareScreens(item.mockup, item.built, limit);
      compared.set(item.support, comparison);
      const row = await ctx.db.insert(ticketsScreenChecks, {
        projectId: ticket.projectId,
        ticketId: ticket.id,
        pullRequestId: open?.id ?? null,
        headSha,
        screenId: screen.id,
        mockupRevision: screen.sheet.revision,
        support: item.support,
        width: item.width,
        height: item.height,
        mockupBoxes: item.mockup,
        builtBoxes: item.built,
        drifts: [...comparison.drifts],
        missing: [...comparison.missing],
        drift: comparison.drift,
        limit,
        passed: comparison.passed,
        agentTokenId: token,
        pushedBy: person,
        pushedAt,
      });
      if (item.capture) {
        await ctx.db.insert(ticketsScreenCaptures, {
          checkId: row.id,
          png: item.capture.replace(/\s+/g, ""),
        });
      }
    }
    const passed = [...compared.values()].every((comparison) => comparison.passed);
    const drift = Math.max(...[...compared.values()].map((comparison) => comparison.drift));
    let check: { state: (typeof CHECK_STATES)[number]; detail: string } | null = null;
    // The open pull request's check follows, for its head commit: a push for another commit leaves it as it was.
    if (open && (!open.headSha || !headSha || open.headSha === headSha)) {
      const before = open.facts.screen?.screen === screen.id ? open.facts.screen : null;
      const fact: ScreenFact = {
        screen: screen.id,
        limit,
        expected: screen.sheet.expected,
        supports: {
          ...(before?.supports ?? {}),
          ...Object.fromEntries(
            [...compared].map(([support, comparison]) => [support, verdictOf(comparison)]),
          ),
        },
      };
      const facts = { ...open.facts, screen: fact };
      await refreshFacts(ctx, open, ticket, facts);
      const result = screenCheck(facts);
      check = { state: result.state, detail: sayScreen(ctx.t, result.key, result.params) };
    }
    await noteStep(ctx, ticket, "koklo", {
      key: "tickets.step.screenPushed",
      params: { screen: screen.id, passed: passed ? "yes" : "no", at: pushedAt.toISOString() },
    });
    await changed(ctx, ticket.version, 1);
    return {
      key,
      screen: screen.id,
      limit,
      passed,
      drift,
      supports: [...compared].map(([support, comparison]) => supportOut(support, comparison)),
      check,
    };
  },
  // The CI pushes on every commit: the check and the session say it, the project's log does not.
  log: () => null,
});

const BoxOut = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});

const ScreenCheckOut = z.object({
  key: z.string(),
  title: z.string(),
  sprint: z.number().int(),
  /** The validated screen; null for a ticket without screen. */
  screen: z
    .object({
      id: z.string(),
      title: z.string().nullable(),
      limit: z.number().int(),
      /** Who validated it for the client, when, on which supports; null before. */
      validated: z
        .object({ by: z.string().nullable(), at: z.string(), supports: z.array(z.enum(SUPPORTS)) })
        .nullable(),
    })
    .nullable(),
  /** The ticket's open pull request (else its latest); null before any. */
  pullRequest: z.object({ number: z.number().int() }).nullable(),
  /** The pull request's check `Écran conforme`, in the reader's language. */
  check: z.object({ state: z.enum(CHECK_STATES), detail: z.string() }),
  /** The validated supports, in the Design's order, each with its mockup and its last built screen (null before). */
  supports: z.array(
    z.object({
      support: z.enum(SUPPORTS),
      /** The mockup's sanitized HTML at the version, and the width it is laid out at; null where it cannot be read. */
      mockup: z.object({ html: z.string(), width: z.number().int() }).nullable(),
      built: z
        .object({
          width: z.number().int(),
          height: z.number().int(),
          passed: z.boolean(),
          drift: z.number().int(),
          headSha: z.string().nullable(),
          pushedAt: z.string(),
          /** The mockup changed since the push (another revision): push again. */
          stale: z.boolean(),
          /** Each element drifting beyond the limit, with its box on the built page, for the marks. */
          drifts: z.array(
            z.object({
              key: z.string(),
              pixels: z.number().int(),
              kind: z.enum(DRIFT_KINDS),
              box: BoxOut.nullable(),
            }),
          ),
          missing: z.array(z.string()),
          /** The capture as a `data:image/png;base64,…` address, when `captures` was asked and one was sent. */
          capture: z.string().nullable(),
          /** The banner's title and lead, in the reader's language; null when it passes. */
          banner: z.object({ title: z.string(), lead: z.string() }).nullable(),
          fixRequested: z.boolean(),
        })
        .nullable(),
    }),
  ),
  /** The person may ask the agent to fix it (tickets.manage). */
  canManage: z.boolean(),
});
export type ScreenCheckRead = z.infer<typeof ScreenCheckOut>;

/** The banner of a failed support: its largest drift, else its first missing key. */
function bannerOf(ctx: OperationContext, row: ScreenRow, validatedBy: string | null) {
  if (row.passed) return null;
  const worst = row.drifts[0];
  const missing = row.missing[0];
  const title = worst
    ? sayScreen(ctx.t, "tickets.compare.bannerDrift", {
        role: worst.role,
        text: worst.text,
        pixels: worst.pixels,
        kind: worst.kind,
      })
    : missing
      ? sayScreen(ctx.t, "tickets.compare.bannerMissing", {
          role: missing.role,
          text: missing.text,
        })
      : "";
  const name = validatedBy?.split(" ")[0] ?? null;
  return {
    title: capitalized(title, ctx.locale),
    lead: name
      ? ctx.t("tickets.compare.bannerLead", { limit: row.limit, name })
      : ctx.t("tickets.compare.bannerLeadNoName", { limit: row.limit }),
  };
}

export const readScreenCheck = defineOperation({
  id: "tickets.screenCheck",
  summary:
    "A ticket's screen check as its comparison page shows it (KO-908; `ticket` is its key, such as TK-112): its validated screen (id, title, the drift limit in px, who validated it for the client, when and on which supports), its pull request's number, the check Écran conforme in the reader's language, and for each validated support its mockup (sanitized HTML and width) and its last built screen (null before any push): viewport, passed or not, largest drift, head commit, when, whether the mockup changed since, each element drifting beyond the limit with its box on the built page, the keys missing, the banner's words, and whether a fix was asked of the agent. `captures: true` adds the built page's capture (a data: address, up to 2 MB each): only the page asks for it. The agency's.",
  permission: "tickets.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    ticket: TicketKey,
    captures: z.boolean().optional(),
  }),
  output: ScreenCheckOut,
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const [sheet, pulls, latest] = await Promise.all([
      sheetOf(ctx, ticket),
      latestPullRequests(ctx, [ticket.id]),
      latestScreens(ctx, [ticket.id]),
    ]);
    const pull = pulls.get(ticket.id);
    const rows = latest.get(ticket.id) ?? new Map<string, ScreenRow>();
    const captures =
      input.captures && rows.size > 0
        ? await ctx.db.select(ticketsScreenCaptures, {
            where: { checkId: [...rows.values()].map((row) => row.id) },
          })
        : [];
    const result = pull
      ? screenCheck(pull.facts)
      : screenCheck({ report: null, runs: {}, reviews: {} });
    const supports = sheet
      ? [...new Set([...sheet.expected, ...(rows.keys() as Iterable<Support>)])]
      : [];
    return {
      key: ticketKey(ticket.number),
      title: ticket.title,
      sprint: ticket.sprint,
      screen:
        ticket.screenId && sheet
          ? {
              id: ticket.screenId,
              title: sheet.title,
              limit: sheet.limit,
              validated: sheet.validated
                ? { ...sheet.validated, supports: [...sheet.validated.supports] }
                : null,
            }
          : null,
      pullRequest: pull ? { number: pull.number } : null,
      check: { state: result.state, detail: sayScreen(ctx.t, result.key, result.params) },
      supports: supports.map((support) => {
        const document = sheet?.documents.find((item) => item.support === support);
        const row = rows.get(support);
        const capture = row ? captures.find((item) => item.checkId === row.id) : undefined;
        return {
          support,
          mockup: document
            ? {
                html: document.html,
                width: sheet?.widths[support] ?? (support === "phone" ? 390 : 1280),
              }
            : null,
          built: row
            ? {
                width: row.width,
                height: row.height,
                passed: row.passed,
                drift: row.drift,
                headSha: row.headSha ?? null,
                pushedAt: row.pushedAt.toISOString(),
                stale:
                  row.mockupRevision !== null &&
                  sheet?.revision !== null &&
                  sheet?.revision !== undefined &&
                  row.mockupRevision !== sheet.revision,
                drifts: row.drifts.map((item) => {
                  const box = row.builtBoxes.find((built) => built.key === item.key);
                  return {
                    key: item.key,
                    pixels: item.pixels,
                    kind: item.kind,
                    box: box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
                  };
                }),
                missing: row.missing.map((item) => item.key),
                capture: capture ? `data:image/png;base64,${capture.png}` : null,
                banner: bannerOf(ctx, row, sheet?.validated?.by ?? null),
                fixRequested: row.fixRequestedAt !== null && row.fixRequestedAt !== undefined,
              }
            : null,
        };
      }),
      canManage: await ctx.can("tickets.manage"),
    };
  },
});

export const requestFix = defineOperation({
  id: "tickets.requestFix",
  summary:
    "Asks the agent building a ticket to fix its built screen (KO-908; `ticket` is its key, such as TK-112): the elements of its last pushed screens that drift beyond the limit or are missing are noted as a fix request in the ticket's open session, and the agent reads them in tickets.mine and tickets.brief (`fix`: each element, its support, how and how far it drifts) until it pushes a screen that passes. Asking again changes nothing. Refused when the last screens pass or none was pushed (tickets.error.nothingToFix). The agency's, not the Designer's (tickets.manage).",
  permission: "tickets.manage",
  effect: "write",
  input: z.object({ projectId: z.uuid(), ticket: TicketKey }),
  output: z.object({ key: z.string(), elements: z.number().int(), requested: z.boolean() }),
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const key = ticketKey(ticket.number);
    const rows = [...((await latestScreens(ctx, [ticket.id])).get(ticket.id)?.values() ?? [])];
    const failed = rows.filter((row) => !row.passed);
    if (failed.length === 0) {
      throw new Conflict({
        key: "tickets.error.nothingToFix",
        params: { key },
        message: `The built screen of ${key} does not drift from the validated screen.`,
      });
    }
    const elements = failed.reduce((sum, row) => sum + row.drifts.length + row.missing.length, 0);
    const waiting = failed.filter((row) => !row.fixRequestedAt);
    if (waiting.length === 0) return { key, elements, requested: false };
    const person = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    const at = new Date();
    for (const row of waiting) {
      await ctx.db.update(
        ticketsScreenChecks,
        { id: row.id },
        { fixRequestedAt: at, fixRequestedBy: person },
      );
    }
    await noteStep(ctx, ticket, "koklo", {
      key: "tickets.step.fixRequested",
      params: { screen: failed[0]?.screenId ?? "", count: elements, at: at.toISOString() },
    });
    await changed(ctx, ticket.version, 1);
    return { key, elements, requested: true };
  },
  log: ({ output }) =>
    output.requested ? message("tickets.log.fixRequested", { key: output.key }) : null,
});
