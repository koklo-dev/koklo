/**
 * A ticket's page and its brief (KO-905, board FinTicketsTicket): what the person and her coding agent read to build
 * it, tied to the screen Marie validated. The spec is read through the modules that hold it, never imported: the
 * features through the Functional spec (`functional.list`, `functional.get`), the screen's sheet through the Design
 * (`design.brief`, which carries the mockup per support), the client's validation through Mockups (`mockups.mockup`).
 */
import { defineOperation, type OperationContext, z } from "@koklo/kit";
import { stateOf } from "../domain/board.ts";
import { AGENT_CLIENTS, readBriefMessage } from "../domain/session.ts";
import {
  branchOf,
  criterionTag,
  type LogFact,
  pullRequestSuffix,
  scenarioTag,
  screenPushCommand,
  speaksOf,
} from "../domain/ticket.ts";
import { TICKET_STATES, ticketKey, type VersionFact } from "../domain/tickets.ts";
import { SIGNED_STATES, screenTitles, TicketKey, ticketOf } from "./board.ts";
import { FixOut, fixesOf, latestScreens } from "./screen-rows.ts";
import { addStep, agentOf, heldSession } from "./session.ts";

/** The drift above which a ticket's pull request is blocked, when the Design's sheet cannot say (its `driftLimit`). */
const DEFAULT_DRIFT_LIMIT = 4;

/** The supports a mockup is drawn on. */
const SUPPORTS = ["phone", "desktop", "tablet"] as const;
type Support = (typeof SUPPORTS)[number];

export { AGENT_CLIENTS } from "../domain/session.ts";

const Person = z.object({ id: z.string(), name: z.string().nullable() });

const TicketFeature = z.object({
  /** `F-016`. */
  id: z.string(),
  /** Its title; null where the Functional spec cannot be read. */
  title: z.string().nullable(),
  /** Its group (`Paiement de l’acompte`); null where the Functional spec cannot be read. */
  group: z.object({ id: z.string(), title: z.string() }).nullable(),
  /** How many acceptance criteria it has; null where the Functional spec cannot be read. */
  criteria: z.number().int().nullable(),
  /** The tag its criteria's tests carry (`@TS-016`). */
  scenario: z.string(),
});

export const TicketOut = z.object({
  version: z.object({ number: z.string(), state: z.enum(SIGNED_STATES) }),
  ticket: z.object({
    key: z.string(),
    number: z.number().int(),
    title: z.string(),
    state: z.enum(TICKET_STATES),
    sprint: z.number().int(),
    blockedReason: z.string().nullable(),
    /** The person holding it (her name null for a former member); null when nobody holds it. */
    assignee: Person.nullable(),
    /** The agent working on it with its person's rights (its session, KO-906); null when none does. */
    agent: z.object({ client: z.enum(AGENT_CLIENTS) }).nullable(),
  }),
  features: z.array(TicketFeature),
  /** All their criteria; null when one of the features could not be counted. */
  criteria: z.number().int().nullable(),
  /** Above this drift in px with the validated screen, the pull request is blocked (the Design's `driftLimit`). */
  driftLimit: z.number().int(),
  /** The validated screen it builds; null for a ticket without screen. */
  screen: z
    .object({
      id: z.string(),
      /** Its title; null where the Design cannot be read and the breakdown did not keep it. */
      title: z.string().nullable(),
      /** The mockup on the main support, sanitized; null while it is not drawn or cannot be read. */
      mockup: z
        .object({ support: z.enum(SUPPORTS), width: z.number().int(), html: z.string() })
        .nullable(),
      /** The client's validation of the current mockup: who (null for a former member), when, on which supports. */
      validated: z
        .object({
          by: z.string().nullable(),
          at: z.string(),
          supports: z.array(z.enum(SUPPORTS)),
        })
        .nullable(),
      /** A built screen was pushed for it (KO-908): `Comparer avec l’écran construit`. */
      pushed: z.boolean(),
    })
    .nullable(),
  /** Whether the person moves and gives tickets (`tickets.manage`). */
  canManage: z.boolean(),
});
export type TicketRead = z.infer<typeof TicketOut>;

