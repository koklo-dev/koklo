import {
  defineOperation,
  defineSearch,
  type OperationContext,
  searchInput,
  searchOutput,
  z,
} from "@koklo/kit";
import { calendarDateIn } from "@koklo/kit/time";
import { ticketsSprints, ticketsTickets } from "../db/tables.ts";
import { SPRINT_STATES, searchTickets, sprintState, waitingTickets } from "../domain/sprints.ts";
import {
  followedVersion,
  sprintCounts,
  TICKET_STATES,
  ticketKey,
  type VersionFact,
} from "../domain/tickets.ts";
import { VersionNumber } from "./overview.ts";
import { latestPullRequests, waitsForReview } from "./pull-request-rows.ts";
import { driftOfScreens, latestScreens } from "./screen-rows.ts";

const SIGNED_STATES = ["validated", "construction", "acceptance", "delivered"] as const;
const FollowedVersion = z.object({ number: z.string(), state: z.enum(SIGNED_STATES) }).nullable();

/** The person a ticket is with: her display name, null for a former member; the field is null when nobody holds it. */
const Assignee = z.object({ id: z.string(), name: z.string().nullable() }).nullable();

export const SprintsOut = z.object({
  /** The signed version the app follows (`tickets.overview`'s); null before the client signed any. */
  version: FollowedVersion,
  /** When the client signed it (an instant); null where Versions does not say. */
  signedAt: z.string().nullable(),
  /** The version's tickets, and those done. */
  tickets: z.object({ total: z.number().int(), done: z.number().int() }),
  /** Its sprints in order, with their days (calendar dates), their tickets done out of all, and their state. */
  sprints: z.array(
    z.object({
      number: z.number().int(),
      startsOn: z.string(),
      endsOn: z.string(),
      total: z.number().int(),
      done: z.number().int(),
      state: z.enum(SPRINT_STATES),
    }),
  ),
  /** The tickets that wait for a person, most urgent first, each with why. */
  waiting: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      assignee: Assignee,
      reason: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("defect") }),
        z.object({ kind: z.literal("review") }),
        z.object({ kind: z.literal("blocked"), reason: z.string() }),
        z.object({ kind: z.literal("drift"), pixels: z.number().int() }),
      ]),
    }),
  ),
});
export type SprintsRead = z.infer<typeof SprintsOut>;

/** The signed version the app follows, or null before the client signed any. */
async function followed(ctx: OperationContext, projectId: string, asked?: string) {
  const { versions } = await ctx.call<{ versions: VersionFact[] }>("versions.list", { projectId });
  const version = followedVersion(versions, asked);
  return version
    ? { number: version.number, state: version.state as (typeof SIGNED_STATES)[number] }
    : null;
}

