import { defineOperation, z } from "@koklo/kit";
import {
  ticketsBreakdowns,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "../db/tables.ts";
import { followedVersion, sprintCounts, type VersionFact } from "../domain/tickets.ts";

/** A version of the project (`0.2.0`, or `v0.2.0`). */
export const VersionNumber = z
  .string()
  .regex(/^v?\d+\.\d+\.\d+$/)
  .transform((value) => value.replace(/^v/, ""));

export const OverviewOut = z.object({
  /**
   * The signed version the app follows: the one the person's desktop follows when it is signed, else the signed
   * version being built (the lowest not delivered), else the last delivered. Null before the client signed any.
   */
  version: z
    .object({
      number: z.string(),
      state: z.enum(["validated", "construction", "acceptance", "delivered"]),
    })
    .nullable(),
  /** Its tickets were created (KO-902): the app opens on its sprints, else on the breakdown. */
  brokenDown: z.boolean(),
  /** The tickets of the breakdown Koklo proposed and nobody created yet (`Découpage proposé`); null when none waits. */
  proposed: z.number().int().nullable(),
  /** The version's tickets, and those done. */
  tickets: z.object({ total: z.number().int(), done: z.number().int() }),
  /** Its sprints in order, with their days (in the project's time zone) and their tickets done out of all. */
  sprints: z.array(
    z.object({
      number: z.number().int(),
      startsOn: z.string(),
      endsOn: z.string(),
      total: z.number().int(),
      done: z.number().int(),
    }),
  ),
  /** The team's agents working on a ticket of the version (`2 au travail`: their open sessions, KO-906). */
  agents: z.object({ working: z.number().int() }),
  /** Whether the person creates the tickets and moves them (`tickets.manage`): a Designer reads only. */
  canManage: z.boolean(),
});
export type OverviewRead = z.infer<typeof OverviewOut>;

const EMPTY = { brokenDown: false, proposed: null, tickets: { total: 0, done: 0 }, sprints: [] };

export const readOverview = defineOperation({
  id: "tickets.overview",
  summary:
    "What the Tickets app shows of a project (KO-901): the signed version it follows (`versionId` when that version is signed, else the one being built: the lowest signed version not delivered, else the last delivered; null before the client signed any version), whether that version was broken down into tickets, the number of tickets of the breakdown Koklo proposed and nobody created yet (null when none waits), the version's tickets and those done, its one-week sprints in order with their first and last days (calendar dates in the project's time zone) and their tickets done out of all, the team's agents working on one of its tickets, and whether the person may create and move tickets (tickets.manage). The agency's: the client follows the construction in her own app.",
  permission: "tickets.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: OverviewOut,
  async run({ input, ctx }) {
    const [{ versions }, canManage] = await Promise.all([
      ctx.call<{ versions: VersionFact[] }>("versions.list", { projectId: input.projectId }),
      ctx.can("tickets.manage"),
    ]);
    const followed = followedVersion(versions, input.versionId);
    if (!followed) return { version: null, ...EMPTY, agents: { working: 0 }, canManage };
    const version = { number: followed.number, state: followed.state as "validated" };
    const where = { projectId: input.projectId, version: followed.number };
    const [tickets, sprints, breakdowns, working] = await Promise.all([
      ctx.db.select(ticketsTickets, { where }),
      ctx.db.select(ticketsSprints, { where }),
      ctx.db.select(ticketsBreakdowns, {
        where: { ...where, appliedAt: null },
        orderBy: [{ column: "createdAt", direction: "desc" }],
        limit: 1,
      }),
      ctx.db.select(ticketsSessions, { where: { projectId: input.projectId, state: "working" } }),
    ]);
    const ids = new Set(tickets.map((ticket) => ticket.id));
    const waiting = breakdowns[0];
    return {
      version,
      brokenDown: tickets.length > 0,
      proposed: tickets.length === 0 && waiting ? waiting.proposal.length : null,
      tickets: {
        total: tickets.length,
        done: tickets.filter((ticket) => ticket.state === "done").length,
      },
      sprints: sprintCounts(sprints, tickets),
      agents: {
        working: new Set(
          working.filter((session) => ids.has(session.ticketId)).map((row) => row.agentTokenId),
        ).size,
      },
      canManage,
    };
  },
});