interface ListedFeature {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  readonly criteriaCount: number;
}

interface FeatureList {
  readonly groups: readonly { id: string; title: string }[];
  readonly features: readonly ListedFeature[];
  readonly total: number;
}

/**
 * The ticket's features as the Functional spec lists them for its version (a signed version as the client signed it),
 * then every feature for those the version's list leaves out; an empty map where the spec cannot be read.
 */
async function listedFeatures(
  ctx: OperationContext,
  projectId: string,
  version: string,
  ids: readonly string[],
) {
  const found = new Map<string, ListedFeature & { groupTitle: string | null }>();
  if (ids.length === 0) return found;
  try {
    for (const pass of [version, "all"]) {
      for (let page = 1; page <= 50; page += 1) {
        const listed = await ctx.call<FeatureList>("functional.list", {
          projectId,
          version: pass,
          page,
          pageSize: 100,
        });
        for (const feature of listed.features) {
          if (!ids.includes(feature.id) || found.has(feature.id)) continue;
          const group = listed.groups.find((item) => item.id === feature.group);
          found.set(feature.id, { ...feature, groupTitle: group?.title ?? null });
        }
        if (found.size === ids.length || page * 100 >= listed.total) break;
      }
      if (found.size === ids.length) break;
    }
  } catch {
    return found;
  }
  return found;
}

/** What the Design's sheet gives of the screen, as far as the ticket reads it. */
interface ScreenBrief {
  readonly screen: { readonly id: string; readonly title: string };
  readonly mockup: {
    readonly supports: readonly Support[];
    readonly documents: readonly { readonly support: Support; readonly html: string }[];
  };
  readonly supports: readonly { readonly id: Support; readonly width: number }[];
  readonly driftLimit: number;
}

/** The screen's sheet at the ticket's version (`design.brief`); null where the Design cannot give it. */
async function screenBrief(
  ctx: OperationContext,
  projectId: string,
  screenId: string,
  version: string,
) {
  try {
    return await ctx.call<ScreenBrief & Record<string, unknown>>("design.brief", {
      projectId,
      screenId,
      versionId: version,
    });
  } catch {
    return null;
  }
}

interface MockupValidation {
  readonly validated: { at: string; supports: Support[]; by: string | null } | null;
}

/** The client's validation of the screen's current mockup; null where Mockups is off or cannot say. */
async function validationOf(
  ctx: OperationContext,
  projectId: string,
  screenId: string,
  version: string,
) {
  try {
    const read = await ctx.call<MockupValidation>("mockups.mockup", {
      projectId,
      screenId,
      versionId: version,
    });
    return read.validated
      ? { by: read.validated.by, at: read.validated.at, supports: [...read.validated.supports] }
      : null;
  } catch {
    return null;
  }
}

/** The main support's document: the first support kept that is drawn. */
function mainMockup(brief: ScreenBrief) {
  const main =
    brief.mockup.supports.find((support) =>
      brief.mockup.documents.some((document) => document.support === support),
    ) ?? brief.mockup.documents[0]?.support;
  const document = brief.mockup.documents.find((item) => item.support === main);
  if (!main || !document) return null;
  const width = brief.supports.find((support) => support.id === main)?.width;
  return { support: main, width: width ?? (main === "phone" ? 390 : 1280), html: document.html };
}

/** The signed version a ticket belongs to, in its state. */
async function versionOf(ctx: OperationContext, projectId: string, number: string) {
  const { versions } = await ctx.call<{ versions: VersionFact[] }>("versions.list", { projectId });
  const state = versions.find((version) => version.number === number)?.state;
  return {
    number,
    state: (SIGNED_STATES as readonly string[]).includes(state ?? "")
      ? (state as (typeof SIGNED_STATES)[number])
      : ("construction" as const),
  };
}

const TicketInput = z.object({ projectId: z.uuid(), ticket: TicketKey });