/** Display names of the people holding the tickets: a former member is left out (her name reads null). */
async function assigneesOf(ctx: OperationContext, ids: readonly (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  const names = wanted.length > 0 ? await ctx.people.names(wanted) : new Map<string, string>();
  return (id: string | null) => (id ? { id, name: names.get(id) ?? null } : null);
}

export const readSprints = defineOperation({
  id: "tickets.sprints",
  summary:
    "The Sprints page of the Tickets app (KO-903) for the signed version the app follows (`versionId` names a signed version, such as 0.1.0; null before the client signed any): when the client signed it, its tickets and those done, its one-week sprints in order with their first and last days (calendar dates), their tickets done out of all and their state (done once all its tickets are done, upcoming before its first day, else in progress), and the tickets that wait for a person, most urgent first, each with the person holding it and why: its pull request waits for a human review, it is blocked (with its reason), or its built screen drifts from the validated one (in pixels). The agency's.",
  permission: "tickets.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: SprintsOut,
  async run({ input, ctx }) {
    const version = await followed(ctx, input.projectId, input.versionId);
    if (!version) {
      return { version, signedAt: null, tickets: { total: 0, done: 0 }, sprints: [], waiting: [] };
    }
    const where = { projectId: input.projectId, version: version.number };
    const [page, tickets, sprints] = await Promise.all([
      ctx
        .call<{ signature: { at: string } | null }>("versions.get", {
          projectId: input.projectId,
          version: version.number,
        })
        .catch(() => null),
      ctx.db.select(ticketsTickets, { where }),
      ctx.db.select(ticketsSprints, { where }),
    ]);
    const today = calendarDateIn(new Date(), ctx.timeZone);
    // The open pull requests waiting for a person's review come first (KO-907).
    const open = tickets.filter((ticket) => ticket.state !== "done").map((ticket) => ticket.id);
    const [pulls, screens] = await Promise.all([
      latestPullRequests(ctx, open),
      // The built screens drifting from the validated ones (KO-908).
      latestScreens(ctx, open),
    ]);
    const waiting = waitingTickets(
      tickets.map((ticket) => ({
        number: ticket.number,
        title: ticket.title,
        state: ticket.state,
        assigneeId: ticket.assigneeId ?? null,
        blockedReason: ticket.blockedReason ?? null,
        review: waitsForReview(pulls.get(ticket.id)),
        drift: driftOfScreens(screens.get(ticket.id)),
        defect: ticket.defect ?? null,
      })),
    );
    const assignee = await assigneesOf(
      ctx,
      waiting.map((ticket) => ticket.assigneeId),
    );
    return {
      version,
      signedAt: page?.signature?.at ?? null,
      tickets: {
        total: tickets.length,
        done: tickets.filter((ticket) => ticket.state === "done").length,
      },
      sprints: sprintCounts(sprints, tickets).map((sprint) => ({
        ...sprint,
        state: sprintState(sprint, today),
      })),
      waiting: waiting.map((ticket) => ({
        key: ticket.key,
        title: ticket.title,
        assignee: assignee(ticket.assigneeId),
        reason: ticket.reason,
      })),
    };
  },
});

/** At most 50 tickets found on the page: past that, the person types more. */
const FOUND_MAX = 50;

/** A ticket found, as a line of the page's results. */
const FoundTicket = z.object({
  key: z.string(),
  title: z.string(),
  sprint: z.number().int(),
  state: z.enum(TICKET_STATES),
  blocked: z.boolean(),
});

const SearchOut = searchOutput.extend({ tickets: z.array(FoundTicket), total: z.number().int() });
export type SearchRead = z.infer<typeof SearchOut>;

/**
 * `tickets.search` (KO-903): the module's search ⌘K (`items`) and the Sprints page's results (`tickets`, at most 50,
 * with `total`), by number or title, in the signed version the app follows.
 */
export const searchTicketsOperation = defineSearch({
  module: "tickets",
  permission: "tickets.read",
  summary:
    "Finds the tickets of the signed version the app follows (KO-903; `versionId` names a signed version, such as 0.1.0) by number (TK-110, TK-11, 110) or title, accents and case aside. `tickets` lists them by number, at most 50, each with its sprint, its state (to_do, in_progress, in_review, done) and whether it is blocked; `total` counts every match. Nothing before the client signed a version. The agency's.",
  input: searchInput.extend({ versionId: VersionNumber.optional() }),
  output: SearchOut,
  async run({ input, ctx }) {
    const version = input.projectId ? await followed(ctx, input.projectId, input.versionId) : null;
    const tickets =
      input.projectId && version
        ? await ctx.db.select(ticketsTickets, {
            where: { projectId: input.projectId, version: version.number },
          })
        : [];
    const found = searchTickets(tickets, input.query);
    return {
      items: found.slice(0, input.limit).map((ticket) => ({
        id: ticketKey(ticket.number),
        title: ticket.title,
        detail: {
          key: "tickets.search.where",
          params: { key: ticketKey(ticket.number), sprint: ticket.sprint },
        },
        app: "tickets",
        path: `/ticket/${ticketKey(ticket.number)}`,
      })),
      tickets: found.slice(0, FOUND_MAX).map((ticket) => ({
        key: ticketKey(ticket.number),
        title: ticket.title,
        sprint: ticket.sprint,
        state: ticket.state as (typeof TICKET_STATES)[number],
        blocked: Boolean(ticket.blockedReason),
      })),
      total: found.length,
    };
  },
});
