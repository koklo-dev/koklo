/**
 * An agent takes a ticket and reports its session (KO-906, board FinTicketsSession): the developer sees what her agent
 * does on the ticket, step by step, without watching its terminal. An agent is a personal agent token (actor kind
 * `agent`, its `agentId` the token's id) acting with its person's rights; a person or the Koklo agent may take a ticket
 * too, without a session.
 */
import {
  Conflict,
  defineOperation,
  Invalid,
  type MessageRef,
  type OperationContext,
  type RowOf,
  z,
} from "@koklo/kit";
import { calendarDateIn } from "@koklo/kit/time";
import {
  ticketsSessionSteps,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "../db/tables.ts";
import { byPlace, changedPlaces, moveTicket, stateOf } from "../domain/board.ts";
import {
  AGENT_CLIENTS,
  type AgentClient,
  clientOfName,
  KNOWN_STEPS,
  knownStepMessage,
  STEP_SOURCES,
  STEP_WORDS_MAX,
  type StepSource,
} from "../domain/session.ts";
import { sprintState } from "../domain/sprints.ts";
import { branchOf } from "../domain/ticket.ts";
import {
  followedVersion,
  sprintCounts,
  TICKET_STATES,
  ticketKey,
  type VersionFact,
} from "../domain/tickets.ts";
import { message } from "../messages.ts";
import { changed, SIGNED_STATES, TicketKey, ticketOf, Written, writtenOf } from "./board.ts";
import { VersionNumber } from "./overview.ts";
import { FixOut, fixesOf } from "./screen-rows.ts";

/** The `agentId` of the Koklo agent, Koklo's own server agent: it acts without a token, so it opens no session. */
const KOKLO_AGENT = "koklo";

/** The personal agent token the caller acts with; null for a person, the Koklo agent or the platform. */
export function agentTokenOf(ctx: OperationContext): string | null {
  return ctx.actor.kind === "agent" && ctx.actor.agentId !== KOKLO_AGENT ? ctx.actor.agentId : null;
}

/** The person the caller is or acts for. */
function personOf(ctx: OperationContext): string {
  if (ctx.actor.kind === "system") {
    throw new Invalid({
      key: "tickets.error.noPerson",
      message: "Only a person or her agent takes a ticket.",
    });
  }
  return ctx.actor.userId;
}

type SessionRow = RowOf<typeof ticketsSessions>;

/** The ticket's open sessions (one at most in practice), the latest first. */
async function openSessions(ctx: OperationContext, ticketId: string) {
  const rows = await ctx.db.select(ticketsSessions, {
    where: { ticketId, state: "working" },
    orderBy: [{ column: "startedAt", direction: "desc" }],
  });
  return rows;
}

/** The open session the calling agent holds on the ticket, or a refusal naming the ticket. */
async function ownSession(ctx: OperationContext, ticket: { id: string; number: number }) {
  const token = agentTokenOf(ctx);
  const session = token
    ? (await openSessions(ctx, ticket.id)).find((row) => row.agentTokenId === token)
    : undefined;
  if (!session) {
    throw new Conflict({
      key: "tickets.error.noSession",
      params: { key: ticketKey(ticket.number) },
      message: `No session of this agent is open on ${ticketKey(ticket.number)}: take it first (tickets.take).`,
    });
  }
  return session;
}

/**
 * Adds a step to a session and tells the open windows (the Session tab adds the row live). Used by the agent's reports,
 * by the brief's reading (KO-1285) and by GitHub's pushes on the ticket's branch (KO-907).
 */
export async function addStep(
  ctx: OperationContext,
  session: { id: string },
  version: string,
  step: { source: StepSource; message?: MessageRef; words?: string },
) {
  const row = await ctx.db.insert(ticketsSessionSteps, {
    sessionId: session.id,
    at: new Date(),
    source: step.source,
    messageKey: step.message?.key ?? null,
    params: (step.message?.params as Record<string, string | number> | undefined) ?? null,
    words: step.words ?? null,
  });
  await changed(ctx, version, 1);
  return row;
}

/** The open session an agent holds on a ticket, if any: where a read of the brief is noted (KO-1285). */
export async function heldSession(ctx: OperationContext, ticketId: string) {
  const token = agentTokenOf(ctx);
  if (!token) return undefined;
  return (await openSessions(ctx, ticketId)).find((row) => row.agentTokenId === token);
}

/** The agent's product, as its token says (KO-909); `other` where it cannot be read. */
async function clientOfToken(ctx: OperationContext, token: string): Promise<AgentClient> {
  const tokens = await ctx
    .call<{ id: string; name: string; client?: string }[]>("agents.listTokens", {})
    .catch(() => []);
  const found = tokens.find((row) => row.id === token);
  if (!found) return "other";
  return found.client && (AGENT_CLIENTS as readonly string[]).includes(found.client)
    ? (found.client as AgentClient)
    : clientOfName(found.name);
}

const TicketInput = z.object({ projectId: z.uuid(), ticket: TicketKey });

const Mine = z.object({
  key: z.string(),
  title: z.string(),
  state: z.enum(TICKET_STATES),
  blockedReason: z.string().nullable(),
  /** The validated screen it builds (`S-06`); null for a feature alone. */
  screen: z.string().nullable(),
  /** The branch its work goes in (`tk-110-payer-l-acompte`). */
  branch: z.string(),
  /** The caller (an agent) holds its open session. */
  taken: z.boolean(),
  /** The fix a person asked after its built screen drifted (KO-908): the elements to put back; null when none waits. */
  fix: FixOut,
});

export const readMine = defineOperation({
  id: "tickets.mine",
  summary:
    "The tickets of the caller's person in the current sprint of the signed version the app follows (KO-906; `versionId` names a signed version, such as 0.1.0): the sprint being built (else the next one), and its tickets held by the person, to_do first then in_progress, in_review and done, each with its key (TK-110), title, state, blocked reason, the validated screen it builds, its branch, whether the calling agent already holds its session, and `fix`, the fix a person asked after its pushed screen drifted (each element, its support, how and how far it drifts), null when none waits (KO-908). An agent reads it to choose what to take (tickets.take), then tickets.brief. The agency's.",
  permission: "tickets.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: z.object({
    version: z.object({ number: z.string(), state: z.enum(SIGNED_STATES) }).nullable(),
    sprint: z.number().int().nullable(),
    tickets: z.array(Mine),
  }),
  async run({ input, ctx }) {
    const person = personOf(ctx);
    const { versions } = await ctx.call<{ versions: VersionFact[] }>("versions.list", {
      projectId: input.projectId,
    });
    const followed = followedVersion(versions, input.versionId);
    if (!followed) return { version: null, sprint: null, tickets: [] };
    const version = {
      number: followed.number,
      state: followed.state as (typeof SIGNED_STATES)[number],
    };
    const where = { projectId: input.projectId, version: version.number };
    const [sprints, all] = await Promise.all([
      ctx.db.select(ticketsSprints, { where }),
      ctx.db.select(ticketsTickets, { where }),
    ]);
    const today = calendarDateIn(new Date(), ctx.timeZone);
    const counted = sprintCounts(sprints, all).sort((a, b) => a.number - b.number);
    const current =
      counted.find((sprint) => sprintState(sprint, today) === "in_progress") ??
      counted.find((sprint) => sprintState(sprint, today) === "upcoming") ??
      counted.at(-1);
    if (!current) return { version, sprint: null, tickets: [] };
    const own = all
      .filter((ticket) => ticket.sprint === current.number && ticket.assigneeId === person)
      .map((ticket) => ({ ...ticket, state: stateOf(ticket.state) }))
      .sort(
        (a, b) => TICKET_STATES.indexOf(a.state) - TICKET_STATES.indexOf(b.state) || byPlace(a, b),
      );
    const token = agentTokenOf(ctx);
    const held =
      token && own.length > 0
        ? await ctx.db.select(ticketsSessions, {
            where: { ticketId: own.map((ticket) => ticket.id), state: "working" },
          })
        : [];
    const fixes = await fixesOf(
      ctx,
      own.map((ticket) => ticket.id),
    );
    return {
      version,
      sprint: current.number,
      tickets: own.map((ticket) => ({
        key: ticketKey(ticket.number),
        title: ticket.title,
        state: ticket.state,
        blockedReason: ticket.blockedReason?.trim() || null,
        screen: ticket.screenId ?? null,
        branch: branchOf(ticket.number, ticket.title),
        taken: held.some((row) => row.ticketId === ticket.id && row.agentTokenId === token),
        fix: fixes.get(ticket.id) ?? null,
      })),
    };
  },
});

