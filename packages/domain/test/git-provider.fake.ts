import type {
  Branch,
  CheckRun,
  Commit,
  Deployment,
  FileContent,
  FileListing,
  GitAuth,
  GitOwner,
  GitProvider,
  GitUserCredentials,
  GitUserInstallation,
  MergeResult,
  PullRequest,
  PullRequestComment,
  PullRequestState,
  Release,
  Repo,
  Tag,
  UserOwnerRole,
} from "../src/index.ts";
import { GitConflictError, UserTokenRequiredError } from "../src/index.ts";

/** Fixed instant: the domain never reads the clock. */
export const FAKE_EXPIRES_AT = "2026-10-30T12:00:00.000Z";

/** Current head of every PR of the fake. */
export const FAKE_HEAD_SHA = "sha-head";

const repoOf = (owner: GitOwner, name: string): Repo => ({
  id: `fake-repo-${owner.login}-${name}`,
  ref: { owner, name },
  visibility: "private",
  defaultBranch: "main",
  htmlUrl: `https://git.test/${owner.login}/${name}`,
});

/**
 * Minimal fake: its compilation proves the shape of the port (16 methods, request and
 * return types). Only `createRepo` applies the rule of ADR 0009.
 */
export class FakeGitProvider implements GitProvider {
  private readonly mergeable: boolean;

  constructor(options: { readonly mergeable?: boolean } = {}) {
    this.mergeable = options.mergeable ?? true;
  }

  async authenticate(request: Parameters<GitProvider["authenticate"]>[0]): Promise<GitAuth> {
    if (request.user === undefined) {
      return { kind: "installation", token: "iat-fake", expiresAt: FAKE_EXPIRES_AT };
    }
    return { kind: "user", token: request.user.token, expiresAt: request.user.expiresAt };
  }

  async exchangeUserCode(): Promise<GitUserCredentials> {
    return { token: "uat-fake", expiresAt: FAKE_EXPIRES_AT };
  }

  async listUserInstallations(): Promise<readonly GitUserInstallation[]> {
    return [];
  }

  async getUserOwnerRole(): Promise<UserOwnerRole> {
    return "none";
  }

  async appSlug(): Promise<string> {
    return "koklo-fake";
  }

  async createRepo(request: Parameters<GitProvider["createRepo"]>[0]): Promise<Repo> {
    if (request.owner.kind === "user" && request.auth.kind === "installation") {
      throw new UserTokenRequiredError({ operation: "createRepo", owner: request.owner });
    }
    return repoOf(request.owner, request.name);
  }

  async getRepo(request: Parameters<GitProvider["getRepo"]>[0]): Promise<Repo> {
    return repoOf(request.repo.owner, request.repo.name);
  }

  async readFile(request: Parameters<GitProvider["readFile"]>[0]): Promise<FileContent> {
    return { path: request.path, ref: request.ref, content: "", sha: "sha-file" };
  }

  async writeCommit(request: Parameters<GitProvider["writeCommit"]>[0]): Promise<Commit> {
    return { sha: "sha-commit", message: request.message, author: request.author, parents: [] };
  }

  async listFiles(request: Parameters<GitProvider["listFiles"]>[0]): Promise<FileListing> {
    return { ref: FAKE_HEAD_SHA, files: [{ path: "README.md", sha: `sha-${request.ref}` }] };
  }

  async listCommits(
    _request: Parameters<GitProvider["listCommits"]>[0],
  ): Promise<readonly Commit[]> {
    return [];
  }

  async createBranch(request: Parameters<GitProvider["createBranch"]>[0]): Promise<Branch> {
    return { name: request.name, sha: "sha-branch" };
  }

  async createPullRequest(
    request: Parameters<GitProvider["createPullRequest"]>[0],
  ): Promise<PullRequest> {
    return {
      ref: { repo: request.repo, number: 1 },
      status: "open",
      headSha: FAKE_HEAD_SHA,
      baseBranch: request.base,
      headBranch: request.head,
      mergeable: null,
      checks: [],
      title: request.title,
      body: request.body,
      htmlUrl: "https://git.test/pr/1",
    };
  }

  async getPullRequestState(
    request: Parameters<GitProvider["getPullRequestState"]>[0],
  ): Promise<PullRequestState> {
    return {
      ref: request.pullRequest,
      status: "open",
      headSha: FAKE_HEAD_SHA,
      baseBranch: "main",
      headBranch: "feat/x",
      mergeable: this.mergeable,
      checks: [],
    };
  }

  async mergePullRequest(
    request: Parameters<GitProvider["mergePullRequest"]>[0],
  ): Promise<MergeResult> {
    const identifier = `${request.pullRequest.repo.name}#${request.pullRequest.number}`;
    if (request.expectedHeadSha !== FAKE_HEAD_SHA) {
      throw new GitConflictError({
        operation: "mergePullRequest",
        reason: "stale-sha",
        identifier,
      });
    }
    if (!this.mergeable) {
      throw new GitConflictError({
        operation: "mergePullRequest",
        reason: "not-mergeable",
        identifier,
      });
    }
    return { sha: "sha-merge" };
  }

  async createTag(request: Parameters<GitProvider["createTag"]>[0]): Promise<Tag> {
    return { name: request.name, sha: "sha-tag" };
  }

  async listTags(_request: Parameters<GitProvider["listTags"]>[0]): Promise<readonly Tag[]> {
    return [];
  }

  async createRelease(request: Parameters<GitProvider["createRelease"]>[0]): Promise<Release> {
    return { id: "1", tag: request.tag, htmlUrl: `https://example.test/releases/${request.tag}` };
  }

  async listDeployments(
    _request: Parameters<GitProvider["listDeployments"]>[0],
  ): Promise<readonly Deployment[]> {
    return [];
  }

  async publishCheck(request: Parameters<GitProvider["publishCheck"]>[0]): Promise<CheckRun> {
    return { name: request.check.name, sha: request.sha, status: request.check.status };
  }

  async commentPullRequest(
    _request: Parameters<GitProvider["commentPullRequest"]>[0],
  ): Promise<PullRequestComment> {
    return { id: "comment-1", htmlUrl: "https://git.test/pr/1#c1" };
  }

  async subscribeWebhooks(
    _request: Parameters<GitProvider["subscribeWebhooks"]>[0],
  ): Promise<void> {}
}
