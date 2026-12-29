import type { GitAuth, GitUserCredentials } from "./git-auth.ts";
import type { CheckInput, CheckRun } from "./git-check.ts";
import type { Deployment } from "./git-deployment.ts";
import type { GitInstallation, GitOwner } from "./git-owner.ts";
import type {
  MergeMethod,
  MergeResult,
  PullRequest,
  PullRequestComment,
  PullRequestRef,
  PullRequestState,
} from "./git-pull-request.ts";
import type {
  Branch,
  Commit,
  CommitAuthor,
  FileChange,
  FileContent,
  FileListing,
  GitRef,
  Release,
  Repo,
  RepoRef,
  Sha,
  Tag,
  Visibility,
} from "./git-repo.ts";
import type { GitUserInstallation, UserOwnerRole } from "./git-user-installation.ts";
import type { WebhookSubscription } from "./git-webhook.ts";

/**
 * GitProvider port (vision §8). All operations are asynchronous and
 * report failure with a typed exception (subclass of `GitProviderError`).
 * `auth` is explicit: the port has no state. Only `createRepo` on a
 * `user` owner requires `auth.kind === "user"` (ADR 0009).
 *
 * Original names in §8: authentifier = authenticate, creerRepo = createRepo, lireRepo = getRepo,
 * lireFichier = readFile, ecrireCommit = writeCommit, creerBranche = createBranch,
 * creerPR = createPullRequest, etatPR = getPullRequestState, fusionner =
 * mergePullRequest, poserTag = createTag, lireDeploiements = listDeployments,
 * listTags and createRelease (KO-606, the signed version's tag and release),
 * publierCheck = publishCheck, commenterPR = commentPullRequest,
 * abonnerWebhooks = subscribeWebhooks.
 */