export const takeTicket = defineOperation({
  id: "tickets.take",
  summary:
    "Takes a ticket of the project for the caller's person (KO-906; `ticket` is its key, such as TK-110): gives it to her if nobody holds it, moves it from to_do to in_progress, and, for a local agent with its personal token, opens its session (the ticket's Session tab shows the steps the agent then reports with tickets.report, until tickets.endSession). A person or the Koklo agent takes it without a session. Refused (tickets.error.taken) when another person holds it or another agent's session is open on it. Taking again a ticket the agent already holds changes nothing. Then read tickets.brief. The agency's, not the Designer's (tickets.manage).",
  permission: "tickets.manage",
  effect: "write",
  input: TicketInput,
  output: Written.extend({ session: z.boolean() }),
  async run({ input, ctx }) {
    const person = personOf(ctx);
    const token = agentTokenOf(ctx);
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const key = ticketKey(ticket.number);
    const open = await openSessions(ctx, ticket.id);
    const other = open.find((row) => row.agentTokenId !== token);
    const holder =
      ticket.assigneeId && ticket.assigneeId !== person
        ? ticket.assigneeId
        : (other?.personId ?? null);
    if (holder || (token && other)) {
      const names = holder ? await ctx.people.names([holder]) : new Map<string, string>();
      throw new Conflict({
        key: "tickets.error.taken",
        params: { key, name: (holder && names.get(holder)) || "—" },
        message: `${key} is already taken by someone else.`,
      });
    }
    const mine = token ? open.find((row) => row.agentTokenId === token) : undefined;
    if (ticket.assigneeId !== person) {
      await ctx.db.update(ticketsTickets, { id: ticket.id }, { assigneeId: person });
    }
    let placed = { ...ticket, assigneeId: person };
    if (stateOf(ticket.state) === "to_do") {
      const where = { projectId: input.projectId, version: ticket.version };
      const board = (await ctx.db.select(ticketsTickets, { where })).map((row) => ({
        ...row,
        state: stateOf(row.state),
      }));
      const after = moveTicket(board, ticket.number, { state: "in_progress" });
      for (const row of changedPlaces(board, after)) {
        await ctx.db.update(
          ticketsTickets,
          { id: row.id },
          { state: row.state, sprint: row.sprint, position: row.position },
        );
      }
      const moved = after.find((row) => row.number === ticket.number);
      if (moved) placed = { ...placed, state: moved.state, position: moved.position };
    }
    if (token && !mine) {
      await ctx.db.insert(ticketsSessions, {
        projectId: input.projectId,
        ticketId: ticket.id,
        agentTokenId: token,
        personId: person,
        client: await clientOfToken(ctx, token),
        startedAt: new Date(),
        state: "working",
      });
    }
    const changedAnything =
      ticket.assigneeId !== person || placed.state !== ticket.state || (token && !mine);
    if (changedAnything) await changed(ctx, ticket.version, 1);
    return { ...writtenOf(placed), session: token !== null };
  },
  log: ({ output }) => message("tickets.log.taken", { key: output.key }),
  // Taking again what the agent already holds says nothing new.
  logWindowMinutes: 60,
});