export const readTicket = defineOperation({
  id: "tickets.ticket",
  summary:
    "One ticket of the project as its page shows it (KO-905; `ticket` is its key, such as TK-110): its title, state (to_do, in_progress, in_review, done), sprint, blocked reason, the person holding it and the agent working on it (its product: claude-code, codex, cursor, other; null when none); its version; the features it carries with their titles, groups, acceptance criteria counts and scenario tags (@TS-016), and their criteria in all; the drift in px above which its pull request is blocked; and the validated screen it builds (null for a ticket without screen): its title, the mockup of its main support (sanitized HTML), who validated it for the client, when and on which supports, and whether a built screen was pushed. tickets.brief gives what a coding agent builds from. The agency's.",
  permission: "tickets.read",
  effect: "read",
  input: TicketInput,
  output: TicketOut,
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const screenId = ticket.screenId ?? null;
    const [version, canManage, listed, brief, validated, titles, names, agent, screens] =
      await Promise.all([
        versionOf(ctx, input.projectId, ticket.version),
        ctx.can("tickets.manage"),
        listedFeatures(ctx, input.projectId, ticket.version, ticket.featureIds),
        screenId ? screenBrief(ctx, input.projectId, screenId, ticket.version) : null,
        screenId ? validationOf(ctx, input.projectId, screenId, ticket.version) : null,
        screenId ? screenTitles(ctx, input.projectId, ticket.version) : new Map<string, string>(),
        ticket.assigneeId ? ctx.people.names([ticket.assigneeId]) : new Map<string, string>(),
        agentOf(ctx, ticket.id),
        screenId ? latestScreens(ctx, [ticket.id]) : new Map<string, Map<string, unknown>>(),
      ]);
    const features = ticket.featureIds.map((id) => {
      const feature = listed.get(id);
      return {
        id,
        title: feature?.title ?? null,
        group:
          feature && feature.groupTitle !== null
            ? { id: feature.group, title: feature.groupTitle }
            : null,
        criteria: feature?.criteriaCount ?? null,
        scenario: scenarioTag(id),
      };
    });
    return {
      version,
      ticket: {
        key: ticketKey(ticket.number),
        number: ticket.number,
        title: ticket.title,
        state: stateOf(ticket.state),
        sprint: ticket.sprint,
        blockedReason: ticket.blockedReason?.trim() || null,
        assignee: ticket.assigneeId
          ? { id: ticket.assigneeId, name: names.get(ticket.assigneeId) ?? null }
          : null,
        agent,
      },
      features,
      criteria: features.every((feature) => feature.criteria !== null)
        ? features.reduce((sum, feature) => sum + (feature.criteria ?? 0), 0)
        : null,
      driftLimit: brief?.driftLimit ?? DEFAULT_DRIFT_LIMIT,
      screen: screenId
        ? {
            id: screenId,
            title: brief?.screen.title ?? titles.get(screenId) ?? null,
            mockup: brief ? mainMockup(brief) : null,
            validated,
            pushed: (screens.get(ticket.id)?.size ?? 0) > 0,
          }
        : null,
      canManage,
    };
  },
});

interface FeatureSheet {
  readonly feature: {
    readonly id: string;
    readonly group: string;
    readonly title: string;
    readonly summary: string;
    readonly criteria: readonly { readonly id: string; readonly text: string }[];
  };
}

/** A feature with its criteria's texts, as its version has it (a feature planned earlier, as it is in its own). */
async function featureSheet(ctx: OperationContext, projectId: string, id: string, at: string) {
  try {
    return await ctx.call<FeatureSheet>("functional.get", { projectId, feature: id, at });
  } catch {
    return ctx.call<FeatureSheet>("functional.get", { projectId, feature: id }).catch(() => null);
  }
}

const Criterion = z.object({
  /** `C1`. */
  id: z.string(),
  /** Its full text. */
  text: z.string(),
  /** The tag its test carries (`@TS-016`). */
  scenario: z.string(),
});