export interface GitProvider {
  /** Without `user`: installation token; with `user`: validated user token. @throws GitAuthExpiredError */
  authenticate(request: {
    installation: GitInstallation;
    user?: GitUserCredentials;
  }): Promise<GitAuth>;
  /**
   * Exchanges the `code` of the authorization return for a user token (ADR 0009).
   * @throws InvalidUserCodeError code refused, expired or already used (the code is never repeated)
   */
  exchangeUserCode(request: { code: string; redirectUri: string }): Promise<GitUserCredentials>;
  /**
   * Installations of the App visible to the user token.
   * @throws GitAuthExpiredError
   */
  listUserInstallations(request: { auth: GitAuth }): Promise<readonly GitUserInstallation[]>;
  /**
   * Link between the token's user and `owner`: `GET /user` for a personal account,
   * `GET /user` then `GET /orgs/{org}/memberships/{username}` for an organization (the App's organization
   * permission: Members, read; user token). Proof of ownership of an installation, which
   * `listUserInstallations` alone does not give.
   * @throws GitAuthExpiredError
   */
  getUserOwnerRole(request: { auth: GitAuth; owner: GitOwner }): Promise<UserOwnerRole>;
  /** URL identifier of the App (`https://github.com/apps/<slug>`). */
  appSlug(): Promise<string>;
  /** @throws UserTokenRequiredError @throws RepoCreationForbiddenError @throws GitConflictError */
  createRepo(request: {
    auth: GitAuth;
    owner: GitOwner;
    name: string;
    visibility: Visibility;
    template?: RepoRef;
  }): Promise<Repo>;
  /** Reads an existing repository (identifier, owner, default branch). @throws GitNotFoundError */
  getRepo(request: { auth: GitAuth; repo: RepoRef }): Promise<Repo>;
  /** @throws GitNotFoundError */
  readFile(request: {
    auth: GitAuth;
    repo: RepoRef;
    ref: GitRef;
    path: string;
  }): Promise<FileContent>;
  /**
   * A single commit (parent = head of the branch); an entry `{ path, delete: true }` deletes
   * the file. If `expectedHeadSha` is given and differs from the head, nothing is written.
   * @throws GitConflictError `stale-sha` (stale head, including one lost during the write)
   * @throws GitNotFoundError
   */
  writeCommit(request: {
    auth: GitAuth;
    repo: RepoRef;
    branch: string;
    files: readonly FileChange[];
    author: CommitAuthor;
    message: string;
    expectedHeadSha?: Sha;
  }): Promise<Commit>;
  /**
   * Files (not folders) of a ref, recursive, sorted by `path`; ref: branch, tag or SHA.
   * @throws GitNotFoundError
   */
  listFiles(request: { auth: GitAuth; repo: RepoRef; ref: GitRef }): Promise<FileListing>;
  /**
   * Commits reachable from `ref`, from the most recent to the oldest (first parent), full
   * message. `limit` defaults to 50 and is capped at 50 commits.
   * @throws GitNotFoundError
   */
  listCommits(request: {
    auth: GitAuth;
    repo: RepoRef;
    ref: GitRef;
    limit?: number;
  }): Promise<readonly Commit[]>;
  /** @throws GitConflictError @throws GitNotFoundError */
  createBranch(request: {
    auth: GitAuth;
    repo: RepoRef;
    base: GitRef;
    name: string;
  }): Promise<Branch>;
  /** @throws GitConflictError */
  createPullRequest(request: {
    auth: GitAuth;
    repo: RepoRef;
    base: string;
    head: string;
    title: string;
    body: string;
  }): Promise<PullRequest>;
  /** @throws GitNotFoundError */
  getPullRequestState(request: {
    auth: GitAuth;
    pullRequest: PullRequestRef;
  }): Promise<PullRequestState>;
  /**
   * Merges only if the PR's current head equals `expectedHeadSha`, the head
   * whose policy was evaluated (vision §10.5): the adapter compares before merging.
   * @throws GitConflictError `stale-sha` (the head changed, tested first) or `not-mergeable`
   */
  mergePullRequest(request: {
    auth: GitAuth;
    pullRequest: PullRequestRef;
    method: MergeMethod;
    expectedHeadSha: Sha;
  }): Promise<MergeResult>;
  /**
   * A tag on the commit of `ref`, never moved once set. Lightweight without `message`; annotated with it (KO-606: the
   * signed version's `spec-vX.Y.Z`), `tagger` as its author. The SHA returned is the commit's.
   * @throws GitConflictError `exists`
   */
  createTag(request: {
    auth: GitAuth;
    repo: RepoRef;
    ref: GitRef;
    name: string;
    message?: string;
    tagger?: CommitAuthor;
  }): Promise<Tag>;
  /**
   * The tags whose name starts with `prefix`, sorted by name, each with the SHA of the commit it points to (an
   * annotated tag is followed to its commit). Full list, without exposed pagination.
   * @throws GitNotFoundError
   */
  listTags(request: { auth: GitAuth; repo: RepoRef; prefix: string }): Promise<readonly Tag[]>;
  /**
   * The release of the existing tag `tag`, published (not a draft): the one already there for the tag is returned
   * as it is, so publishing again changes nothing.
   * @throws GitNotFoundError
   */
  createRelease(request: {
    auth: GitAuth;
    repo: RepoRef;
    tag: string;
    name: string;
    body: string;
  }): Promise<Release>;
  /** Full list, without exposed pagination. */
  listDeployments(request: {
    auth: GitAuth;
    repo: RepoRef;
    ref: GitRef;
  }): Promise<readonly Deployment[]>;
  publishCheck(request: {
    auth: GitAuth;
    repo: RepoRef;
    sha: Sha;
    check: CheckInput;
  }): Promise<CheckRun>;
  /** @throws GitNotFoundError */
  commentPullRequest(request: {
    auth: GitAuth;
    pullRequest: PullRequestRef;
    body: string;
  }): Promise<PullRequestComment>;
  subscribeWebhooks(request: { auth: GitAuth; subscription: WebhookSubscription }): Promise<void>;
}
