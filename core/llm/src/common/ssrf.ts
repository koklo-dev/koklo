import { isIpLiteral, isPrivateAddress } from "./ip-address.ts";

export { isPrivateAddress } from "./ip-address.ts";

export const UNSAFE_BASE_URL_REASONS = [
  "length",
  "format",
  "scheme",
  "credentials",
  "port",
  "host",
  "address",
] as const;
export type UnsafeBaseUrlReason = (typeof UNSAFE_BASE_URL_REASONS)[number];

/** Refused base address: never repeats the address (it may contain a secret). */
export class UnsafeBaseUrlError extends Error {
  readonly reason: UnsafeBaseUrlReason;
  constructor(reason: UnsafeBaseUrlReason) {
    super(`Adresse de base refusée : ${reason}`);
    this.name = "UnsafeBaseUrlError";
    this.reason = reason;
  }
}

export interface BaseUrlPolicy {
  /** Test only, set by the code (never the environment): allows `http://127.0.0.1`. */
  readonly allowInsecureLoopbackForTests?: boolean;
}

/** Resolves a name into addresses (injected: the default queries DNS, tests use a fake). */
export type HostResolver = (hostname: string) => Promise<readonly string[]>;

const MAX_LENGTH = 2048;
const FORBIDDEN_SUFFIXES = [".localhost", ".local", ".internal"] as const;
const LOOPBACK_HOST = "127.0.0.1";

const isForbiddenName = (hostname: string): boolean =>
  hostname === "localhost" ||
  hostname.endsWith(".") ||
  FORBIDDEN_SUFFIXES.some((suffix) => hostname.endsWith(suffix));

const parse = (raw: string): URL => {
  if (typeof raw !== "string" || raw.length > MAX_LENGTH) {
    throw new UnsafeBaseUrlError("length");
  }
  try {
    return new URL(raw);
  } catch {
    throw new UnsafeBaseUrlError("format");
  }
};

const isTestLoopback = (url: URL, policy: BaseUrlPolicy): boolean =>
  policy.allowInsecureLoopbackForTests === true &&
  url.protocol === "http:" &&
  url.hostname === LOOPBACK_HOST;

/**
 * Check of a base address when it is saved and on each call: `https` only, without
 * credentials, port 443, no local name, no private address (all numeric spellings are
 * normalized by `URL`). Redirects are refused further on (`redirect: "error"`).
 */
export const assertSafeBaseUrl = (raw: string, policy: BaseUrlPolicy = {}): URL => {
  const url = parse(raw);
  if (isTestLoopback(url, policy)) {
    return url;
  }
  if (url.protocol !== "https:") {
    throw new UnsafeBaseUrlError("scheme");
  }
  if (url.username !== "" || url.password !== "") {
    throw new UnsafeBaseUrlError("credentials");
  }
  if (url.port !== "") {
    throw new UnsafeBaseUrlError("port");
  }
  if (isForbiddenName(url.hostname)) {
    throw new UnsafeBaseUrlError("host");
  }
  if (isIpLiteral(url.hostname) && isPrivateAddress(url.hostname)) {
    throw new UnsafeBaseUrlError("address");
  }
  return url;
};

/**
 * DNS rebinding guard: a name must resolve only to public addresses, on each call.
 * Known limit: the connection does its own resolution again (see questions.md).
 */
export const assertResolvesPublic = async (url: URL, resolve: HostResolver): Promise<void> => {
  if (isIpLiteral(url.hostname) || url.hostname === LOOPBACK_HOST) {
    return;
  }
  let addresses: readonly string[];
  try {
    addresses = await resolve(url.hostname);
  } catch {
    throw new UnsafeBaseUrlError("address");
  }
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new UnsafeBaseUrlError("address");
  }
};
