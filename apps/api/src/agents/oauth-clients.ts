import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * The OAuth clients of Koklo's authorization server (KO-910), as the MCP specification (2026-07-28) describes them:
 * a client ID metadata document (an `https` address the agent hosts, fetched here), a client registered dynamically
 * (RFC 7591, kept by MCP for the clients that do not use a metadata document yet) and Koklo's own command line, which
 * uses the device grant. A registered client is stored nowhere: its id carries its name and redirect addresses, signed
 * with the server's secret, so registering writes nothing a stranger could pile up.
 */

export interface OAuthClient {
  readonly id: string;
  /** `client_name`, e.g. "Claude Code". */
  readonly name: string;
  readonly redirectUris: readonly string[];
}

/** Koklo's command line (`koklo mcp`): the device grant only, no redirect. */
export const KOKLO_CLI_CLIENT: OAuthClient = {
  id: "koklo-cli",
  name: "Koklo CLI",
  redirectUris: [],
};

const REGISTERED_PREFIX = "kc_";
const MAX_NAME = 80;
const MAX_REDIRECTS = 5;
const MAX_URI = 500;
/** A metadata document is small: a larger answer is refused. */
const MAX_DOCUMENT_BYTES = 16_384;
const FETCH_TIMEOUT_MS = 5_000;
/** How long a fetched metadata document is trusted before it is read again. */
const DOCUMENT_TTL_MS = 10 * 60_000;
const MAX_CACHED = 200;

/**
 * Where an authorization code may be sent: the agent's own machine, a loopback address over `http` (any port, RFC
 * 8252) or the agent's private scheme (`cursor://…`). Never a web address: a code handed to a website would let
 * whoever runs it connect an agent with the person's rights (consent phishing), and coding agents run on the machine.
 */
export function allowedRedirect(uri: string): boolean {
  if (uri.length > MAX_URI) return false;
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  if (url.protocol === "http:") return isLoopback(url.hostname);
  if (url.protocol === "https:") return false;
  const scheme = url.protocol.slice(0, -1);
  return /^[a-z][a-z0-9+.-]*$/.test(scheme) && !UNSAFE_SCHEMES.has(scheme);
}

const UNSAFE_SCHEMES = new Set([
  "javascript",
  "data",
  "file",
  "blob",
  "about",
  "vbscript",
  "ws",
  "wss",
]);

const isLoopback = (hostname: string) =>
  hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";

/** The redirect asked matches a registered one; a loopback address may change its port (RFC 8252, section 7.3). */
export function redirectMatches(registered: readonly string[], asked: string): boolean {
  if (registered.includes(asked)) return true;
  let url: URL;
  try {
    url = new URL(asked);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" || !isLoopback(url.hostname)) return false;
  const portless = (value: URL) =>
    `${value.protocol}//${value.hostname}${value.pathname}${value.search}`;
  return registered.some((one) => {
    try {
      return portless(new URL(one)) === portless(url);
    } catch {
      return false;
    }
  });
}

/** Signs and reads registered clients' ids with a key derived from the server's secret. */
export function registeredClients(secret: string) {
  const key = Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), "oauth-client-id", 32));
  const sign = (payload: string) =>
    createHmac("sha256", key).update(payload).digest().subarray(0, 18).toString("base64url");
  return {
    issue(name: string, redirectUris: readonly string[]): string {
      const payload = Buffer.from(JSON.stringify({ n: name, r: redirectUris })).toString(
        "base64url",
      );
      return `${REGISTERED_PREFIX}${payload}.${sign(payload)}`;
    },
    read(clientId: string): OAuthClient | undefined {
      if (!clientId.startsWith(REGISTERED_PREFIX) || clientId.length > 4096) return undefined;
      const [payload, signature, extra] = clientId.slice(REGISTERED_PREFIX.length).split(".");
      if (!payload || !signature || extra !== undefined) return undefined;
      const expected = Buffer.from(sign(payload));
      const received = Buffer.from(signature);
      if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
        return undefined;
      }
      try {
        const claim = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
          n?: unknown;
          r?: unknown;
        };
        if (typeof claim.n !== "string" || !Array.isArray(claim.r)) return undefined;
        return { id: clientId, name: claim.n, redirectUris: claim.r.map(String) };
      } catch {
        return undefined;
      }
    },
  };
}

