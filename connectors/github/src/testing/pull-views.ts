import {
  type CheckInput,
  type CheckRun,
  type CommitAuthor,
  type FileChange,
  GitConflictError,
  GitNotFoundError,
  type PullRequest,
  type PullRequestState,
} from "@koklo/domain";
import { staleHead } from "../commit-rules.ts";
import {
  BOT,
  type FileEntry,
  type RepositoryState,
  type StoredCommit,
  type StoredPull,
  withFiles,
} from "./repository-state.ts";

/** Dry-run merge of an open PR; `undefined` if it is no longer open. */
export const tryMerge = (state: RepositoryState, pull: StoredPull) =>
  pull.status === "open" ? state.mergeTrees(state.sha(pull.base), state.sha(pull.head)) : undefined;

/** State of a PR as GitHub reports it: head, mergeability, checks of the head. */
export function pullState(state: RepositoryState, pull: StoredPull): PullRequestState {
  const merge = tryMerge(state, pull);
  const headSha = state.sha(pull.head);
  return {
    ref: { repo: state.repo.ref, number: pull.number },
    status: pull.status,
    headSha,
    baseBranch: pull.base,
    headBranch: pull.head,
    mergeable: merge === undefined ? null : !("conflicts" in merge),
    ...(pull.mergedSha === undefined ? {} : { mergedSha: pull.mergedSha }),
    checks: state.checks.filter((check) => check.sha === headSha),
  };
}

export const describePull = (state: RepositoryState, pull: StoredPull): PullRequest => ({
  ...pullState(state, pull),
  title: pull.title,
  body: pull.body,
  htmlUrl: `${state.repo.htmlUrl}/pull/${pull.number}`,
});

/** Merge commit (squash or merge commit), advances the base and marks the PR merged. */
export function completeMerge(
  state: RepositoryState,
  pull: StoredPull,
  merge: { files: ReadonlyMap<string, FileEntry>; method: string; headSha: string },
  id: string,
): StoredCommit {
  const baseSha = state.sha(pull.base);
  const squashed = merge.method !== "merge";
  const commit = state.addCommit(
    {
      message: squashed
        ? `${pull.title} (#${pull.number})`
        : `Merge pull request #${pull.number} from ${pull.head}`,
      author: BOT,
      parents: squashed ? [baseSha] : [baseSha, merge.headSha],
      files: merge.files,
    },
    id,
  );
  state.branches.set(pull.base, commit.sha);
  pull.status = "merged";
  pull.mergedSha = commit.sha;
  return commit;
}

/** Check run as the port returns it: only the given fields are present. */
export const toStoredCheck = (sha: string, check: CheckInput): CheckRun => ({
  name: check.name,
  sha,
  status: check.status,
  ...(check.conclusion === undefined ? {} : { conclusion: check.conclusion }),
  ...(check.detailsUrl === undefined ? {} : { detailsUrl: check.detailsUrl }),
  ...(check.summary === undefined ? {} : { summary: check.summary }),
});

/**
 * Requested merge: stale or unmergeable head -> reason of the refusal; otherwise the merge commit.
 * The fake translates the reason into `GitConflictError`.
 */
export function mergeOutcome(
  state: RepositoryState,
  pull: StoredPull,
  request: { method: string; expectedHeadSha: string },
  id: string,
): { reason: "stale-sha" | "not-mergeable" } | { sha: string } {
  const headSha = state.sha(pull.head);
  if (headSha !== request.expectedHeadSha) return { reason: "stale-sha" };
  const merge = tryMerge(state, pull);
  if (merge === undefined || "conflicts" in merge) return { reason: "not-mergeable" };
  const { files } = merge;
  return { sha: completeMerge(state, pull, { files, method: request.method, headSha }, id).sha };
}

/** Opens a PR on the state; refuses a duplicate (same base and same head already open). */
export function openPull(
  state: RepositoryState,
  input: Pick<StoredPull, "base" | "head" | "title" | "body">,
): StoredPull {
  const { base, head } = input;
  const open = state.pulls.find((p) => p.status === "open" && p.base === base && p.head === head);
  if (open !== undefined) {
    throw new GitConflictError({
      operation: "createPullRequest",
      reason: "exists",
      identifier: `${state.repo.ref.owner.login}/${state.repo.ref.name}: ${head} -> ${base}`,
    });
  }
  const pull: StoredPull = { number: state.pulls.length + 1, ...input, status: "open" };
  state.pulls.push(pull);
  return pull;
}

/** Records a check, replacing the one with the same name on the same commit. */
export function recordCheck(state: RepositoryState, sha: string, check: CheckInput): CheckRun {
  const run = toStoredCheck(sha, check);
  const previous = state.checks.findIndex((c) => c.name === run.name && c.sha === sha);
  if (previous >= 0) state.checks[previous] = run;
  else state.checks.push(run);
  return run;
}

/** Writes a commit at the head of `branch`; refuses an unknown branch or a head that has moved. */
export function writeOnBranch(
  state: RepositoryState,
  input: {
    branch: string;
    files: readonly FileChange[];
    author: CommitAuthor;
    message: string;
    expectedHeadSha?: string | undefined;
  },
  id: string,
): StoredCommit {
  const { branch, files, author, message, expectedHeadSha } = input;
  const label = `${state.repo.ref.owner.login}/${state.repo.ref.name}@${branch}`;
  const head = state.branches.get(branch);
  if (head === undefined) {
    throw new GitNotFoundError({ operation: "writeCommit", resource: "branch", identifier: label });
  }
  if (expectedHeadSha !== undefined && expectedHeadSha !== head) throw staleHead(label);
  const commit = state.addCommit(
    { message, author, parents: [head], files: withFiles(state.commit(head).files, files) },
    id,
  );
  state.branches.set(branch, commit.sha);
  return commit;
}
