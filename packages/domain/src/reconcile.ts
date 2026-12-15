/**
 * Constants of the worker's periodic reconciliation (catching up lost events).
 * Pure, without I/O. The cron and the time zone of the schedule stay in the worker.
 */

/** pg-boss queue of the scheduled job; it has no payload. */
export const RECONCILE_QUEUE = "reconcile";

/**
 * Minimum age, in minutes, of an unsettled row before it is judged orphaned: longer than
 * the expiry of a pg-boss job (5 min), so as to never duplicate a job that is still legitimate.
 */
export const RECONCILE_GRACE_MINUTES_DEFAULT = 15;
export const RECONCILE_GRACE_MINUTES_MIN = 5;
export const RECONCILE_GRACE_MINUTES_MAX = 1440;

/** Cap of rows re-enqueued per pass and per run; the rest waits for the next tick. */
export const RECONCILE_MAX_REQUEUES_DEFAULT = 200;

/** Cap of PRs read at the provider per run (pass P3); the rest waits for the next tick. */
export const RECONCILE_MAX_PULL_REQUESTS_DEFAULT = 200;

/** Key of the Postgres advisory lock that prevents two simultaneous reconciliations. */
export const RECONCILE_LOCK_KEY = 460_046;

/**
 * Provider call budget of pass P4 (index of heads) per run: sequential execution,
 * at most this number of calls (authenticate included); the rest waits for the next tick.
 */
export const RECONCILE_MAX_PROVIDER_CALLS_DEFAULT = 300;
export const RECONCILE_MAX_PROVIDER_CALLS_MIN = 10;
export const RECONCILE_MAX_PROVIDER_CALLS_MAX = 5000;