export const reportStep = defineOperation({
  id: "tickets.report",
  summary: `Reports a step of the calling agent's session on a ticket it took (KO-906; \`ticket\` is its key, such as TK-110): a known \`step\` (branch: the branch was created, \`branch\` its name, the ticket's own by default; tests_written: \`count\` tests were written, one per criterion; tests_passing: all tests pass on its machine; pull_request: pull request \`number\` was opened and a review asked) or its own \`words\`, ${STEP_WORDS_MAX} characters at most. The ticket's Session tab shows it live with its time. Only the agent holding the ticket's open session reports (tickets.error.noSession otherwise). The agency's, not the Designer's (tickets.manage).`,
  permission: "tickets.manage",
  effect: "write",
  input: TicketInput.extend({
    step: z.enum(KNOWN_STEPS).optional(),
    words: z.string().trim().min(1).max(STEP_WORDS_MAX).optional(),
    branch: z.string().trim().min(1).max(120).optional(),
    count: z.number().int().min(0).max(10000).optional(),
    number: z.number().int().min(1).optional(),
  }).refine((value) => (value.step === undefined) !== (value.words === undefined), {
    message: "Give a known step or your own words, one of the two.",
    path: ["step"],
  }),
  output: z.object({
    key: z.string(),
    step: z.object({ id: z.string(), at: z.string(), text: z.string() }),
  }),
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const session = await ownSession(ctx, ticket);
    let said: MessageRef | undefined;
    if (input.step) {
      const known = knownStepMessage(input.step, {
        branch: input.branch ?? branchOf(ticket.number, ticket.title),
        count: input.count,
        number: input.number,
      });
      if ("missing" in known) {
        throw new Invalid({
          key: "tickets.error.stepFact",
          params: { step: input.step, fact: known.missing },
          message: `The step ${input.step} needs \`${known.missing}\`.`,
        });
      }
      said = known;
    }
    const row = await addStep(ctx, session, ticket.version, {
      source: "agent",
      ...(said ? { message: said } : {}),
      ...(input.words ? { words: input.words } : {}),
    });
    return {
      key: ticketKey(ticket.number),
      step: {
        id: row.id,
        at: row.at.toISOString(),
        text: input.words ?? (said ? ctx.t(said) : ""),
      },
    };
  },
  // A step is the session's, shown in its tab: the project's log keeps the take and the end, not every step.
  log: () => null,
});

