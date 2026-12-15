import type { GitProvider, PullRequestRef, RepoRef } from "@koklo/domain";
import type { GitHubOctokit } from "../client.ts";

/** Parameter of a port operation. */
export type Request<K extends keyof GitProvider> = Parameters<GitProvider[K]>[0];

export const repoId = (repo: RepoRef): string => `${repo.owner.login}/${repo.name}`;
export const pullId = (pull: PullRequestRef): string => `${repoId(pull.repo)}#${pull.number}`;

/** `owner`/`repo` parameters of a REST call. */
export const target = (repo: RepoRef) => ({ owner: repo.owner.login, repo: repo.name });

const FULL_SHA = /^[0-9a-f]{40}$/i;

/**
 * Resolves a branch, a tag or a SHA into a commit SHA. `{+ref}` lets the `/` of
 * branch names through (`feat/x`).
 */
export async function resolveCommitSha(
  octokit: GitHubOctokit,
  repo: RepoRef,
  ref: string,
): Promise<string> {
  if (FULL_SHA.test(ref)) return ref;
  const response = await octokit.request("GET /repos/{owner}/{repo}/commits/{+ref}", {
    ...target(repo),
    ref,
  });
  return (response.data as { sha: string }).sha;
}
