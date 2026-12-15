/**
 * pg-boss queue of synchronization. `stately` policy with the project key: at most one waiting job and one
 * running job per project. The writes of a burst land on the same waiting job, which leaves
 * `SYNC_DEBOUNCE_SECONDS` after the first one: that is how commits are grouped.
 */
export const SYNC_QUEUE = "project-sync";
export const SYNC_DEBOUNCE_SECONDS = 3;
export type SyncJob = { readonly projectId: string };
