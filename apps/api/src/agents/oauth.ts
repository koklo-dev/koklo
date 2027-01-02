import { createHash, randomBytes, randomInt } from "node:crypto";
import type { Role } from "@koklo/contract";
import { coreAgentAuthorizations, coreAgentTokens, type Database, members } from "@koklo/db";
import { and, eq, gt, isNull } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Actor } from "../deps.ts";
import { clientAddressOf } from "../limits/auth-limits.ts";
import type { RateLimitStore } from "../limits/rate-limit-store.ts";
import {
  clientResolver,
  KOKLO_CLI_CLIENT,
  type MetadataFetcher,
  redirectMatches,
  registeredClients,
  registrationOf,
} from "./oauth-clients.ts";
import { clientOfName } from "./team-agents.ts";
import { hashToken, newToken } from "./tokens.ts";

/**
 * Koklo's OAuth 2.1 authorization server for the MCP door (KO-910), as the MCP specification (2026-07-28) asks a
 * remote server: the door answers an unauthenticated call with its protected resource metadata (RFC 9728), the
 * authorization server publishes its own (RFC 8414), takes client ID metadata documents and dynamic registration,
 * the authorization code with PKCE (S256 only, `iss` in the answer, RFC 9207) and the device grant (RFC 8628) for an
 * agent without a browser. The person answers the request in Koklo's Agents window; the personal agent token is minted
 * when the agent redeems its code, goes to the agent in the token answer only, and never shows anywhere. These routes
 * are outside the operations' registry, like the sign-in: there is no person on the agent's side.
 */

/** An unanswered request lapses after 10 minutes, and an approved one must be redeemed within them. */
export const AUTHORIZATION_TTL_MS = 10 * 60_000;
/** The device grant's polling interval, in seconds. */
export const DEVICE_INTERVAL_SECONDS = 5;
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
/** Consonants only, no look-alikes: the user code reads aloud and never spells a word. */
const USER_CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";

const PER_HOUR = (limit: number) => ({ limit, windowSeconds: 3600 }) as const;
const LIMITS = {
  register: PER_HOUR(30),
  authorize: PER_HOUR(60),
  device: PER_HOUR(30),
  token: PER_HOUR(600),
} as const;

/** The roles that connect an agent: the client side (Client, Suivi) never does. */
export const canConnect = (role: Role | string | null | undefined): boolean =>
  role === "owner" || role === "admin" || role === "dev" || role === "designer";

/** The MCP door's canonical address: the resource every token is for. */
export const mcpResourceOf = (publicUrl: string) => `${publicUrl}/mcp`;
export const resourceMetadataUrlOf = (publicUrl: string) =>
  `${publicUrl}/.well-known/oauth-protected-resource/mcp`;
/** The Agents window on one of its pages: the consent page the agent's browser lands on. */
export const agentsWindowUrl = (publicUrl: string, path: string) =>
  `${publicUrl}/?w=agents&f=agents&at=${encodeURIComponent(path)}`;

