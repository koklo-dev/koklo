import { type Executor, projectSync, type SyncStatus } from "@koklo/db";
import { sql } from "drizzle-orm";

/** Single Postgres channel: the API listens to it with a single connection and dispatches per project. */
export const EVENTS_CHANNEL = "koklo_events";

export type EntityChangedEvent = {
  readonly type: "entity.changed";
  readonly projectId: string;
  readonly changeId: number;
  readonly kind: string;
  readonly key: string;
  readonly version: number;
  readonly deleted: boolean;
  readonly origin: "koklo" | "git";
  /** The change writes the element's evolution for this version (KO-604): `version` is then the evolution's. */
  readonly targetVersionId?: string;
};

export type SyncStatusEvent = {
  readonly type: "sync.status";
  readonly projectId: string;
  readonly status: SyncStatus;
  readonly pending: number;
  readonly conflicts: number;
  readonly committedSha: string | null;
  readonly lastError: string | null;
  readonly retryAt: string | null;
};

export type ConflictCreatedEvent = {
  readonly type: "conflict.created";
  readonly projectId: string;
  readonly conflictId: string;
  readonly kind: string;
  readonly key: string;
};

/** A deliverable was frozen, reopened, set aside or brought back (KO-407): what shows it reads again. */
export type FramingChangedEvent = {
  readonly type: "framing.changed";
  readonly projectId: string;
};

export type KokloEvent =
  | EntityChangedEvent
  | SyncStatusEvent
  | ConflictCreatedEvent
  | FramingChangedEvent;

/** Published when the current transaction commits (NOTIFY is transactional). */
export async function publish(db: Executor, event: KokloEvent): Promise<void> {
  await db.execute(sql`select pg_notify(${EVENTS_CHANNEL}, ${JSON.stringify(event)})`);
}

/** A change waits for the next commit: an idle project becomes pending (a running sync keeps its own state). */
export async function markPending(db: Executor, projectId: string, now: Date): Promise<void> {
  await db
    .insert(projectSync)
    .values({ projectId, status: "pending" })
    .onConflictDoUpdate({
      target: projectSync.projectId,
      set: {
        status: sql`case when ${projectSync.status} = 'idle' then 'pending' else ${projectSync.status} end`,
        updatedAt: now,
      },
    });
}

/** Synchronization state readable by the screen, computed in one query. */
export async function readSyncStatus(db: Executor, projectId: string): Promise<SyncStatusEvent> {
  const result = await db.execute<{
    status: SyncStatus | null;
    committed_sha: string | null;
    last_error: string | null;
    retry_at: Date | string | null;
    pending: string;
    conflicts: string;
  }>(sql`
    select s.status, s.committed_sha, s.last_error, s.retry_at,
      (select count(*) from spec_changes c where c.project_id = ${projectId} and c.sync = 'pending') as pending,
      (select count(*) from sync_conflicts k where k.project_id = ${projectId} and k.resolved_at is null) as conflicts
    from (select ${projectId}::uuid as id) p
    left join project_sync s on s.project_id = p.id`);
  const row = result.rows[0];
  const retryAt = row?.retry_at ?? null;
  return {
    type: "sync.status",
    projectId,
    status: row?.status ?? "idle",
    pending: Number(row?.pending ?? 0),
    conflicts: Number(row?.conflicts ?? 0),
    committedSha: row?.committed_sha ?? null,
    lastError: row?.last_error ?? null,
    retryAt: retryAt === null ? null : new Date(retryAt).toISOString(),
  };
}
