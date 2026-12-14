import { type Database, purgeExpired } from "@koklo/db";
import { inJobSpan } from "./job-tracing.ts";
import { logger } from "./logger.ts";

/** The daily retention purge (KO-027): expired sessions, email codes, invitations and export archives. */
export const RETENTION_QUEUE = "core.retention";

/** Every day at 03:00 UTC, a quiet hour for most organizations. */
export const RETENTION_SCHEDULE = "0 3 * * *";

/** The pg-boss calls the worker needs to plan and run the purge. */
export interface RetentionBoss {
  createQueue(name: string): Promise<unknown>;
  schedule(name: string, cron: string): Promise<void>;
  work(
    name: string,
    handler: (jobs: { id: string; retryCount: number }[]) => Promise<void>,
  ): Promise<string>;
}

/** Runs one purge, in its own span, and logs how many rows went (counts only, never a row). */
export async function runRetention(
  db: Database,
  job: { readonly id: string; readonly retryCount: number },
  now: Date = new Date(),
) {
  const report = await inJobSpan({ queue: RETENTION_QUEUE, ...job }, () => purgeExpired(db, now));
  logger.info({ ...report }, "retention purge");
  return report;
}

/** Plans the purge once a day; pg-boss keeps one schedule per queue, however many workers start. */
export async function startRetention(boss: RetentionBoss, db: Database): Promise<void> {
  await boss.createQueue(RETENTION_QUEUE).catch(() => undefined);
  await boss.schedule(RETENTION_QUEUE, RETENTION_SCHEDULE);
  await boss.work(RETENTION_QUEUE, async ([job]) => {
    if (job) await runRetention(db, job);
  });
}
