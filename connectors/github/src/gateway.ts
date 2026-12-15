import type { GitAuth } from "@koklo/domain";
import { ClientCache, createClient, type GitHubOctokit } from "./client.ts";
import { type ErrorContext, mapGitHubError, statusOf } from "./errors-map.ts";
import {
  DEFAULT_MAX_PAGES,
  type GitProviderLogEntry,
  type OctokitGitProviderOptions,
} from "./options.ts";

/** Description of a port operation: used for error mapping and for the log. */
export type Operation = Omit<ErrorContext, "credential">;

const credentialOf = (auth: GitAuth): ErrorContext["credential"] => ({
  kind: auth.kind,
  refreshable: auth.kind === "user" && auth.refreshToken !== undefined,
});

/**
 * Single passage point of HTTP calls: picks the client, measures, logs (operation,
 * status, duration, nothing else) and translates any error into a typed port error.
 */
export class Gateway {
  readonly now: () => Date;
  readonly maxPages: number;
  readonly clientId: string | undefined;
  readonly clientSecret: string | undefined;
  readonly #options: OctokitGitProviderOptions;
  readonly #clients: ClientCache;
  #anonymous: GitHubOctokit | undefined;

  constructor(options: OctokitGitProviderOptions) {
    this.#options = options;
    this.#clients = new ClientCache(options);
    this.now = options.now;
    this.maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
    this.clientId = options.clientId;
    this.clientSecret = options.clientSecret;
  }

  /** Call authenticated by the port's explicit token. */
  withAuth<T>(
    operation: Operation,
    auth: GitAuth,
    call: (octokit: GitHubOctokit) => Promise<T>,
  ): Promise<T> {
    return this.#guard(operation, credentialOf(auth), () => call(this.#clients.forAuth(auth)));
  }

  /** Call without a port token (application or user authentication). */
  anonymous<T>(
    operation: Operation,
    credential: ErrorContext["credential"],
    call: (octokit: GitHubOctokit) => Promise<T>,
  ): Promise<T> {
    this.#anonymous ??= createClient(this.#options);
    const client = this.#anonymous;
    return this.#guard(operation, credential, () => call(client));
  }

  async #guard<T>(
    operation: Operation,
    credential: ErrorContext["credential"],
    call: () => Promise<T>,
  ): Promise<T> {
    const started = performance.now();
    let status: number | undefined;
    try {
      return await call();
    } catch (error) {
      status = statusOf(error);
      throw mapGitHubError(error, { ...operation, credential }, this.now);
    } finally {
      this.#log({
        operation: operation.operation,
        ...(status === undefined ? {} : { status }),
        durationMs: Math.round(performance.now() - started),
      });
    }
  }

  #log(entry: GitProviderLogEntry): void {
    this.#options.logger?.(entry);
  }
}
