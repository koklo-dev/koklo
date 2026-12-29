/**
 * pg-boss queue of synchronization. `stately` policy with the project key: at most one waiting job and one
 * running job per project. The writes of a burst land on the same waiting job, which leaves
 * `SYNC_DEBOUNCE_SECONDS` after the first one: that is how commits are grouped.
 */
export const SYNC_QUEUE = "project-sync";
export const SYNC_DEBOUNCE_SECONDS = 3;
export type SyncJob = { readonly projectId: string };

/**
 * pg-boss queue of the tag set on the spec repository when the client signs a version (ADR 0002, KO-606): the
 * `version-tag` job waits for the sync to commit everything up to the signature, writes `content.yaml` and sets
 * `spec-vX.Y.Z`. `versions.approve` (KO-605) queues it once its transaction committed; one job per version.
 */
export const VERSION_TAG_QUEUE = "version-tag";
export type VersionTagJob = { readonly projectId: string; readonly versionId: string };
