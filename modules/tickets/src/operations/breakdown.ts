import {
  askKoklo,
  Conflict,
  defineOperation,
  Invalid,
  isKitError,
  type OperationContext,
  z,
} from "@koklo/kit";
import { addCalendarDays, calendarDateIn } from "@koklo/kit/time";
import { NAMING_SCHEMA, namingInstructions } from "../agent/instructions.ts";
import { ticketsBreakdowns, ticketsSprints, ticketsTickets } from "../db/tables.ts";
import {
  breakDown,
  type FeatureFact,
  type GivenName,
  type JourneyFact,
  nameTickets,
  namingSources,
  type ScreenFact,
  sprintDays,
  TITLE_MAX,
} from "../domain/breakdown.ts";
import {
  FIRST_TICKET_NUMBER,
  followedVersion,
  ticketKey,
  type VersionFact,
} from "../domain/tickets.ts";
import { message } from "../messages.ts";

/** A version of the project (`0.2.0`, or `v0.2.0`). */
const VersionNumber = z
  .string()
  .regex(/^v?\d+\.\d+\.\d+$/)
  .transform((value) => value.replace(/^v/, ""));

const SIGNED_STATES = ["validated", "construction", "acceptance", "delivered"] as const;

/** The signed version the app follows (`tickets.overview`'s), or a refusal before the client signed any. */
async function signedVersion(ctx: OperationContext, projectId: string, asked?: string) {
  const { versions } = await ctx.call<{ versions: VersionFact[] }>("versions.list", { projectId });
  const followed = followedVersion(versions, asked);
  if (!followed) {
    throw new Invalid({
      key: "tickets.error.noSignedVersion",
      message: "No version of the project is signed yet.",
    });
  }
  return {
    number: followed.number,
    state: followed.state as (typeof SIGNED_STATES)[number],
  };
}

/** A version whose tickets exist is not broken down again (`tickets.error.alreadyBrokenDown`, 409). */
async function refuseBrokenDown(ctx: OperationContext, projectId: string, version: string) {
  const existing = await ctx.db.select(ticketsTickets, {
    where: { projectId, version },
    limit: 1,
  });
  if (existing.length > 0) {
    throw new Conflict({
      key: "tickets.error.alreadyBrokenDown",
      params: { version },
      message: `The tickets of v${version} already exist.`,
    });
  }
}

interface FeaturePage {
  readonly features: readonly { id: string; group: string; title: string }[];
  readonly total: number;
}

/**
 * What the breakdown is computed from, read through the modules that hold it (no import of them): the version's
 * screens as the Design gives them (a signed version as the client signed it), the journeys in order and the features
 * of the version as the Functional spec gives them.
 */
async function factsOf(
  ctx: OperationContext,
  projectId: string,
  version: string,
): Promise<{ screens: ScreenFact[]; journeys: JourneyFact[]; features: FeatureFact[] }> {
  const [screens, journeys] = await Promise.all([
    ctx.call<{ screens: ScreenFact[] }>("design.screens", { projectId, versionId: version }),
    ctx.call<{ journeys: JourneyFact[] }>("design.journeys", { projectId }),
  ]);
  const features: FeatureFact[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const listed = await ctx.call<FeaturePage>("functional.list", {
      projectId,
      version,
      page,
      pageSize: 100,
    });
    features.push(...listed.features.map(({ id, group, title }) => ({ id, group, title })));
    if (page * 100 >= listed.total) break;
  }
  return { screens: screens.screens, journeys: journeys.journeys, features };
}

/** How the proposal was named: by Koklo, by the rules (no AI), or by the rules because Koklo's model failed. */
const NAMINGS = ["koklo", "rules", "failed"] as const;
type Naming = (typeof NAMINGS)[number];

interface Prepared {
  readonly version: string;
  readonly tickets: ReturnType<typeof nameTickets>["tickets"];
  readonly naming: Naming;
}

const GivenNameIn = z.object({
  ticket: z.number().int().min(1),
  title: z.string().max(TITLE_MAX * 2),
});

/** Koklo's answer, as far as it is read: names, checked one by one afterwards. */
const ModelNames = z.object({ tickets: z.array(GivenNameIn).max(500) });

