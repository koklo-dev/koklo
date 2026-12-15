import { GitConflictError } from "@koklo/domain";

/** Cap of `listCommits`: a single page, never a next page (adapter AND fake). */
export const MAX_COMMITS = 50;

/** Requested `limit` -> number of commits served: default and cap `MAX_COMMITS`, never less than 1. */
export const commitLimit = (requested: number | undefined): number =>
  Math.max(1, Math.min(Math.trunc(requested ?? MAX_COMMITS), MAX_COMMITS));

/** Sort of `listFiles`: UTF-16 code unit order on `path`, identical on both sides. */
export const byPath = (a: { readonly path: string }, b: { readonly path: string }): number =>
  a.path < b.path ? -1 : a.path > b.path ? 1 : 0;

/** Refusal of a write whose branch head is no longer the expected one (nothing was written). */
export const staleHead = (identifier: string): GitConflictError =>
  new GitConflictError({ operation: "writeCommit", reason: "stale-sha", identifier });