export const endSession = defineOperation({
  id: "tickets.endSession",
  summary:
    "Ends the calling agent's session on a ticket (KO-906; `ticket` is its key, such as TK-110): its Session tab says it ended and when; the ticket stays where it is and held by the person. Only the agent holding the open session ends it (tickets.error.noSession otherwise). The agency's, not the Designer's (tickets.manage).",
  permission: "tickets.manage",
  effect: "write",
  input: TicketInput,
  output: z.object({ key: z.string(), endedAt: z.string() }),
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const session = await ownSession(ctx, ticket);
    const endedAt = new Date();
    await ctx.db.update(ticketsSessions, { id: session.id }, { state: "ended", endedAt });
    await changed(ctx, ticket.version, 1);
    return { key: ticketKey(ticket.number), endedAt: endedAt.toISOString() };
  },
  log: ({ output }) => message("tickets.log.sessionEnded", { key: output.key }),
});

const Step = z.object({
  id: z.string(),
  /** When, an ISO instant (the tab shows its time, `09:12`). */
  at: z.string(),
  source: z.enum(STEP_SOURCES),
  /** `A créé la branche tk-110-acompte`, in the reader's language, or the agent's own words. */
  text: z.string(),
});

export const SessionOut = z.object({
  /** The ticket's open session, else its latest; null when no agent took it. */
  session: z
    .object({
      state: z.enum(["working", "ended"]),
      client: z.enum(AGENT_CLIENTS),
      /** The agent's person, her name (null for a former member) and her role in the agency (null where unread). */
      person: z.object({
        id: z.string(),
        name: z.string().nullable(),
        role: z.string().nullable(),
      }),
      startedAt: z.string(),
      endedAt: z.string().nullable(),
      steps: z.array(Step),
    })
    .nullable(),
});
export type SessionRead = z.infer<typeof SessionOut>;

/** The person's role in the agency (`dev`), as `team.members` lists it; null where the team cannot be read. */
async function roleOf(ctx: OperationContext, person: string) {
  const team = await ctx
    .call<{ members: { id: string; role: string }[] }>("team.members", {})
    .catch(() => null);
  return team?.members.find((member) => member.id === person)?.role ?? null;
}

export const readSession = defineOperation({
  id: "tickets.session",
  summary:
    "A ticket's agent session as its Session tab shows it (KO-906; `ticket` is its key, such as TK-110): the open session, else the latest (null when no agent took the ticket), its state (working, ended), the agent's product (claude-code, codex, cursor, other), its person with her role, when it started and ended, and its steps in order, each with its time, who added it (agent, github, koklo) and what it says in the reader's language or the agent's own words. The agency's.",
  permission: "tickets.read",
  effect: "read",
  input: TicketInput,
  output: SessionOut,
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const [latest] = (await latestSessions(ctx, [ticket.id])).values();
    if (!latest) return { session: null };
    const [steps, names, role] = await Promise.all([
      ctx.db.select(ticketsSessionSteps, {
        where: { sessionId: latest.id },
        orderBy: [{ column: "at", direction: "asc" }],
      }),
      ctx.people.names([latest.personId]),
      roleOf(ctx, latest.personId),
    ]);
    return {
      session: {
        state: latest.state === "ended" ? ("ended" as const) : ("working" as const),
        client: clientOf(latest.client),
        person: { id: latest.personId, name: names.get(latest.personId) ?? null, role },
        startedAt: latest.startedAt.toISOString(),
        endedAt: latest.endedAt ? latest.endedAt.toISOString() : null,
        steps: steps.map((step) => ({
          id: step.id,
          at: step.at.toISOString(),
          source: (STEP_SOURCES as readonly string[]).includes(step.source)
            ? (step.source as StepSource)
            : ("agent" as const),
          text:
            step.words ??
            (step.messageKey ? ctx.t({ key: step.messageKey, params: step.params ?? {} }) : ""),
        })),
      },
    };
  },
});

const clientOf = (value: string): AgentClient =>
  (AGENT_CLIENTS as readonly string[]).includes(value) ? (value as AgentClient) : "other";

/** Each ticket's open session, else its latest, by ticket id (the page's `Moussa et son agent`, the Session tab). */
export async function latestSessions(ctx: OperationContext, ticketIds: readonly string[]) {
  const latest = new Map<string, SessionRow>();
  if (ticketIds.length === 0) return latest;
  const rows = await ctx.db.select(ticketsSessions, {
    where: { ticketId: [...ticketIds] },
    orderBy: [{ column: "startedAt", direction: "desc" }],
  });
  for (const row of rows) {
    const before = latest.get(row.ticketId);
    if (!before || (before.state !== "working" && row.state === "working")) {
      latest.set(row.ticketId, row);
    }
  }
  return latest;
}

/** The agent working on a ticket, with its product, as the page names it; null when no agent ever took it. */
export async function agentOf(ctx: OperationContext, ticketId: string) {
  const session = (await latestSessions(ctx, [ticketId])).get(ticketId);
  return session ? { client: clientOf(session.client) } : null;
}
