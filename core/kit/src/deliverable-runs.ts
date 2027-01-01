import type { OperationContext } from "./context.ts";
import { tablePrivacy } from "./privacy.ts";
import { defineTable, integer, json, person, text, timestamp, uuid } from "./table.ts";

/**
 * The runs of Koklo's proposal of a deliverable (KO-1305): one table per module (`data_runs`, `technical_runs`,
 * `architecture_runs`), made here so the three stay identical. A run is who asked, at which depth, where it stands
 * (`writing`, `done`, `failed`), what it counted and what Koklo left out. The items themselves are in the spec.
 */

export const DELIVERABLE_RUN_STATES = ["writing", "done", "failed"] as const;
export type DeliverableRunState = (typeof DELIVERABLE_RUN_STATES)[number];

export const DELIVERABLE_PROPOSAL_DEPTHS = ["essential", "complete"] as const;
export type DeliverableProposalDepth = (typeof DELIVERABLE_PROPOSAL_DEPTHS)[number];

/**
 * A run still `writing` after this long is taken as stopped (its process ended, or its write rolled back): it no longer
 * holds the deliverable, so freezing and a new proposal go ahead. Koklo's call takes two minutes at most.
 */
export const DELIVERABLE_RUN_STALE_MINUTES = 10;

/** What Koklo left aside, and why (in the person's language, or `over-limit` for the proportion rule). */
export interface DeliverableLeftOut {
  readonly title: string;
  readonly reason: string;
}

/** The table of a module's proposal runs: `<module>_runs`. */
export function defineDeliverableRuns<const Module extends string>(module: Module) {
  return defineTable(
    `${module}_runs`,
    {
      projectId: uuid(),
      /** Who asked (the button, or the agent's person); erased with her. */
      requestedBy: person().optional(),
      /** `essential` or `complete`. */
      depth: text(),
      /** The person's line of guidance, as typed; empty for none. */
      instruction: text().default(""),
      state: text(),
      /** The items Koklo proposed once it answered; null while it writes. */
      total: integer().optional(),
      /** The items written to review. */
      written: integer().default(0),
      leftOut: json<DeliverableLeftOut[]>(),
      /** Why it failed: a message key (`kit.error.agentUnavailable`). */
      error: text().optional(),
      endedAt: timestamp().optional(),
    },
    {
      indexes: [{ columns: ["organizationId", "projectId"] }],
      checks: [
        { column: "state", oneOf: DELIVERABLE_RUN_STATES },
        { column: "depth", oneOf: DELIVERABLE_PROPOSAL_DEPTHS },
      ],
    },
  );
}

export type DeliverableRunsTable = ReturnType<typeof defineDeliverableRuns<string>>;

/** A run as the operations read it. */
export interface DeliverableRun {
  readonly id: string;
  readonly depth: DeliverableProposalDepth;
  readonly state: DeliverableRunState;
  readonly total: number | null;
  readonly written: number;
  readonly leftOut: readonly DeliverableLeftOut[];
  readonly error: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
}

const isStale = (createdAt: Date, now: Date) =>
  now.getTime() - createdAt.getTime() > DELIVERABLE_RUN_STALE_MINUTES * 60_000;

/**
 * The project's latest run, a stale `writing` one read as `failed` (`kit.deliverable.proposal.error.stalled`); null when
 * Koklo never proposed it.
 */
export async function latestDeliverableRun(
  ctx: OperationContext,
  runs: DeliverableRunsTable,
  projectId: string,
  now = new Date(),
): Promise<DeliverableRun | null> {
  const [row] = await ctx.db.select(runs, {
    where: { projectId },
    orderBy: [{ column: "createdAt", direction: "desc" }],
    limit: 1,
  });
  if (!row) return null;
  const stale = row.state === "writing" && isStale(row.createdAt, now);
  return {
    id: row.id,
    depth: row.depth === "complete" ? "complete" : "essential",
    state: stale ? "failed" : (row.state as DeliverableRunState),
    total: row.total ?? null,
    written: row.written ?? 0,
    leftOut: Array.isArray(row.leftOut) ? row.leftOut : [],
    error: stale ? "kit.deliverable.proposal.error.stalled" : (row.error ?? null),
    startedAt: row.createdAt.toISOString(),
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
  };
}

/** Koklo writes the deliverable now: its latest run is `writing` and not stale. */
export async function deliverableRunWriting(
  ctx: OperationContext,
  runs: DeliverableRunsTable,
  projectId: string | null,
): Promise<boolean> {
  if (!projectId) return false;
  return (await latestDeliverableRun(ctx, runs, projectId))?.state === "writing";
}

/**
 * The privacy of a runs table (KO-027): the runs a person asked for are exported with her; erased, a run stays with the
 * project without her name.
 */
export function deliverableRunsPrivacy(runs: DeliverableRunsTable) {
  return tablePrivacy([runs]);
}