export const proposeBreakdown = defineOperation({
  id: "tickets.proposeBreakdown",
  summary:
    "Koklo proposes how to break the signed version the app follows down into tickets (KO-902; `versionId` names a signed version, such as 0.1.0): one ticket per validated screen of the version, carrying the version's features that screen serves (at most 3 a ticket: a screen serving more gives several, the features of one group kept together), one ticket per feature of the version served by no screen, in the journeys' order, grouped into one-week sprints of at most 7 tickets. The structure is computed, so the same signed version gives the same tickets. On the screen and over MCP, Koklo names the tickets with the organization's AI (and may reorder them inside a journey and a sprint); without AI or when the model fails they are named after their screens (`naming` says which). Koklo in its conversation (and a local agent that wants to) names them itself and passes `names` (the ticket's number in the proposal, from 1, and its name, at most 80 characters). The proposal is stored (tickets.breakdown gives it); nothing is created until tickets.create. Refused before any version is signed, once the version's tickets exist, and when the version has no validated screen.",
  permission: "tickets.manage",
  effect: "write",
  asksKoklo: true,
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    names: z.array(GivenNameIn).max(500).optional(),
  }),
  output: z.object({
    version: z.string(),
    tickets: z.number().int(),
    sprints: z.number().int(),
    naming: z.enum(NAMINGS),
  }),
  // Koklo's model runs here, before the write's transaction opens.
  async prepare({ input, ctx }): Promise<Prepared> {
    const version = await signedVersion(ctx, input.projectId, input.versionId);
    await refuseBrokenDown(ctx, input.projectId, version.number);
    const facts = await factsOf(ctx, input.projectId, version.number);
    const drafts = breakDown(facts);
    if (!drafts.some((draft) => draft.screen !== null)) {
      throw new Invalid({
        key: "tickets.error.nothingToBreakDown",
        params: { version: version.number },
        message: `v${version.number} has no validated screen to break down.`,
      });
    }
    if (input.names) {
      const named = nameTickets(drafts, input.names);
      return {
        version: version.number,
        tickets: named.tickets,
        naming: named.named ? "koklo" : "rules",
      };
    }
    let names: GivenName[] | null = null;
    let naming: Naming = "koklo";
    try {
      const outcome = await askKoklo(ctx, {
        module: "tickets",
        instructions: namingInstructions,
        schema: NAMING_SCHEMA,
        request: "",
        sources: namingSources(drafts, facts),
      });
      const parsed = outcome.status === "draft" ? ModelNames.safeParse(outcome.output) : null;
      if (parsed?.success) names = parsed.data.tickets;
      else naming = "failed";
    } catch (error) {
      const key = isKitError(error) ? error.messageKey : undefined;
      naming = key === "kit.error.agentUnavailable" ? "rules" : "failed";
      ctx.log.warn("tickets.proposeBreakdown named the tickets after their screens", { key });
    }
    const named = nameTickets(drafts, names);
    if (naming === "koklo" && !named.named) naming = "failed";
    return { version: version.number, tickets: named.tickets, naming };
  },
  async run({ input, ctx, prepared }) {
    const { version, tickets, naming } = prepared as Prepared;
    // Read again in the write's transaction: someone may have created the tickets while Koklo was naming them.
    await refuseBrokenDown(ctx, input.projectId, version);
    await ctx.db.insert(ticketsBreakdowns, {
      projectId: input.projectId,
      version,
      proposal: tickets,
      namedBy: naming === "koklo" ? "koklo" : "rules",
      createdBy: ctx.actor.kind === "system" ? null : ctx.actor.userId,
    });
    await ctx.emit("tickets.changed", { version, tickets: 0 });
    return {
      version,
      tickets: tickets.length,
      sprints: new Set(tickets.map((ticket) => ticket.sprint)).size,
      naming,
    };
  },
  log: ({ output }) =>
    message("tickets.log.proposed", { count: output.tickets, version: output.version }),
});

/** The number the project's next ticket takes: after its highest, never reused; `TK-101` for the first. */
export async function nextNumber(ctx: OperationContext, projectId: string): Promise<number> {
  const [highest] = await ctx.db.select(ticketsTickets, {
    where: { projectId },
    orderBy: [{ column: "number", direction: "desc" }],
    limit: 1,
  });
  return highest ? highest.number + 1 : FIRST_TICKET_NUMBER;
}

