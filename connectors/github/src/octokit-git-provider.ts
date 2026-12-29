import { type GitProvider, GitProviderError, WEBHOOK_EVENTS } from "@koklo/domain";
import { Gateway } from "./gateway.ts";
import { AppSlug } from "./ops/app-slug.ts";
import { Authenticator } from "./ops/authentication.ts";
import { listDeployments } from "./ops/deployment.ts";
import { createBranch, createTag, writeCommit } from "./ops/git-data.ts";
import {
  commentPullRequest,
  createPullRequest,
  getPullRequestState,
  mergePullRequest,
  publishCheck,
} from "./ops/pull-request.ts";
import { createRepo, getRepo, listCommits, listFiles, readFile } from "./ops/repository.ts";
import { createRelease, listTags } from "./ops/tags.ts";
import { exchangeUserCode, listUserInstallations } from "./ops/user-oauth.ts";
import { getUserOwnerRole } from "./ops/user-role.ts";
import type { OctokitGitProviderOptions } from "./options.ts";

/**
 * GitHub adapter of the `GitProvider` port (vision §8): GitHub App, REST API through Octokit.
 * Each operation receives its `GitAuth`; none has state apart from cached clients.
 * Errors are all typed port errors, without a token or a `RequestError` as cause.
 */
export class OctokitGitProvider implements GitProvider {
  readonly #gateway: Gateway;
  readonly #authenticator: Authenticator;
  readonly #appSlug: AppSlug;

  constructor(options: OctokitGitProviderOptions) {
    this.#gateway = new Gateway(options);
    this.#authenticator = new Authenticator(this.#gateway, {
      appId: options.appId,
      privateKey: options.privateKey,
    });
    this.#appSlug = new AppSlug(this.#gateway, this.#authenticator);
  }

  authenticate: GitProvider["authenticate"] = (request) =>
    this.#authenticator.authenticate(request);
  exchangeUserCode: GitProvider["exchangeUserCode"] = (request) =>
    exchangeUserCode(this.#gateway, request);
  listUserInstallations: GitProvider["listUserInstallations"] = (request) =>
    listUserInstallations(this.#gateway, request);
  getUserOwnerRole: GitProvider["getUserOwnerRole"] = (request) =>
    getUserOwnerRole(this.#gateway, request);
  appSlug: GitProvider["appSlug"] = () => this.#appSlug.read();
  createRepo: GitProvider["createRepo"] = (request) => createRepo(this.#gateway, request);
  getRepo: GitProvider["getRepo"] = (request) => getRepo(this.#gateway, request);
  readFile: GitProvider["readFile"] = (request) => readFile(this.#gateway, request);
  writeCommit: GitProvider["writeCommit"] = (request) => writeCommit(this.#gateway, request);
  listFiles: GitProvider["listFiles"] = (request) => listFiles(this.#gateway, request);
  listCommits: GitProvider["listCommits"] = (request) => listCommits(this.#gateway, request);
  createBranch: GitProvider["createBranch"] = (request) => createBranch(this.#gateway, request);
  createPullRequest: GitProvider["createPullRequest"] = (request) =>
    createPullRequest(this.#gateway, request);
  getPullRequestState: GitProvider["getPullRequestState"] = (request) =>
    getPullRequestState(this.#gateway, request);
  mergePullRequest: GitProvider["mergePullRequest"] = (request) =>
    mergePullRequest(this.#gateway, request);
  createTag: GitProvider["createTag"] = (request) => createTag(this.#gateway, request);
  listTags: GitProvider["listTags"] = (request) => listTags(this.#gateway, request);
  createRelease: GitProvider["createRelease"] = (request) => createRelease(this.#gateway, request);
  listDeployments: GitProvider["listDeployments"] = (request) =>
    listDeployments(this.#gateway, request);
  publishCheck: GitProvider["publishCheck"] = (request) => publishCheck(this.#gateway, request);
  commentPullRequest: GitProvider["commentPullRequest"] = (request) =>
    commentPullRequest(this.#gateway, request);

  /**
   * For a GitHub App, the events and the webhook URL are set in the App, not per
   * repository (no `repository_hooks` permission, §8.1): subscribing only checks that
   * the requested events are the port's. No network call.
   */
  subscribeWebhooks: GitProvider["subscribeWebhooks"] = async ({ subscription }) => {
    const known: readonly string[] = WEBHOOK_EVENTS;
    const unknown = subscription.events.filter((event) => !known.includes(event));
    if (unknown.length > 0) {
      throw new GitProviderError(
        "subscribeWebhooks",
        `Événements webhook inconnus : ${unknown.join(", ")}`,
      );
    }
  };
}

/** Factory of the adapter, typed by the port. */
export const createOctokitGitProvider = (options: OctokitGitProviderOptions): GitProvider =>
  new OctokitGitProvider(options);
