import type { OperationContext, RowOf } from "@koklo/kit";
import { designChangeRequests } from "../db/tables.ts";
import type { Steps } from "../domain/spec.ts";

export type ChangeRequest = RowOf<typeof designChangeRequests>;

/**
 * The change requests across the spaces of the organization: the client writes hers in her own space, the team reads
 * them from the project's, so every query names the organization and the project of the call (checked before `run`).
 */
export const requestsDb = (ctx: OperationContext) => ctx.db.unscoped();

/** The organization and project of the call, which every request query names. */
export function projectOf(ctx: OperationContext): { organizationId: string; projectId: string } {
  if (!ctx.projectId) throw new Error("A change request is about a project.");
  return { organizationId: ctx.organizationId, projectId: ctx.projectId };
}

/** The project's change requests on its design system, oldest first. */
export async function requestsOfProject(ctx: OperationContext): Promise<ChangeRequest[]> {
  const rows = await requestsDb(ctx).select(designChangeRequests, { where: projectOf(ctx) });
  return [...rows].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  );
}

/** A request waits for the team while the system was not sent to her again since: it answers the latest sending. */
export const isOpen = (row: ChangeRequest, steps: Steps | undefined): boolean =>
  steps?.state === "accepted" && steps.sent !== undefined && row.sentAt === steps.sent.at;

/** The request that waits for the team, the latest one; undefined when none does. */
export const openRequestOf = (rows: readonly ChangeRequest[], steps: Steps | undefined) =>
  rows.filter((row) => isOpen(row, steps)).at(-1);

/** Each request as the team and the client read it: names only, never an id or an address. */
export async function changesOut(
  ctx: OperationContext,
  rows: readonly ChangeRequest[],
  steps: Steps | undefined,
) {
  const people = [...new Set(rows.flatMap((row) => (row.userId ? [row.userId] : [])))];
  const names = people.length > 0 ? await ctx.people.names(people) : new Map<string, string>();
  const caller = ctx.actor.kind === "system" ? null : ctx.actor.userId;
  return rows.map((row) => ({
    id: row.id,
    text: row.text,
    at: row.createdAt.toISOString(),
    author: (row.userId && names.get(row.userId)) || null,
    mine: row.userId !== null && row.userId !== undefined && row.userId === caller,
    revision: row.revision,
    open: isOpen(row, steps),
  }));
}
