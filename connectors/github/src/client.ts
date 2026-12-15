import { createHash } from "node:crypto";
import type { GitAuth } from "@koklo/domain";
import { Octokit } from "@octokit/core";
import { paginateRest } from "@octokit/plugin-paginate-rest";
import { restEndpointMethods } from "@octokit/plugin-rest-endpoint-methods";
import { retry } from "@octokit/plugin-retry";
import { throttling } from "@octokit/plugin-throttling";
import {
  DEFAULT_MAX_AUTO_RETRY_MS,
  DEFAULT_RETRIES,
  DEFAULT_RETRY_BASE_DELAY_MS,
  type OctokitGitProviderOptions,
} from "./options.ts";

/** Composed Octokit client (core + plugins): a library, not the `octokit` metapackage. */
export const GitHubOctokit = Octokit.plugin(restEndpointMethods, paginateRest, throttling, retry);
export type GitHubOctokit = InstanceType<typeof GitHubOctokit>;

/** Statuses never retried: only 5xx and network errors are (and only GETs). */
const NEVER_RETRIED = [400, 401, 403, 404, 405, 409, 410, 422, 429, 451];

/** Options passed to each write: the retry plugin never replays it. */
export const WRITE = { request: { retries: 0 } } as const;

const SILENT_LOG = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };

/**
 * On rate limiting, only a read is replayed, once, and if the wait is short; otherwise the error
 * goes up (`GitRateLimitedError`) so the worker reschedules.
 */
function quotaPolicy(maxAutoRetryMs: number) {
  return (retryAfterSeconds: number, request: { method: string }, _: unknown, retryCount: number) =>
    maxAutoRetryMs > 0 &&
    request.method === "GET" &&
    retryCount === 0 &&
    retryAfterSeconds * 1000 <= maxAutoRetryMs;
}

/**
 * Limiter without waiting, with the minimal contract the plugin uses (`key(id).schedule(opts, fn)`).
 * Avoids importing Bottleneck just to disable the spacing of writes.
 */
const PASS_THROUGH = {
  key: () => ({ schedule: (_job: unknown, fn: () => unknown) => Promise.resolve(fn()) }),
} as never;

/** Client without application authentication (the caller provides the `auth`). */
export function createClient(options: OctokitGitProviderOptions, auth?: string): GitHubOctokit {
  const shouldRetry = quotaPolicy(options.maxAutoRetryMs ?? DEFAULT_MAX_AUTO_RETRY_MS);
  return new GitHubOctokit({
    ...(auth === undefined ? {} : { auth }),
    ...(options.fetch === undefined ? {} : { request: { fetch: options.fetch } }),
    log: SILENT_LOG,
    throttle: {
      onRateLimit: shouldRetry,
      onSecondaryRateLimit: shouldRetry,
      ...(options.spaceWrites === false
        ? { write: PASS_THROUGH, notifications: PASS_THROUGH }
        : {}),
    },
    retry: {
      retries: options.retries ?? DEFAULT_RETRIES,
      retryAfterBaseValue: options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS,
      doNotRetry: NEVER_RETRIED,
    },
  });
}

const MAX_CACHED_CLIENTS = 64;

/**
 * One client per token identity: throttling is per instance. The key is a fingerprint of the
 * token, never the token; the cache is bounded (the oldest leaves first).
 */
export class ClientCache {
  readonly #clients = new Map<string, GitHubOctokit>();
  readonly #options: OctokitGitProviderOptions;

  constructor(options: OctokitGitProviderOptions) {
    this.#options = options;
  }

  forAuth(auth: GitAuth): GitHubOctokit {
    const key = createHash("sha256").update(`${auth.kind}:${auth.token}`).digest("hex");
    const cached = this.#clients.get(key);
    if (cached !== undefined) return cached;
    const client = createClient(this.#options, auth.token);
    this.#clients.set(key, client);
    if (this.#clients.size > MAX_CACHED_CLIENTS) {
      const oldest = this.#clients.keys().next().value;
      if (oldest !== undefined) this.#clients.delete(oldest);
    }
    return client;
  }
}