/** What a registration request asks (RFC 7591), checked: a name and redirect addresses Koklo accepts. */
export function registrationOf(
  body: unknown,
): { readonly name: string; readonly redirectUris: string[] } | { readonly error: string } {
  if (typeof body !== "object" || body === null) return { error: "The body is not a JSON object." };
  const asked = body as Record<string, unknown>;
  const uris = asked.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > MAX_REDIRECTS) {
    return { error: `redirect_uris must list 1 to ${MAX_REDIRECTS} addresses.` };
  }
  if (!uris.every((uri): uri is string => typeof uri === "string" && allowedRedirect(uri))) {
    return {
      error:
        "Each redirect URI must be a loopback address over http or the agent's own scheme: Koklo connects agents that run on the person's machine.",
    };
  }
  const method = asked.token_endpoint_auth_method;
  if (method !== undefined && method !== "none") {
    return { error: "Only public clients (token_endpoint_auth_method none) are registered." };
  }
  const name = typeof asked.client_name === "string" ? asked.client_name.trim() : "";
  return { name: name.slice(0, MAX_NAME) || "Agent", redirectUris: uris };
}

/** A client id that names a metadata document: `https`, with a path, no fragment nor credentials. */
export function isMetadataDocumentId(clientId: string): boolean {
  try {
    const url = new URL(clientId);
    return (
      url.protocol === "https:" &&
      url.pathname.length > 1 &&
      !url.hash &&
      !url.username &&
      !url.password &&
      clientId.length <= MAX_URI
    );
  } catch {
    return false;
  }
}

/** Fetches a client's metadata document; tests give their own. */
export type MetadataFetcher = (url: string) => Promise<unknown>;

/** An address no server may be made to call for a stranger: loopback, private, link-local or unspecified. */
export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const [a = 0, b = 0] = address.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    if (lower.startsWith("::ffff:")) return isPrivateAddress(lower.slice(7));
    return (
      lower === "::" ||
      lower === "::1" ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe8") ||
      lower.startsWith("fe9") ||
      lower.startsWith("fea") ||
      lower.startsWith("feb") ||
      lower.startsWith("ff")
    );
  }
  return true;
}

/**
 * The network fetch of a metadata document: the host must resolve to public addresses only, no redirect is followed,
 * and the answer is cut at 16 KB after 5 seconds at most (the MCP specification's security considerations).
 */
export const fetchMetadataDocument: MetadataFetcher = async (address) => {
  const url = new URL(address);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new Error("The metadata document's host is not a public address.");
  }
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`The metadata document answered ${response.status}.`);
  const reader = response.body?.getReader();
  if (!reader) throw new Error("The metadata document is empty.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_DOCUMENT_BYTES) {
      await reader.cancel();
      throw new Error("The metadata document is too large.");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
};

/** A fetched document as a client, or undefined when it does not describe the address it was read at. */
export function clientOfDocument(clientId: string, document: unknown): OAuthClient | undefined {
  if (typeof document !== "object" || document === null) return undefined;
  const fields = document as Record<string, unknown>;
  if (fields.client_id !== clientId) return undefined;
  const uris = fields.redirect_uris;
  if (!Array.isArray(uris) || !uris.every((uri) => typeof uri === "string")) return undefined;
  const name = typeof fields.client_name === "string" ? fields.client_name.trim() : "";
  if (!name) return undefined;
  return {
    id: clientId,
    name: name.slice(0, MAX_NAME),
    redirectUris: (uris as string[]).filter(allowedRedirect),
  };
}

/**
 * Finds the client an id names: Koklo's command line, a registered client, or a metadata document (fetched, then
 * kept 10 minutes). Undefined for anything else.
 */
export function clientResolver(secret: string, fetcher: MetadataFetcher = fetchMetadataDocument) {
  const registered = registeredClients(secret);
  const cache = new Map<string, { client: OAuthClient; until: number }>();
  return async (clientId: string): Promise<OAuthClient | undefined> => {
    if (clientId === KOKLO_CLI_CLIENT.id) return KOKLO_CLI_CLIENT;
    const signed = registered.read(clientId);
    if (signed) return signed;
    if (!isMetadataDocumentId(clientId)) return undefined;
    const kept = cache.get(clientId);
    if (kept && kept.until > Date.now()) return kept.client;
    const client = clientOfDocument(clientId, await fetcher(clientId).catch(() => undefined));
    if (client) {
      if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value as string);
      cache.set(clientId, { client, until: Date.now() + DOCUMENT_TTL_MS });
    }
    return client;
  };
}
