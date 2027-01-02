import { defineOperation, Invalid, NotFound, type OperationContext, z } from "@koklo/kit";
import { calendarDateIn } from "@koklo/kit/time";
import {
  ticketsBreakdowns,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "../db/tables.ts";
import {
  BLOCKED_REASON_MAX,
  byPlace,
  changedPlaces,
  moveTicket,
  stateOf,
} from "../domain/board.ts";
import { SPRINT_STATES, sprintState } from "../domain/sprints.ts";
import {
  DEFECT_KINDS,
  type DefectKind,
  followedVersion,
  sprintCounts,
  TICKET_STATES,
  ticketKey,
  type VersionFact,
} from "../domain/tickets.ts";
import { message } from "../messages.ts";
import { VersionNumber } from "./overview.ts";
import { latestPullRequests } from "./pull-request-rows.ts";
import { driftOfScreens, latestScreens } from "./screen-rows.ts";

/** A ticket's pull request while open and not merged (KO-907): its number on the card and before `Terminé`. */
const openPullRequest = (row: { number: number; state: string } | undefined) =>
  row?.state === "open" ? { number: row.number } : null;

export const SIGNED_STATES = ["validated", "construction", "acceptance", "delivered"] as const;

/** A ticket named by its key (`TK-113`, `tk-113`) or its number (`113`). */
export const TicketKey = z
  .string()
  .trim()
  .regex(/^(?:tk-)?\d{1,9}$/i)
  .transform((value) => Number(value.replace(/^tk-/i, "")));

const Person = z.object({ id: z.string(), name: z.string().nullable() });

const BoardTicket = z.object({
  key: z.string(),
  number: z.number().int(),
  title: z.string(),
  state: z.enum(TICKET_STATES),
  /** Its place in its column, from 0. */
  position: z.number().int(),
  /** Why it is blocked (`attend la clé Stripe de test`); null when it is not. A flag: it stays in its column. */
  blockedReason: z.string().nullable(),
  /** The person holding it (her name null for a former member); null when nobody holds it. */
  assignee: Person.nullable(),
  /** The validated screen it builds (`S-06`, with its title when the breakdown kept it); null for a feature alone. */
  screen: z.object({ id: z.string(), title: z.string().nullable() }).nullable(),
  /** How many features it carries. */
  features: z.number().int(),
  /** An agent works on it now (its session, KO-906). */
  agent: z.boolean(),
  /** The largest drift of its last failed screen check, in pixels (KO-908); null when none failed. */
  drift: z.number().int().nullable(),
  /** Its pull request while open and not merged (KO-907); null when there is none. */
  pullRequest: z.object({ number: z.number().int() }).nullable(),
  /** An acceptance defect (KO-1007: `Anomalie de recette`), blocking or minor; null for a ticket of the breakdown. */
  defect: z.enum(DEFECT_KINDS).nullable(),
});

export const SprintOut = z.object({
  /** The signed version the app follows; null before the client signed any. */
  version: z.object({ number: z.string(), state: z.enum(SIGNED_STATES) }).nullable(),
  /** The sprint, with its days, its tickets done out of all and its state; null when the version has no such sprint. */
  sprint: z
    .object({
      number: z.number().int(),
      startsOn: z.string(),
      endsOn: z.string(),
      total: z.number().int(),
      done: z.number().int(),
      state: z.enum(SPRINT_STATES),
    })
    .nullable(),
  /** The version's sprints' numbers: where a ticket can go. */
  sprints: z.array(z.number().int()),
  /** The sprint's tickets, column by column (to do, in progress, in review, done), each in its place. */
  tickets: z.array(BoardTicket),
  /** The agency's people a ticket can be given to (`Attribuer à…`); empty for who cannot move tickets. */
  people: z.array(z.object({ id: z.string(), name: z.string() })),
  /** Whether the person moves, gives and flags tickets (`tickets.manage`): a Designer reads only. */
  canManage: z.boolean(),
});
export type SprintRead = z.infer<typeof SprintOut>;
export type BoardTicketRead = z.infer<typeof BoardTicket>;

/** The screens' titles the applied breakdown kept (`S-06` → `Paiement de l’acompte`). */
export async function screenTitles(ctx: OperationContext, projectId: string, version: string) {
  const breakdowns = await ctx.db.select(ticketsBreakdowns, { where: { projectId, version } });
  const titles = new Map<string, string>();
  for (const breakdown of breakdowns.filter((row) => row.appliedAt)) {
    for (const ticket of breakdown.proposal) {
      if (ticket.screen && ticket.screenTitle) titles.set(ticket.screen, ticket.screenTitle);
    }
  }
  return titles;
}

/** The agency's people, as `team.members` lists them; none where the team cannot be read. */
async function teamOf(ctx: OperationContext) {
  const team = await ctx
    .call<{ members: { id: string; name: string }[] }>("team.members", {})
    .catch(() => null);
  return (team?.members ?? []).map((member) => ({ id: member.id, name: member.name }));
}

export const readSprint = defineOperation({
  id: "tickets.sprint",
  summary:
    "One sprint of the signed version the app follows, as its board shows it (KO-904; `sprint` is its number, 1 for the first; `versionId` names a signed version, such as 0.1.0): its first and last days (calendar dates), its tickets done out of all and its state, the version's sprints' numbers, and its tickets column by column (to_do, in_progress, in_review, done), each in its place with its key (TK-111), title, the person holding it, the validated screen it builds, how many features it carries, its blocked reason (null when not blocked), whether an agent works on it, its screen drift in pixels and its open pull request. Also the people a ticket can be given to and whether the person may move tickets (tickets.manage). `sprint` is null when the version has no such sprint. The agency's.",
  permission: "tickets.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    sprint: z.number().int().min(1),
  }),
  output: SprintOut,
  async run({ input, ctx }) {
    const [{ versions }, canManage] = await Promise.all([
      ctx.call<{ versions: VersionFact[] }>("versions.list", { projectId: input.projectId }),
      ctx.can("tickets.manage"),
    ]);
    const followed = followedVersion(versions, input.versionId);
    const empty = { sprint: null, sprints: [], tickets: [], people: [], canManage };
    if (!followed) return { version: null, ...empty };
    const version = {
      number: followed.number,
      state: followed.state as (typeof SIGNED_STATES)[number],
    };
    const where = { projectId: input.projectId, version: version.number };
    const [sprints, all, titles, team, working] = await Promise.all([
      ctx.db.select(ticketsSprints, { where }),
      ctx.db.select(ticketsTickets, { where }),
      screenTitles(ctx, input.projectId, version.number),
      canManage ? teamOf(ctx) : Promise.resolve([]),
      // The tickets an agent works on now (their open sessions, KO-906): the robot on their card.
      ctx.db.select(ticketsSessions, { where: { projectId: input.projectId, state: "working" } }),
    ]);
    const counted = sprintCounts(sprints, all).find((sprint) => sprint.number === input.sprint);
    const numbers = sprints.map((sprint) => sprint.number).sort((a, b) => a - b);
    if (!counted) return { version, ...empty, sprints: numbers };
    const own = all
      .filter((ticket) => ticket.sprint === input.sprint)
      .map((ticket) => ({ ...ticket, state: stateOf(ticket.state) }))
      .sort(
        (a, b) => TICKET_STATES.indexOf(a.state) - TICKET_STATES.indexOf(b.state) || byPlace(a, b),
      );
    const held = [
      ...new Set(own.flatMap((ticket) => (ticket.assigneeId ? [ticket.assigneeId] : []))),
    ];
    const [names, pulls, screens] = await Promise.all([
      held.length > 0 ? ctx.people.names(held) : Promise.resolve(new Map<string, string>()),
      latestPullRequests(
        ctx,
        own.map((ticket) => ticket.id),
      ),
      latestScreens(
        ctx,
        own.map((ticket) => ticket.id),
      ),
    ]);
    const today = calendarDateIn(new Date(), ctx.timeZone);
    return {
      version,
      sprint: { ...counted, state: sprintState(counted, today) },
      sprints: numbers,
      tickets: own.map((ticket) => ({
        key: ticketKey(ticket.number),
        number: ticket.number,
        title: ticket.title,
        state: ticket.state,
        position: ticket.position,
        blockedReason: ticket.blockedReason?.trim() || null,
        assignee: ticket.assigneeId
          ? { id: ticket.assigneeId, name: names.get(ticket.assigneeId) ?? null }
          : null,
        screen: ticket.screenId
          ? { id: ticket.screenId, title: titles.get(ticket.screenId) ?? null }
          : null,
        features: ticket.featureIds.length,
        agent: working.some((session) => session.ticketId === ticket.id),
        drift: driftOfScreens(screens.get(ticket.id)),
        pullRequest: openPullRequest(pulls.get(ticket.id)),
        defect: defectOf(ticket.defect),
      })),
      people: team,
      canManage,
    };
  },
});