export const TicketBriefOut = z.object({
  key: z.string(),
  number: z.number().int(),
  title: z.string(),
  sprint: z.number().int(),
  /** `0.1.0`, and the spec's tag of the signed version (`spec-v0.1.0`). */
  version: z.string(),
  tag: z.string(),
  features: z.array(
    z.object({
      id: z.string(),
      title: z.string().nullable(),
      group: z.string().nullable(),
      summary: z.string().nullable(),
      /** Its acceptance criteria in order, each with its full text and scenario tag; empty where it cannot be read. */
      criteria: z.array(Criterion),
    }),
  ),
  /** When the ticket is done (`Fait quand`), in the reader's language. */
  doneWhen: z.array(z.string()),
  /**
   * The screen's sheet as `design.brief` gives it (the mockup's HTML per support with its data-k keys, the texts, the
   * states, the data fields, the API operations, the drift limit); null for a ticket without screen or where the
   * Design cannot give it.
   */
  screen: z.record(z.string(), z.unknown()).nullable(),
  /** The branch and the pull request's title the ticket's work goes in (KO-907 finds them). */
  branch: z.string(),
  pullRequestTitle: z.string(),
  /** The commands the agent runs (the built screen's push, KO-908). */
  commands: z.array(z.string()),
  /** The rules it keeps, in the reader's language: it never merges. */
  rules: z.array(z.string()),
  /** The fix a person asked of the agent after its built screen drifted (KO-908); null when none waits. */
  fix: FixOut,
});
export type TicketBriefRead = z.infer<typeof TicketBriefOut>;

/** The brief of a ticket, read through the modules that hold the spec, and the ticket it is of. */
async function gatherBrief(
  ctx: OperationContext,
  input: z.output<typeof TicketInput>,
): Promise<{ brief: TicketBriefRead; ticket: { id: string; number: number; version: string } }> {
  const ticket = await ticketOf(ctx, input.projectId, input.ticket);
  const [sheets, screen, listed] = await Promise.all([
    Promise.all(
      ticket.featureIds.map((id) => featureSheet(ctx, input.projectId, id, ticket.version)),
    ),
    ticket.screenId
      ? screenBrief(ctx, input.projectId, ticket.screenId, ticket.version)
      : Promise.resolve(null),
    listedFeatures(ctx, input.projectId, ticket.version, ticket.featureIds),
  ]);
  const key = ticketKey(ticket.number);
  const driftLimit = screen?.driftLimit ?? DEFAULT_DRIFT_LIMIT;
  const fixes = ticket.screenId ? await fixesOf(ctx, [ticket.id]) : new Map();
  const brief: TicketBriefRead = {
    key,
    number: ticket.number,
    title: ticket.title,
    sprint: ticket.sprint,
    version: ticket.version,
    tag: `spec-v${ticket.version}`,
    features: ticket.featureIds.map((id, index) => {
      const sheet = sheets[index]?.feature;
      return {
        id,
        title: sheet?.title ?? listed.get(id)?.title ?? null,
        group: listed.get(id)?.groupTitle ?? null,
        summary: sheet?.summary ?? null,
        criteria: (sheet?.criteria ?? []).map((criterion, place) => ({
          id: criterion.id,
          text: criterion.text,
          scenario: criterionTag(id, place + 1),
        })),
      };
    }),
    doneWhen: [
      ctx.t("tickets.doneWhen.tests"),
      ...(ticket.screenId ? [ctx.t("tickets.doneWhen.screen", { limit: driftLimit })] : []),
      ctx.t("tickets.doneWhen.review"),
    ],
    screen: screen ? { ...screen } : null,
    branch: branchOf(ticket.number, ticket.title),
    pullRequestTitle: `${ticket.title} ${pullRequestSuffix(ticket.number)}`,
    commands: ticket.screenId ? [screenPushCommand(ticket.number)] : [],
    rules: [ctx.t("tickets.brief.neverMerge"), ctx.t("tickets.brief.keepKeys")],
    fix: fixes.get(ticket.id) ?? null,
  };
  return { brief, ticket: { id: ticket.id, number: ticket.number, version: ticket.version } };
}

