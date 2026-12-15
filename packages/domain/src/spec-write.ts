import type { CommitAuthor } from "./git-repo.ts";

/**
 * Rules shared by the API (which enqueues a spec write batch) and the worker (which
 * commits it): queue, bot author, error codes of a batch and validation of the names that end up
 * in a request to the git provider. Pure, without I/O.
 */

/** The worker's pg-boss queue; the API drops `{ batchId }` alone in it. */
export const SPEC_WRITE_QUEUE = "spec-write";

/**
 * pg-boss queue applying a batch to the working head in the database (TK-143): `{ batchId }` alone, same serialization key
 * as `spec-write`. `spec-write` is still served to replay the batches already queued before the migration.
 */
export const SPEC_APPLY_QUEUE = "spec-apply";

/**
 * pg-boss queue of the grouped commit (TK-143): `{ batchId }` of an applied batch, enqueued by `spec-apply` with a batching
 * delay; the job commits ALL the applied batches of the branch in a single commit.
 */
export const SPEC_COMMIT_QUEUE = "spec-commit";

/** Batching delay before the commit of a burst of applied batches (seconds). */
export const SPEC_COMMIT_DELAY_SECONDS = 2;

/** Serialization key: a single batch at a time per branch of a repository (`key_strict_fifo`). */
export const specWriteSingletonKey = (repoId: string, branch: string): string =>
  `${repoId}:${branch}`;

/** Author of every batch commit; the session's user appears in the `Co-authored-by` trailer. */
export const KOKLO_BOT_AUTHOR: CommitAuthor = Object.freeze({
  name: "Koklo",
  email: "koklo-bot@users.noreply.invalid",
});

/** Working branch of a project as long as `baseline-0` is not set. */
export const SCOPING_BRANCH = "cadrage";

/** `error_code` of a batch that ended in failure or conflict: closed list, never a raw message. */
export const SPEC_BATCH_ERROR_CODES = Object.freeze([
  "SPEC_INVALID",
  "FORBIDDEN",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_AUTH_EXPIRED",
  "PROVIDER_RATE_LIMITED",
  "INTERNAL",
  "stale_base",
  "write_conflict",
] as const);
export type SpecBatchErrorCode = (typeof SPEC_BATCH_ERROR_CODES)[number];

const FEATURE_ID = /^F-\d{3,}$/;
const FORBIDDEN_REF_CHARS = /[\s~^:?*[\\]/;
const MAX_BRANCH_LENGTH = 200;

const hasControlCharacter = (text: string): boolean =>
  [...text].some((char) => {
    const code = char.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });

export const isFeatureId = (value: unknown): value is string =>
  typeof value === "string" && FEATURE_ID.test(value);

const MAX_SLUG_LENGTH = 40;

/**
 * Slug of a text for a file name or an identifier (`R-007-<slug>.md`, `RL-<slug>`, `P-<slug>`): lowercase, without
 * accents, `[a-z0-9-]`, 40 characters at most; `fallback` when nothing is left. Shared by the API (identifiers set when
 * enqueuing) and the worker (file names): a single definition.
 */
export function slugOf(text: unknown, fallback: string): string {
  const slug = (typeof text === "string" ? text : "")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/, "");
  return slug === "" ? fallback : slug;
}

/** Acceptable branch name (cautious subset of `git check-ref-format`). */
export function isValidBranchName(name: unknown): name is string {
  if (typeof name !== "string" || name === "" || name === "@") return false;
  if (name.length > MAX_BRANCH_LENGTH || FORBIDDEN_REF_CHARS.test(name)) return false;
  if (hasControlCharacter(name)) return false;
  if (name.includes("..") || name.includes("@{") || name.endsWith(".")) return false;
  return name
    .split("/")
    .every((segment) => segment !== "" && !segment.startsWith(".") && !segment.endsWith(".lock"));
}

/** Relative folder of the spec in a monorepo: neither absolute, nor `.`/`..`/`.git`, nor an empty segment. */
export function isSafeSpecPath(path: unknown): path is string {
  if (typeof path !== "string" || path === "" || path.includes("\\")) return false;
  if (hasControlCharacter(path)) return false;
  return path
    .split("/")
    .every(
      (segment) =>
        segment !== "" && segment !== "." && segment !== ".." && segment.toLowerCase() !== ".git",
    );
}