/** The project's ticket by its number, or a refusal naming it. */
export async function ticketOf(ctx: OperationContext, projectId: string, number: number) {
  const [ticket] = await ctx.db.select(ticketsTickets, {
    where: { projectId, number },
    limit: 1,
  });
  if (!ticket) {
    throw new NotFound({
      key: "tickets.error.noTicket",
      params: { key: ticketKey(number) },
      message: `No ticket ${ticketKey(number)} in this project.`,
    });
  }
  return ticket;
}

/** A ticket as a write gives it back. */
export const Written = z.object({
  key: z.string(),
  version: z.string(),
  sprint: z.number().int(),
  state: z.enum(TICKET_STATES),
  position: z.number().int(),
  blockedReason: z.string().nullable(),
  assigneeId: z.string().nullable(),
});

export const writtenOf = (ticket: {
  number: number;
  version: string;
  sprint: number;
  state: string;
  position: number;
  blockedReason?: string | null;
  assigneeId?: string | null;
}) => ({
  key: ticketKey(ticket.number),
  version: ticket.version,
  sprint: ticket.sprint,
  state: stateOf(ticket.state),
  position: ticket.position,
  blockedReason: ticket.blockedReason ?? null,
  assigneeId: ticket.assigneeId ?? null,
});

/** A ticket's defect kind as stored, or null for a ticket of the breakdown. */
export const defectOf = (defect: string | null | undefined): DefectKind | null =>
  defect === "blocking" || defect === "minor" ? defect : null;