export const readBrief = defineOperation({
  id: "tickets.brief",
  summary:
    "What a coding agent reads to build a ticket (KO-905; `ticket` is its key, such as TK-110): its number, title, sprint, version and the spec's tag of the signed version (spec-v0.1.0); the features it carries with each acceptance criterion's full text and the scenario tag its test carries (@TS-016-1 for the first criterion of F-016, one scenario per criterion, which the acceptance campaign reads; a test tagged only @TS-016, as before, counts for every criterion of the feature); when it is done; the screen's sheet (design.brief: the mockup's HTML per support with its data-k keys to keep, the exact texts, the states, the data fields, the API operations, the drift limit in px; null for a ticket without screen); the branch (tk-110-<slug>) and the pull request's title (ending with (TK-110)); the command that pushes the built screen (koklo tickets screen push TK-110); and the rule that the agent never merges its pull request: a person reviews and merges it on GitHub; and `fix`, the fix a person asked after the pushed screen drifted (each element to put back, KO-908), null when none waits. It changes nothing, except that an agent holding the ticket's session (tickets.take) gets the step `A lu TK-110…` in it (KO-1285). The agency's.",
  permission: "tickets.read",
  // A read for the person; for the agent holding the ticket's session it notes the reading in the session (KO-1285),
  // so it is a write with a read's permission: the reads happen in `prepare`, outside the transaction.
  effect: "write",
  input: TicketInput,
  output: TicketBriefOut,
  prepare: ({ input, ctx }) => gatherBrief(ctx, input),
  async run({ input, ctx, prepared }) {
    const { brief, ticket } =
      (prepared as Awaited<ReturnType<typeof gatherBrief>> | undefined) ??
      (await gatherBrief(ctx, input));
    const session = await heldSession(ctx, ticket.id);
    if (session) {
      await addStep(ctx, session, ticket.version, {
        source: "koklo",
        message: readBriefMessage({
          number: ticket.number,
          features: brief.features.length,
          criteria: brief.features.reduce((sum, feature) => sum + feature.criteria.length, 0),
          screen: brief.screen
            ? ((brief.screen as { screen?: { id?: string } }).screen?.id ?? null)
            : null,
        }),
      });
    }
    return brief;
  },
  // Reading the brief leaves no line in the project's log: the agent's session notes it.
  log: () => null,
});

/** How many entries of the project's log the history reads at most, newest first. */
const LOG_PAGE = 50;
const LOG_PAGES = 10;

const HistoryEntry = z.object({
  id: z.string(),
  operationId: z.string(),
  /** `Karim a passé TK-110 à « À relire »`, in the reader's language. */
  text: z.string(),
  author: z.string(),
  occurredAt: z.string(),
  /** When, in the reader's language and time zone. */
  when: z.string(),
});

interface ActivityPage {
  readonly items: readonly (LogFact & {
    readonly id: string;
    readonly text: string;
    readonly author: string;
    readonly occurredAt: string;
    readonly when: string;
  })[];
  readonly hasMore: boolean;
}

export const readHistory = defineOperation({
  id: "tickets.history",
  summary: `A ticket's history (KO-905; \`ticket\` is its key, such as TK-110): the entries of the project's activity log that speak of it, newest first (its creation, moves, assignments, blocks, its pull request), each with who, when and what in the reader's language. Reads the latest ${LOG_PAGE * LOG_PAGES} entries of the log; \`complete\` says whether that was the whole log. The agency's.`,
  permission: "tickets.read",
  effect: "read",
  input: TicketInput,
  output: z.object({ entries: z.array(HistoryEntry), complete: z.boolean() }),
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const entries: z.infer<typeof HistoryEntry>[] = [];
    let before: string | undefined;
    for (let page = 0; page < LOG_PAGES; page += 1) {
      const read = await ctx.call<ActivityPage>("activity.list", {
        projectId: input.projectId,
        limit: LOG_PAGE,
        ...(before ? { before } : {}),
      });
      for (const item of read.items) {
        if (!speaksOf(item, ticket.number)) continue;
        entries.push({
          id: item.id,
          operationId: item.operationId,
          text: item.text,
          author: item.author,
          occurredAt: item.occurredAt,
          when: item.when,
        });
      }
      before = read.items.at(-1)?.occurredAt;
      if (!read.hasMore || !before) return { entries, complete: true };
    }
    return { entries, complete: false };
  },
});
