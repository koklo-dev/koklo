import type { OperationContext, RowOf } from "@koklo/kit";
import { ticketsPullRequests } from "../db/tables.ts";

type PullRow = RowOf<typeof ticketsPullRequests>;

/** Each ticket's open pull request, else its latest, by ticket id (the board's card, the waiting reasons, the tab). */
export async function latestPullRequests(ctx: OperationContext, ticketIds: readonly string[]) {
  const latest = new Map<string, PullRow>();
  if (ticketIds.length === 0) return latest;
  const rows = await ctx.db.select(ticketsPullRequests, {
    where: { ticketId: [...ticketIds] },
    orderBy: [{ column: "openedAt", direction: "desc" }],
  });
  for (const row of rows) {
    const before = latest.get(row.ticketId);
    if (!before || (before.state !== "open" && row.state === "open")) latest.set(row.ticketId, row);
  }
  return latest;
}

/** Whether an open pull request waits for a person's review (the Sprints page's `Pull request à relire`). */
export const waitsForReview = (row: PullRow | undefined): boolean =>
  row?.state === "open" && row.checks.review.state === "pending";