/**
 * Tells the Acceptance module that an acceptance defect's ticket entered `Terminé` or left it (KO-1007), so its return
 * closes (or opens again) and the client's trial goes back to replay. Nothing for a ticket of the breakdown.
 */
export async function defectMoved(
  ctx: OperationContext,
  ticket: { readonly number: number; readonly returnId?: string | null },
  from: string,
  to: string,
) {
  if (!ticket.returnId || (from === "done") === (to === "done")) return;
  await ctx.emit("tickets.defectChanged", {
    returnId: ticket.returnId,
    ticket: ticketKey(ticket.number),
    done: to === "done",
  });
}

/** Tells the open windows of the project that tickets changed (KO-1280: only the Tickets queries read again). */
export const changed = (ctx: OperationContext, version: string, tickets: number) =>
  ctx.emit("tickets.changed", { version, tickets });

export const moveTicketOperation = defineOperation({
  id: "tickets.move",
  summary:
    "Moves a ticket of the project (`ticket` is its key, such as TK-113) on its sprint's board (KO-904): to another column (`state`: to_do, in_progress, in_review, done), to a place in its column (`position`, from 0 for the top; at the end when left out) and or to another sprint of its version (`sprint`, its number). A blocked ticket stays blocked wherever it goes. Moving to done by hand while its pull request is open and not merged: the screen asks the person to confirm first, and so should an agent. The agency's, not the Designer's (tickets.manage).",
  permission: "tickets.manage",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    ticket: TicketKey,
    state: z.enum(TICKET_STATES).optional(),
    position: z.number().int().min(0).optional(),
    sprint: z.number().int().min(1).optional(),
  }),
  output: Written.extend({ from: z.object({ state: z.enum(TICKET_STATES), sprint: z.number() }) }),
  async run({ input, ctx }) {
    if (input.state === undefined && input.position === undefined && input.sprint === undefined) {
      throw new Invalid({
        key: "tickets.error.nowhere",
        message: "Say where the ticket goes: state, position or sprint.",
      });
    }
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const where = { projectId: input.projectId, version: ticket.version };
    if (input.sprint !== undefined && input.sprint !== ticket.sprint) {
      const [sprint] = await ctx.db.select(ticketsSprints, {
        where: { ...where, number: input.sprint },
        limit: 1,
      });
      if (!sprint) {
        throw new Invalid({
          key: "tickets.error.noSprint",
          params: { sprint: input.sprint, version: ticket.version },
          message: `v${ticket.version} has no sprint ${input.sprint}.`,
        });
      }
    }
    const board = (await ctx.db.select(ticketsTickets, { where })).map((row) => ({
      ...row,
      state: stateOf(row.state),
    }));
    const after = moveTicket(board, ticket.number, input);
    const from = { state: stateOf(ticket.state), sprint: ticket.sprint };
    for (const row of changedPlaces(board, after)) {
      const doneAt =
        row.number !== ticket.number || row.state === from.state
          ? {}
          : { doneAt: row.state === "done" ? new Date() : null };
      await ctx.db.update(
        ticketsTickets,
        { id: row.id },
        { state: row.state, sprint: row.sprint, position: row.position, ...doneAt },
      );
    }
    const moved = after.find((row) => row.number === ticket.number) ?? ticket;
    await defectMoved(ctx, ticket, from.state, moved.state);
    await changed(ctx, ticket.version, 1);
    return { ...writtenOf(moved), from };
  },
  log: ({ output }) => {
    if (output.sprint !== output.from.sprint) {
      return message("tickets.log.movedSprint", { key: output.key, sprint: output.sprint });
    }
    if (output.state !== output.from.state) {
      return message("tickets.log.moved", { key: output.key, state: output.state });
    }
    // A ticket put higher or lower in its column: nothing worth a line in the log.
    return null;
  },
});

