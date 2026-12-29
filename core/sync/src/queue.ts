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
 * `version-tag` job waits for the sync to commit the signature (its `content.yaml`, written when she signed), sets
 * `spec-vX.Y.Z` on that commit and publishes the release. `versions.approve` (KO-605) queues it once its transaction
 * committed, and the sync worker again after a commit while a tag is still to set; one waiting job per version.
 */
export const VERSION_TAG_QUEUE = "version-tag";
export type VersionTagJob = { readonly projectId: string; readonly versionId: string };

/**
 * Twelve tries over about six hours (30 s, 1 min, 2 min, … up to 1 h each) cover a sync that waits for GitHub and a
 * GitHub that is down for a while; after the last one the tag is `failed`, until the next commit queues it again.
 * `stately` with the version as key: at most one waiting and one running job per version, however often it is asked.
 */
export const VERSION_TAG_QUEUE_OPTIONS = {
  policy: "stately",
  retryLimit: 12,
  retryDelay: 30,
  retryBackoff: true,
  retryDelayMax: 3600,
} as const;