/** `WDJB-MJHT`: eight letters the person types or follows. */
export function newUserCode(): string {
  const letters = Array.from({ length: 8 }, () => USER_CODE_LETTERS[randomInt(20)]).join("");
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

/** What the person typed (`wdjb mjht`), as stored (`WDJB-MJHT`); undefined when it cannot be a code. */
export function normalizedUserCode(typed: string): string | undefined {
  const letters = typed.toUpperCase().replace(/[^A-Z]/g, "");
  if (letters.length !== 8 || [...letters].some((c) => !USER_CODE_LETTERS.includes(c))) {
    return undefined;
  }
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

/** The system the browser runs on, from its user agent, for a machine the agent does not name. */
export function platformOf(userAgent: string | undefined): string | null {
  if (!userAgent || /iPhone|iPad|Android/.test(userAgent)) return null;
  if (/Macintosh|Mac OS X/.test(userAgent)) return "mac";
  if (/Windows/.test(userAgent)) return "windows";
  if (/Linux|X11|CrOS/.test(userAgent)) return "linux";
  return null;
}

/** PKCE S256 (RFC 7636): the verifier's SHA-256, base64url, is the challenge. */
export function pkceMatches(verifier: string, challenge: string): boolean {
  return (
    /^[A-Za-z0-9\-._~]{43,128}$/.test(verifier) &&
    createHash("sha256").update(verifier).digest("base64url") === challenge
  );
}

/** The product's name in a token's name; another agent keeps the name it gave itself. */
const PRODUCT_LABEL: Record<string, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
};

/**
 * The token's name, after the product and the machine ("Claude Code · MacBook Pro d’Awa"); the same agent connected
 * again on the same machine gets "… (2)", then "(3)".
 */
export function tokenNameOf(
  row: { client: string; clientName: string; machine: string | null },
  taken: ReadonlySet<string>,
): string {
  const product = PRODUCT_LABEL[row.client] ?? row.clientName;
  const base = (row.machine ? `${product} · ${row.machine}` : product).slice(0, 76);
  if (!taken.has(base)) return base;
  let rank = 2;
  while (taken.has(`${base} (${rank})`)) rank += 1;
  return `${base} (${rank})`;
}

export interface OAuthServerDeps {
  readonly db: Database;
  readonly publicUrl: string;
  readonly authSecret: string;
  readonly actorOf: (request: Request) => Promise<Actor | undefined>;
  readonly rateLimits: RateLimitStore;
  /** Fetches a client's metadata document; tests give their own. */
  readonly fetchMetadata?: MetadataFetcher;
}

/** The node server's socket address, absent when the app is called directly (tests). */
function socketAddressOf(env: unknown): string | undefined {
  return (env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming
    ?.socket?.remoteAddress;
}

type OAuthError =
  | "invalid_request"
  | "invalid_client"
  | "invalid_grant"
  | "unauthorized_client"
  | "unsupported_grant_type"
  | "invalid_client_metadata"
  | "invalid_redirect_uri"
  | "authorization_pending"
  | "slow_down"
  | "access_denied"
  | "expired_token"
  | "invalid_target";

const NO_STORE = { "cache-control": "no-store", pragma: "no-cache" } as const;

function oauthError(c: Context, error: OAuthError, description: string, status = 400) {
  return c.json({ error, error_description: description }, status as 400, NO_STORE);
}

/** The form fields of a token or device request (`application/x-www-form-urlencoded`), or of a JSON body. */
async function fieldsOf(c: Context): Promise<Record<string, string>> {
  const type = c.req.header("content-type") ?? "";
  const raw: Record<string, unknown> = type.includes("application/json")
    ? ((await c.req.json().catch(() => ({}))) as Record<string, unknown>)
    : await c.req.parseBody().catch(() => ({}));
  return Object.fromEntries(
    Object.entries(raw).flatMap(([key, value]) =>
      typeof value === "string" ? [[key, value.slice(0, 2048)]] : [],
    ),
  );
}

export function oauthRoutes(deps: OAuthServerDeps): Hono {
  const app = new Hono();
  const { db, publicUrl } = deps;
  const issuer = publicUrl;
  const resource = mcpResourceOf(publicUrl);
  const clientOf = clientResolver(deps.authSecret, deps.fetchMetadata);
  const registered = registeredClients(deps.authSecret);

  /** Whether the caller's network address stays within the route's hourly budget. */
  const within = async (c: Context, route: keyof typeof LIMITS) => {
    const address = clientAddressOf(c.req.raw, socketAddressOf(c.env));
    return (await deps.rateLimits.hit(`oauth:${route}:${address}`, LIMITS[route])).allowed;
  };
  const tooMany = (c: Context) =>
    oauthError(c, "invalid_request", "Too many requests: try again later.", 429);

  /** The resource asked, when the agent names one (RFC 8707), must be the MCP door. */
  const targetsUs = (asked: string | undefined) =>
    asked === undefined ||
    asked === "" ||
    [resource, `${resource}/`, publicUrl, `${publicUrl}/`].includes(asked);

  const protectedResource = (c: Context) =>
    c.json({
      resource,
      authorization_servers: [issuer],
      bearer_methods_supported: ["header"],
      resource_name: "Koklo",
    });
  app.get("/.well-known/oauth-protected-resource/mcp", protectedResource);
  app.get("/.well-known/oauth-protected-resource", protectedResource);

  app.get("/.well-known/oauth-authorization-server", (c) =>
    c.json({
      issuer,
      authorization_endpoint: `${publicUrl}/api/oauth/authorize`,
      token_endpoint: `${publicUrl}/api/oauth/token`,
      registration_endpoint: `${publicUrl}/api/oauth/register`,
      device_authorization_endpoint: `${publicUrl}/api/oauth/device`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", DEVICE_GRANT],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    }),
  );

  /** Dynamic client registration (RFC 7591): nothing is stored, the id carries the client, signed. */
  app.post("/api/oauth/register", async (c) => {
    if (!(await within(c, "register"))) return tooMany(c);
    const asked = registrationOf(await c.req.json().catch(() => null));
    if ("error" in asked) {
      const kind = asked.error.startsWith("Each redirect")
        ? "invalid_redirect_uri"
        : "invalid_client_metadata";
      return oauthError(c, kind, asked.error);
    }
    return c.json(
      {
        client_id: registered.issue(asked.name, asked.redirectUris),
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: asked.name,
        redirect_uris: asked.redirectUris,
        grant_types: ["authorization_code"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      201,
      NO_STORE,
    );
  });

  /**
   * The authorization request: checked, recorded for the person signed in on this browser (else for whoever signs in
   * and answers it there), then the browser lands on the Agents window's consent page. Before the client and its
   * redirect address are known to be right, an error is shown here, never sent anywhere.
   */
  app.get("/api/oauth/authorize", async (c) => {
    const q = (name: string) => c.req.query(name);
    const clientId = q("client_id") ?? "";
    const redirectUri = q("redirect_uri") ?? "";
    const client = clientId ? await clientOf(clientId) : undefined;
    if (!client || client.redirectUris.length === 0) {
      return c.text("Unknown OAuth client: register it first, or give its metadata document.", 400);
    }
    if (!redirectUri || !redirectMatches(client.redirectUris, redirectUri)) {
      return c.text("This redirect URI is not one the client registered.", 400);
    }
    const back = (params: Record<string, string>) => {
      const url = new URL(redirectUri);
      for (const [key, value] of Object.entries({ ...params, iss: issuer })) {
        url.searchParams.set(key, value);
      }
      const state = q("state");
      if (state) url.searchParams.set("state", state);
      return c.redirect(url.toString());
    };
    if (q("response_type") !== "code") {
      return back({ error: "unsupported_response_type", error_description: "Only code." });
    }
    const challenge = q("code_challenge") ?? "";
    if (q("code_challenge_method") !== "S256" || !/^[A-Za-z0-9\-_]{43,128}$/.test(challenge)) {
      return back({ error: "invalid_request", error_description: "PKCE with S256 is required." });
    }
    if (!targetsUs(q("resource"))) {
      return back({
        error: "invalid_target",
        error_description: "Koklo serves its MCP door only.",
      });
    }
    if (!(await within(c, "authorize"))) {
      return back({ error: "temporarily_unavailable", error_description: "Too many requests." });
    }
    const actor = await deps.actorOf(c.req.raw);
    const signedIn = actor?.organizationId ? actor : undefined;
    const [row] = await db
      .insert(coreAgentAuthorizations)
      .values({
        flow: "code",
        organizationId: signedIn?.organizationId ?? null,
        userId: signedIn?.id ?? null,
        client: clientOfName(client.name),
        clientName: client.name,
        clientId,
        redirectUri,
        oauthState: q("state")?.slice(0, 500) ?? null,
        codeChallenge: challenge,
        platform: platformOf(c.req.header("user-agent")),
        expiresAt: new Date(Date.now() + AUTHORIZATION_TTL_MS),
      })
      .returning({ id: coreAgentAuthorizations.id });
    if (!row) throw new Error("The authorization request was not stored.");
    return c.redirect(agentsWindowUrl(publicUrl, `/authorize/${row.id}`));
  });

  /**
   * Back to the agent, from the browser of the person who answered: on `Autoriser`, a fresh authorization code (kept
   * as a hash, redeemable once, with the PKCE verifier); on `Refuser`, `access_denied`. Nobody else can release it.
   */
  app.get("/api/oauth/continue", async (c) => {
    const actor = await deps.actorOf(c.req.raw);
    const id = c.req.query("request") ?? "";
    if (!actor || !/^[0-9a-f-]{36}$/i.test(id)) return c.text("Not found", 404);
    const [row] = await db
      .select()
      .from(coreAgentAuthorizations)
      .where(
        and(
          eq(coreAgentAuthorizations.id, id),
          eq(coreAgentAuthorizations.userId, actor.id),
          eq(coreAgentAuthorizations.flow, "code"),
        ),
      );
    if (!row?.redirectUri) return c.text("Not found", 404);
    const url = new URL(row.redirectUri);
    url.searchParams.set("iss", issuer);
    if (row.oauthState) url.searchParams.set("state", row.oauthState);
    if (row.state === "refused") {
      url.searchParams.set("error", "access_denied");
      return c.redirect(url.toString());
    }
    if (row.state === "pending" && row.expiresAt > new Date()) {
      return c.redirect(agentsWindowUrl(publicUrl, `/authorize/${row.id}`));
    }
    const code = randomBytes(32).toString("base64url");
    const [issued] = await db
      .update(coreAgentAuthorizations)
      .set({ codeHash: hashToken(code) })
      .where(
        and(
          eq(coreAgentAuthorizations.id, row.id),
          eq(coreAgentAuthorizations.state, "approved"),
          isNull(coreAgentAuthorizations.codeHash),
          gt(coreAgentAuthorizations.expiresAt, new Date()),
        ),
      )
      .returning({ id: coreAgentAuthorizations.id });
    if (!issued)
      return c.text("This request is no longer open: ask the agent to connect again.", 410);
    url.searchParams.set("code", code);
    return c.redirect(url.toString());
  });

  /** The device authorization request (RFC 8628): the agent shows the code, the person enters it in Koklo. */
  app.post("/api/oauth/device", async (c) => {
    if (!(await within(c, "device"))) return tooMany(c);
    const fields = await fieldsOf(c);
    const client = fields.client_id ? await clientOf(fields.client_id) : undefined;
    if (!client) return oauthError(c, "invalid_client", "Unknown client.", 401);
    const name = (client === KOKLO_CLI_CLIENT && fields.client_name?.trim()) || client.name;
    const deviceCode = randomBytes(32).toString("base64url");
    const userCode = newUserCode();
    const timeZone = fields.time_zone && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(fields.time_zone);
    await db.insert(coreAgentAuthorizations).values({
      flow: "device",
      client: clientOfName(name),
      clientName: name.slice(0, 80),
      clientId: client.id,
      deviceCodeHash: hashToken(deviceCode),
      userCode,
      machine: fields.machine?.trim().slice(0, 80) || null,
      timeZone: timeZone ? (fields.time_zone ?? null) : null,
      expiresAt: new Date(Date.now() + AUTHORIZATION_TTL_MS),
    });
    return c.json(
      {
        device_code: deviceCode,
        user_code: userCode,
        verification_uri: agentsWindowUrl(publicUrl, "/device"),
        verification_uri_complete: agentsWindowUrl(publicUrl, `/device/${userCode}`),
        expires_in: AUTHORIZATION_TTL_MS / 1000,
        interval: DEVICE_INTERVAL_SECONDS,
      },
      200,
      NO_STORE,
    );
  });

  /**
   * Mints the personal token of an approved request, once: the person must still be a member whose role connects an
   * agent. The token goes back in this answer only; Koklo keeps its hash.
   */
  const mint = (id: string) =>
    db.transaction(async (tx) => {
      const now = new Date();
      const [row] = await tx
        .update(coreAgentAuthorizations)
        .set({ redeemedAt: now })
        .where(
          and(
            eq(coreAgentAuthorizations.id, id),
            eq(coreAgentAuthorizations.state, "approved"),
            isNull(coreAgentAuthorizations.redeemedAt),
            gt(coreAgentAuthorizations.expiresAt, now),
          ),
        )
        .returning();
      if (!row?.userId || !row.organizationId) return undefined;
      const { userId, organizationId } = row;
      const [member] = await tx
        .select({ role: members.role })
        .from(members)
        .where(and(eq(members.organizationId, organizationId), eq(members.userId, userId)));
      if (!canConnect(member?.role)) return undefined;
      const names = await tx
        .select({ name: coreAgentTokens.name })
        .from(coreAgentTokens)
        .where(
          and(
            eq(coreAgentTokens.organizationId, organizationId),
            eq(coreAgentTokens.userId, userId),
            isNull(coreAgentTokens.revokedAt),
          ),
        );
      const { token, hash, prefix } = newToken();
      const [stored] = await tx
        .insert(coreAgentTokens)
        .values({
          organizationId,
          userId,
          name: tokenNameOf(row, new Set(names.map((one) => one.name))),
          client: row.client,
          machine: row.machine,
          tokenHash: hash,
          tokenPrefix: prefix,
        })
        .returning({ id: coreAgentTokens.id });
      if (!stored) throw new Error("The token was not stored.");
      await tx
        .update(coreAgentAuthorizations)
        .set({ tokenId: stored.id })
        .where(eq(coreAgentAuthorizations.id, row.id));
      return token;
    });

  const granted = (c: Context, token: string) =>
    c.json({ access_token: token, token_type: "Bearer" }, 200, NO_STORE);

  app.post("/api/oauth/token", async (c) => {
    if (!(await within(c, "token"))) return tooMany(c);
    const fields = await fieldsOf(c);
    if (!targetsUs(fields.resource)) {
      return oauthError(c, "invalid_target", "Koklo serves its MCP door only.");
    }
    if (fields.grant_type === "authorization_code") {
      const code = fields.code ?? "";
      const [row] = code
        ? await db
            .select()
            .from(coreAgentAuthorizations)
            .where(eq(coreAgentAuthorizations.codeHash, hashToken(code)))
        : [];
      const valid =
        row &&
        row.clientId === fields.client_id &&
        row.redirectUri === fields.redirect_uri &&
        row.codeChallenge !== null &&
        pkceMatches(fields.code_verifier ?? "", row.codeChallenge);
      const token = valid ? await mint(row.id) : undefined;
      return token
        ? granted(c, token)
        : oauthError(c, "invalid_grant", "The code is unknown, used, expired or does not match.");
    }
    if (fields.grant_type === DEVICE_GRANT) {
      const deviceCode = fields.device_code ?? "";
      const [row] = deviceCode
        ? await db
            .select()
            .from(coreAgentAuthorizations)
            .where(eq(coreAgentAuthorizations.deviceCodeHash, hashToken(deviceCode)))
        : [];
      if (!row || row.clientId !== fields.client_id || row.redeemedAt) {
        return oauthError(c, "invalid_grant", "The device code is unknown or used.");
      }
      const now = new Date();
      if (row.state === "refused") return oauthError(c, "access_denied", "The person refused.");
      if (row.expiresAt <= now || row.state === "expired") {
        if (row.state === "pending") {
          await db
            .update(coreAgentAuthorizations)
            .set({ state: "expired" })
            .where(eq(coreAgentAuthorizations.id, row.id));
        }
        return oauthError(c, "expired_token", "Nobody answered within 10 minutes.");
      }
      if (row.state === "pending") {
        const early =
          row.polledAt && now.getTime() - row.polledAt.getTime() < DEVICE_INTERVAL_SECONDS * 1000;
        await db
          .update(coreAgentAuthorizations)
          .set({ polledAt: now })
          .where(eq(coreAgentAuthorizations.id, row.id));
        return early
          ? oauthError(c, "slow_down", `Poll every ${DEVICE_INTERVAL_SECONDS} seconds at most.`)
          : oauthError(c, "authorization_pending", "The person has not answered yet.");
      }
      const token = await mint(row.id);
      return token
        ? granted(c, token)
        : oauthError(c, "invalid_grant", "The person can no longer connect an agent.");
    }
    return oauthError(c, "unsupported_grant_type", "authorization_code or the device grant.");
  });

  return app;
}