/** The breakdown waiting for the version: the latest one nobody created yet. */
async function waitingBreakdown(ctx: OperationContext, projectId: string, version: string) {
  const [waiting] = await ctx.db.select(ticketsBreakdowns, {
    where: { projectId, version, appliedAt: null },
    orderBy: [{ column: "createdAt", direction: "desc" }],
    limit: 1,
  });
  return waiting;
}

const ProposedOut = z.object({
  /** The key it will take (`TK-101`), after the project's highest ticket. */
  key: z.string(),
  title: z.string(),
  /** Its validated screen (`S-02`, `Prestations`); null for a feature served by no screen. */
  screen: z.object({ id: z.string(), title: z.string().nullable() }).nullable(),
  features: z.array(z.string()),
  sprint: z.number().int(),
});

export const BreakdownOut = z.object({
  /** The signed version the app follows; null before the client signed any. */
  version: z.object({ number: z.string(), state: z.enum(SIGNED_STATES) }).nullable(),
  /** Who signed it (a display name; null for a former member) and when; null where Versions does not say. */
  signature: z.object({ by: z.string().nullable(), at: z.string() }).nullable(),
  /** Its tickets were created: the proposal is no longer to create. */
  brokenDown: z.boolean(),
  /** The proposal waiting to be created; null while Koklo proposed none (the window then asks tickets.proposeBreakdown). */
  proposal: z
    .object({
      id: z.uuid(),
      /** Named by Koklo's model, or by the rules (after the screens). */
      namedBy: z.enum(["rules", "koklo"]),
      createdAt: z.string(),
      /** The features and the validated screens the proposal covers (`28 fonctionnalités, 14 écrans`). */
      features: z.number().int(),
      screens: z.number().int(),
      sprints: z.number().int(),
      tickets: z.array(ProposedOut),
    })
    .nullable(),
  /** Whether the person creates the tickets (`tickets.manage`): a Designer reads only. */
  canManage: z.boolean(),
});
export type BreakdownRead = z.infer<typeof BreakdownOut>;

interface SignatureRead {
  readonly signature: { readonly at: string; readonly by: string | null } | null;
}

export const readBreakdown = defineOperation({
  id: "tickets.breakdown",
  summary:
    "Gives the breakdown Koklo proposed for the signed version the app follows (KO-902; `versionId` names a signed version, such as 0.1.0): who signed the version and when, whether its tickets were already created, and the proposal waiting to be created (null while none was proposed: tickets.proposeBreakdown makes one), named by Koklo or by the rules, with the features and validated screens it covers and its tickets in order, each with the key it will take (TK-101 onwards, after the project's highest ticket), its name, its validated screen (id and title; null for a feature served by no screen), its features (F-nnn) and its sprint. Also whether the person may create the tickets (tickets.manage). The agency's.",
  permission: "tickets.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: BreakdownOut,
  async run({ input, ctx }) {
    const [{ versions }, canManage] = await Promise.all([
      ctx.call<{ versions: VersionFact[] }>("versions.list", { projectId: input.projectId }),
      ctx.can("tickets.manage"),
    ]);
    const followed = followedVersion(versions, input.versionId);
    if (!followed) {
      return { version: null, signature: null, brokenDown: false, proposal: null, canManage };
    }
    const number = followed.number;
    const [page, existing, waiting, next] = await Promise.all([
      ctx
        .call<SignatureRead>("versions.get", { projectId: input.projectId, version: number })
        .catch(() => null),
      ctx.db.select(ticketsTickets, {
        where: { projectId: input.projectId, version: number },
        limit: 1,
      }),
      waitingBreakdown(ctx, input.projectId, number),
      nextNumber(ctx, input.projectId),
    ]);
    const brokenDown = existing.length > 0;
    const tickets = waiting && !brokenDown ? waiting.proposal : [];
    return {
      version: { number, state: followed.state as (typeof SIGNED_STATES)[number] },
      signature: page?.signature ? { by: page.signature.by, at: page.signature.at } : null,
      brokenDown,
      proposal:
        waiting && !brokenDown
          ? {
              id: waiting.id,
              namedBy: waiting.namedBy === "koklo" ? ("koklo" as const) : ("rules" as const),
              createdAt: new Date(waiting.createdAt).toISOString(),
              features: new Set(tickets.flatMap((ticket) => ticket.features)).size,
              screens: new Set(tickets.flatMap((ticket) => (ticket.screen ? [ticket.screen] : [])))
                .size,
              sprints: new Set(tickets.map((ticket) => ticket.sprint)).size,
              tickets: tickets.map((ticket, index) => ({
                key: ticketKey(next + index),
                title: ticket.title,
                screen: ticket.screen
                  ? { id: ticket.screen, title: ticket.screenTitle ?? null }
                  : null,
                features: [...ticket.features],
                sprint: ticket.sprint,
              })),
            }
          : null,
      canManage,
    };
  },
});