export const assignTicket = defineOperation({
  id: "tickets.assign",
  summary:
    "Gives a ticket of the project (`ticket` is its key, such as TK-113) to a person of the agency who can read the project (`assigneeId`, as tickets.sprint's people list them), or to nobody (null) (KO-904). The agency's, not the Designer's (tickets.manage).",
  permission: "tickets.manage",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    ticket: TicketKey,
    assigneeId: z.string().min(1).nullable(),
  }),
  output: Written,
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    if (input.assigneeId) {
      const names = await ctx.people.names([input.assigneeId]);
      if (!names.has(input.assigneeId)) {
        throw new Invalid({
          key: "tickets.error.notMember",
          message: "The person is not a member who can read this project.",
        });
      }
    }
    const [row] = await ctx.db.update(
      ticketsTickets,
      { id: ticket.id },
      { assigneeId: input.assigneeId },
    );
    await changed(ctx, ticket.version, 1);
    return writtenOf(row ?? { ...ticket, assigneeId: input.assigneeId });
  },
  log: ({ output }) =>
    output.assigneeId
      ? message("tickets.log.assigned", { key: output.key })
      : message("tickets.log.unassigned", { key: output.key }),
});

export const blockTicket = defineOperation({
  id: "tickets.block",
  summary: `Flags a ticket of the project blocked (\`ticket\` is its key, such as TK-111) with its reason, ${BLOCKED_REASON_MAX} characters at most, in the person's words (\`attend la clé Stripe de test\`) (KO-904). Blocked is a flag, not a state: the ticket stays in its column, shows its reason on the board and waits for a person on the Sprints page until tickets.unblock clears it. Flagging it again replaces the reason. The agency's, not the Designer's (tickets.manage).`,
  permission: "tickets.manage",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    ticket: TicketKey,
    reason: z.string().trim().min(1).max(BLOCKED_REASON_MAX),
  }),
  output: Written,
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const [row] = await ctx.db.update(
      ticketsTickets,
      { id: ticket.id },
      { blockedReason: input.reason },
    );
    await changed(ctx, ticket.version, 1);
    return writtenOf(row ?? { ...ticket, blockedReason: input.reason });
  },
  log: ({ output }) => message("tickets.log.blocked", { key: output.key }),
});

export const unblockTicket = defineOperation({
  id: "tickets.unblock",
  summary:
    "Clears a ticket's blocked flag (`ticket` is its key, such as TK-111) (KO-904): it stays in its column and no longer waits for a person. Nothing changes for a ticket that is not blocked. The agency's, not the Designer's (tickets.manage).",
  permission: "tickets.manage",
  effect: "write",
  input: z.object({ projectId: z.uuid(), ticket: TicketKey }),
  output: Written,
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    if (!ticket.blockedReason) return writtenOf(ticket);
    const [row] = await ctx.db.update(ticketsTickets, { id: ticket.id }, { blockedReason: null });
    await changed(ctx, ticket.version, 1);
    return writtenOf(row ?? { ...ticket, blockedReason: null });
  },
  log: ({ output }) => message("tickets.log.unblocked", { key: output.key }),
});
