/** Injectable log entry: never a URL, a header or a token (CA9). */
export type GitProviderLogEntry = {
  readonly operation: string;
  readonly status?: number;
  readonly durationMs: number;
};

/**
 * Options of the GitHub adapter. Everything is injected by the caller: the library never reads
 * `process.env` or a file (the private key arrives as PEM).
 */
export type OctokitGitProviderOptions = {
  readonly appId: string;
  readonly privateKey: string;
  /**
   * Client credentials of the App (distinct from the sign-in OAuth App), optional and given
   * together: they only serve user tokens. When absent, these tokens are refused with
   * `UserTokenRequiredError`; the installation token does not need them.
   */
  readonly clientId?: string | undefined;
  readonly clientSecret?: string | undefined;
  /** Injected clock: computes rate-limit delays, expiries and commit dates. */
  readonly now: () => Date;
  /** HTTP transport (tests); global `fetch` by default. */
  readonly fetch?: typeof fetch;
  /** Retries of reads (GET) on 5xx or network error; never of writes. */
  readonly retries?: number;
  /** Base of the delay between two attempts (ms), multiplied by the square of the rank. */
  readonly retryBaseDelayMs?: number;
  /** Maximum accepted wait to replay a rate-limited read; 0 = never. */
  readonly maxAutoRetryMs?: number;
  /** Safety bound of internal pagination (default 50 pages of 100). */
  readonly maxPages?: number;
  /**
   * One-second spacing between writes imposed by the throttling plugin (GitHub
   * recommendation). `true` by default; `false` is reserved for tests against a simulated transport, where it
   * protects nothing and lengthens the suite.
   */
  readonly spaceWrites?: boolean;
  readonly logger?: (entry: GitProviderLogEntry) => void;
};

export const DEFAULT_RETRIES = 2;
export const DEFAULT_RETRY_BASE_DELAY_MS = 1000;
export const DEFAULT_MAX_AUTO_RETRY_MS = 5000;
export const DEFAULT_MAX_PAGES = 50;