export const createTickets = defineOperation({
  id: "tickets.create",
  summary:
    "Creates the tickets Koklo proposed for the signed version the app follows (KO-902; `versionId` names a signed version, such as 0.1.0), in one go: its one-week sprints (numbered from 1, the first starting the day after, in the person's time zone) and its tickets in the proposal's order, numbered after the project's highest ticket (TK-101 for the first), each to do, with its screen and its features; the proposal is marked applied and the version moves to construction (versions.markBuilding), so Versions and the project's badge say it is being built. Refused before any version is signed, when no proposal waits (tickets.proposeBreakdown makes one), and once the version's tickets exist (tickets.error.alreadyBrokenDown).",
  permission: "tickets.manage",
  effect: "write",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: z.object({
    version: z.string(),
    tickets: z.number().int(),
    sprints: z.number().int(),
    /** The first and last keys created (`TK-101`, `TK-114`). */
    first: z.string(),
    last: z.string(),
  }),
  async run({ input, ctx }) {
    const version = await signedVersion(ctx, input.projectId, input.versionId);
    // Two people creating at once: one creates, the other is refused as already broken down.
    if (!(await ctx.db.tryLock(`tickets.create:${input.projectId}`))) {
      throw new Conflict({
        key: "tickets.error.alreadyBrokenDown",
        params: { version: version.number },
      });
    }
    await refuseBrokenDown(ctx, input.projectId, version.number);
    const waiting = await waitingBreakdown(ctx, input.projectId, version.number);
    if (!waiting || waiting.proposal.length === 0) {
      throw new Invalid({
        key: "tickets.error.noProposal",
        params: { version: version.number },
        message: `No proposal waits for v${version.number}: ask tickets.proposeBreakdown first.`,
      });
    }
    const createdBy = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    const tomorrow = addCalendarDays(calendarDateIn(new Date(), ctx.timeZone), 1);
    const count = Math.max(...waiting.proposal.map((ticket) => ticket.sprint));
    for (const sprint of sprintDays(count, tomorrow, addCalendarDays)) {
      await ctx.db.insert(ticketsSprints, {
        projectId: input.projectId,
        version: version.number,
        ...sprint,
      });
    }
    const first = await nextNumber(ctx, input.projectId);
    const positions = new Map<number, number>();
    for (const [index, ticket] of waiting.proposal.entries()) {
      const position = positions.get(ticket.sprint) ?? 0;
      positions.set(ticket.sprint, position + 1);
      await ctx.db.insert(ticketsTickets, {
        projectId: input.projectId,
        number: first + index,
        title: ticket.title,
        version: version.number,
        sprint: ticket.sprint,
        screenId: ticket.screen,
        featureIds: [...ticket.features],
        state: "to_do",
        position,
        createdBy,
      });
    }
    await ctx.db.update(ticketsBreakdowns, { id: waiting.id }, { appliedAt: new Date() });
    await ctx.call("versions.markBuilding", {
      projectId: input.projectId,
      version: version.number,
    });
    const total = waiting.proposal.length;
    await ctx.emit("tickets.changed", { version: version.number, tickets: total });
    return {
      version: version.number,
      tickets: total,
      sprints: count,
      first: ticketKey(first),
      last: ticketKey(first + total - 1),
    };
  },
  log: ({ output }) =>
    message("tickets.log.created", {
      count: output.tickets,
      version: output.version,
      first: output.first,
      last: output.last,
    }),
});
