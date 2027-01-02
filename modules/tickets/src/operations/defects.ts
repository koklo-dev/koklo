/**
 * The acceptance defects (sprint 10, KO-1007): a return of the acceptance classified as a defect becomes a ticket of its
 * version, in its last sprint, flagged blocking or minor; the Acceptance app reads them back to say where each fix
 * stands. Called by `acceptance.classify` (never an import of it), and on the three doors.
 */
import { Conflict, defineOperation, Invalid, type OperationContext, z } from "@koklo/kit";
import { ticketsSprints, ticketsTickets } from "../db/tables.ts";
import { DEFECT_KINDS, TICKET_STATES, ticketKey } from "../domain/tickets.ts";
import { message } from "../messages.ts";
import { changed, defectOf } from "./board.ts";
import { nextNumber } from "./breakdown.ts";
import { VersionNumber } from "./overview.ts";

/** A defect's title as the return gave it, as long as a ticket's title may be. */
const TITLE_MAX = 200;

const DefectOut = z.object({
  /** `TK-115`. */
  key: z.string(),
  sprint: z.number().int(),
  defect: z.enum(DEFECT_KINDS),
  state: z.enum(TICKET_STATES),
  /** Whether this call made the ticket (false when the return already had one, its kind then set again). */
  created: z.boolean(),
});

/** What makes or finds a defect's ticket: the operation's input, or a reserve the client signed (KO-1010). */
export interface DefectAsked {
  readonly projectId: string;
  readonly version: string;
  readonly returnId: string;
  readonly title: string;
  readonly defect: (typeof DEFECT_KINDS)[number];
  readonly features: readonly string[];
}

/** Makes the return's defect ticket in the version's last sprint, or sets the kind of the one it has. */
export async function makeDefect(ctx: OperationContext, input: DefectAsked) {
  const [existing] = await ctx.db.select(ticketsTickets, {
    where: { projectId: input.projectId, returnId: input.returnId },
    limit: 1,
  });
  if (existing) {
    const state = existing.state as (typeof TICKET_STATES)[number];
    if (defectOf(existing.defect) !== input.defect) {
      if (state !== "to_do") {
        throw new Conflict({
          key: "tickets.error.defectStarted",
          params: { key: ticketKey(existing.number) },
          message: `${ticketKey(existing.number)} was started: its kind no longer changes.`,
        });
      }
      await ctx.db.update(ticketsTickets, { id: existing.id }, { defect: input.defect });
      await changed(ctx, existing.version, 1);
    }
    return {
      key: ticketKey(existing.number),
      sprint: existing.sprint,
      defect: input.defect,
      state,
      created: false,
    };
  }
  const where = { projectId: input.projectId, version: input.version };
  const [last] = await ctx.db.select(ticketsSprints, {
    where,
    orderBy: [{ column: "number", direction: "desc" }],
    limit: 1,
  });
  if (!last) {
    throw new Invalid({
      key: "tickets.error.noSprints",
      params: { version: input.version },
      message: `v${input.version} has no sprint to hold the defect.`,
    });
  }
  const waiting = await ctx.db.select(ticketsTickets, {
    where: { ...where, sprint: last.number, state: "to_do" },
  });
  const number = await nextNumber(ctx, input.projectId);
  await ctx.db.insert(ticketsTickets, {
    projectId: input.projectId,
    number,
    title: input.title,
    version: input.version,
    sprint: last.number,
    featureIds: [...input.features],
    state: "to_do",
    position: waiting.length,
    createdBy: ctx.actor.kind === "system" ? null : ctx.actor.userId,
    defect: input.defect,
    returnId: input.returnId,
  });
  await changed(ctx, input.version, 1);
  return {
    key: ticketKey(number),
    sprint: last.number,
    defect: input.defect,
    state: "to_do" as const,
    created: true,
  };
}

export const createDefect = defineOperation({
  id: "tickets.createDefect",
  summary:
    "Makes the ticket of an acceptance defect (KO-1007; acceptance.classify calls it): in the last sprint of the signed version named (`version`, such as 0.1.0), numbered after the project's highest ticket (TK-115), titled after the return, flagged `blocking` (a criterion of the signed version fails: the acceptance report waits for it) or `minor`, carrying the return's features, to do. One ticket per return (`returnId`): asked again, it sets the kind of the same ticket, refused once that ticket was started (tickets.error.defectStarted). Refused when the version has no sprint (tickets.error.noSprints). The agency's, not the Designer's (tickets.manage).",
  permission: "tickets.manage",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    version: VersionNumber,
    returnId: z.uuid(),
    title: z.string().trim().min(1).max(TITLE_MAX),
    defect: z.enum(DEFECT_KINDS),
    features: z.array(z.string().max(20)).max(50).default([]),
  }),
  output: DefectOut,
  async run({ input, ctx }) {
    return makeDefect(ctx, input);
  },
  log: ({ output }) =>
    message("tickets.log.defect", {
      key: output.key,
      defect: output.defect,
      sprint: output.sprint,
    }),
});

export const readDefects = defineOperation({
  id: "tickets.defects",
  summary:
    "The acceptance defects' tickets of a signed version (KO-1007; `version`, such as 0.1.0): for each, its key (TK-115), the acceptance return it fixes, its kind (blocking or minor), its state (to_do, in_progress, in_review, done), when it was done, and who holds it (her name null for a former member). The agency's.",
  permission: "tickets.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), version: VersionNumber }),
  output: z.object({
    defects: z.array(
      z.object({
        key: z.string(),
        returnId: z.string(),
        defect: z.enum(DEFECT_KINDS),
        state: z.enum(TICKET_STATES),
        doneAt: z.string().nullable(),
        assignee: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
      }),
    ),
  }),
  async run({ input, ctx }) {
    const rows = await ctx.db.select(ticketsTickets, {
      where: { projectId: input.projectId, version: input.version },
      orderBy: [{ column: "number", direction: "asc" }],
    });
    const defects = rows.filter((row) => row.returnId && defectOf(row.defect));
    const held = [...new Set(defects.flatMap((row) => (row.assigneeId ? [row.assigneeId] : [])))];
    const names = held.length > 0 ? await ctx.people.names(held) : new Map<string, string>();
    return {
      defects: defects.map((row) => ({
        key: ticketKey(row.number),
        returnId: row.returnId as string,
        defect: defectOf(row.defect) ?? "minor",
        state: row.state as (typeof TICKET_STATES)[number],
        doneAt: row.doneAt?.toISOString() ?? null,
        assignee: row.assigneeId
          ? { id: row.assigneeId, name: names.get(row.assigneeId) ?? null }
          : null,
      })),
    };
  },
});
