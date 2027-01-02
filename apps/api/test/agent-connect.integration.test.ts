import { createHash } from "node:crypto";
import { type AddressInfo, createServer } from "node:net";
import { serve } from "@hono/node-server";
import { agentsMessages } from "@koklo/agents";
import { coreAgentAuthorizations, coreAgentTokens, type Database } from "@koklo/db";
import { example, exampleMessages } from "@koklo/example";
import { productSpace } from "@koklo/kit";
import { auth, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, seedMember } from "./helpers.ts";

/**
 * Connecting an agent without copying a token (KO-910): the MCP SDK's own OAuth client finds Koklo's authorization
 * server from the door's 401, registers, sends Awa's browser to the consent, and gets a working token once she said
 * "Autoriser"; the device grant for an agent without a browser; a refusal, a lapse and the client side get nothing.
 */

let db: Database;
let pool: pg.Pool;
let base: string;
let stop: () => Promise<void>;
const clients: Client[] = [];
const people: Record<string, Actor> = {};
const byHeader = (request: Request) => people[request.headers.get("x-test-user") ?? ""];

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

const DOCUMENT_ID = "https://agent.example/oauth/client.json";

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  const { app } = harness(db, {
    as: byHeader,
    modules: loadModules([example]),
    messages: [exampleMessages, agentsMessages],
    publicUrl: base,
    fetchClientMetadata: async (url) =>
      url === DOCUMENT_ID
        ? {
            client_id: DOCUMENT_ID,
            client_name: "Cursor",
            redirect_uris: ["cursor://anysphere.cursor-retrieval/oauth/callback"],
          }
        : undefined,
  });
  const server = serve({ fetch: app.fetch, port });
  stop = () => new Promise((resolve) => server.close(() => resolve()));
  await world();
});

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close().catch(() => undefined);
  await stop();
});

afterAll(async () => {
  await pool?.end();
});

/** Agence Lune: Awa (Owner, Paris), Karim (Developer), Marie (Client). */
async function world() {
  await seedMember(db, { id: "awa", name: "Awa Diallo" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "karim", name: "Karim Haddad" }, { id: "lune", role: "dev" });
  await seedMember(db, { id: "marie", name: "Marie" }, { id: "lune", role: "client" });
  await defaultSpaceOf(db, "lune", productSpace, "awa");
  await grantLegacyRole(db, { organizationId: "lune", userId: "awa", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lune", userId: "karim", role: "dev" });
  for (const [id, role] of [
    ["awa", "owner"],
    ["karim", "dev"],
    ["marie", "client"],
  ] as const) {
    people[id] = {
      id,
      name: id,
      email: `${id}@example.com`,
      image: null,
      organizationId: "lune",
      role,
    };
  }
}

async function screen<T>(user: string, operation: string, input: unknown): Promise<T> {
  const response = await fetch(`${base}/rpc/${operation}`, {
    method: "POST",
    headers: {
      "x-test-user": user,
      "content-type": "application/json",
      "koklo-time-zone": "Europe/Paris",
      "accept-language": "fr",
    },
    body: JSON.stringify({ json: input }),
  });
  const body = (await response.json()) as { json: T };
  if (!response.ok) throw new Error(`${operation}: ${JSON.stringify(body)}`);
  return body.json;
}

/** A browser request of a person, without following redirects: where Koklo sends her. */
async function browse(user: string | null, url: string): Promise<URL> {
  const response = await fetch(url, {
    redirect: "manual",
    headers: {
      ...(user ? { "x-test-user": user } : {}),
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15",
    },
  });
  expect(response.status).toBe(302);
  return new URL(response.headers.get("location") ?? "");
}

const form = (fields: Record<string, string>) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(fields).toString(),
});

async function token(fields: Record<string, string>) {
  const response = await fetch(`${base}/api/oauth/token`, form(fields));
  return { status: response.status, body: (await response.json()) as Record<string, string> };
}

interface Requests {
  canConnect: boolean;
  requests: {
    id: string;
    flow: string;
    client: string;
    name: string;
    machine: string | null;
    place: string | null;
    state: string;
    tokenId: string | null;
  }[];
}

/** The MCP SDK's OAuth client, as Claude Code drives it, remembering what it is given in memory. */
function sdkProvider(name = "Claude Code") {
  const kept: {
    client?: OAuthClientInformationMixed;
    tokens?: OAuthTokens;
    verifier?: string;
    authorizationUrl?: URL;
  } = {};
  const provider: OAuthClientProvider = {
    redirectUrl: "http://localhost:53682/callback",
    clientMetadata: {
      client_name: name,
      redirect_uris: ["http://localhost:53682/callback"],
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    clientInformation: () => kept.client,
    saveClientInformation: (client) => {
      kept.client = client;
    },
    tokens: () => kept.tokens,
    saveTokens: (tokens) => {
      kept.tokens = tokens;
    },
    redirectToAuthorization: (url) => {
      kept.authorizationUrl = url;
    },
    saveCodeVerifier: (verifier) => {
      kept.verifier = verifier;
    },
    codeVerifier: () => kept.verifier ?? "",
  };
  return { provider, kept };
}

async function mcpClient(accessToken: string): Promise<Client> {
  const client = new Client({ name: "test-agent", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${accessToken}` } },
    }),
  );
  clients.push(client);
  return client;
}

/** Awa's agent asks, her browser lands on the consent page: the request's id. */
async function askWithSdk(name = "Claude Code") {
  const sdk = sdkProvider(name);
  expect(await auth(sdk.provider, { serverUrl: `${base}/mcp` })).toBe("REDIRECT");
  const authorizationUrl = sdk.kept.authorizationUrl;
  if (!authorizationUrl) throw new Error("no authorization URL");
  const landed = await browse("awa", authorizationUrl.toString());
  const at = landed.searchParams.get("at") ?? "";
  expect(landed.searchParams.get("w")).toBe("agents");
  const id = /^\/authorize\/([0-9a-f-]{36})$/.exec(at)?.[1];
  if (!id) throw new Error(`landed on ${landed}`);
  return { ...sdk, id };
}

describe("connecting an agent with the MCP authorization (KO-910)", () => {
  it("answers an agent without a token with where to find the authorization server", async () => {
    const response = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      `Bearer realm="koklo", resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`,
    );
    const resource = await (await fetch(`${base}/.well-known/oauth-protected-resource/mcp`)).json();
    expect(resource).toMatchObject({ resource: `${base}/mcp`, authorization_servers: [base] });
    const server = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
    expect(server).toMatchObject({
      issuer: base,
      code_challenge_methods_supported: ["S256"],
      client_id_metadata_document_supported: true,
      grant_types_supported: ["authorization_code", "urn:ietf:params:oauth:grant-type:device_code"],
    });
  });

  it("gives Claude Code a working token once Awa said Autoriser, and the token never shows", async () => {
    const { provider, kept, id } = await askWithSdk();
    const asked = await screen<Requests>("awa", "agents/authorizations", {});
    expect(asked.canConnect).toBe(true);
    expect(asked.requests).toEqual([
      expect.objectContaining({
        id,
        flow: "code",
        client: "claude-code",
        name: "Claude Code",
        machine: "Mac d’Awa",
        place: "Paris",
        state: "pending",
        tokenId: null,
      }),
    ]);
    // Karim does not see Awa's request, nor can he answer it.
    expect((await screen<Requests>("karim", "agents/authorizations", {})).requests).toEqual([]);
    await expect(screen("karim", "agents/authorize", { requestId: id })).rejects.toThrow(
      /agents\.error\.requestGone/,
    );
    // Before her answer, the browser stays on the consent page.
    expect(
      (await browse("awa", `${base}/api/oauth/continue?request=${id}`)).searchParams.get("at"),
    ).toBe(`/authorize/${id}`);
    await screen("awa", "agents/authorize", { requestId: id });
    // Only her browser gets the code back to the agent.
    const refused = await fetch(`${base}/api/oauth/continue?request=${id}`, {
      redirect: "manual",
      headers: { "x-test-user": "karim" },
    });
    expect(refused.status).toBe(404);
    const back = await browse("awa", `${base}/api/oauth/continue?request=${id}`);
    expect(`${back.origin}${back.pathname}`).toBe("http://localhost:53682/callback");
    expect(back.searchParams.get("iss")).toBe(base);
    const code = back.searchParams.get("code") ?? "";
    expect(await auth(provider, { serverUrl: `${base}/mcp`, authorizationCode: code })).toBe(
      "AUTHORIZED",
    );
    const accessToken = kept.tokens?.access_token ?? "";
    expect(accessToken).toMatch(/^koklo_pat_/);
    // The code works once.
    expect(
      await auth(sdkProvider().provider, {
        serverUrl: `${base}/mcp`,
        authorizationCode: code,
      }).catch((error: Error) => error.name),
    ).not.toBe("AUTHORIZED");
    const agent = await mcpClient(accessToken);
    const mine = await agent.callTool({ name: "agents_listTokens", arguments: {} });
    expect(mine.isError).toBeFalsy();
    const [stored] = await db.select().from(coreAgentTokens);
    expect(stored).toMatchObject({
      userId: "awa",
      organizationId: "lune",
      name: "Claude Code · Mac d’Awa",
      client: "claude-code",
      machine: "Mac d’Awa",
    });
    const connected = await screen<Requests>("awa", "agents/authorizations", {});
    expect(connected.requests[0]).toMatchObject({ state: "connected", tokenId: stored?.id });
    const shown = JSON.stringify([connected, await screen("awa", "agents/list", {})]);
    expect(shown).not.toContain(accessToken);
  });

  it("lets nobody approve from an agent, and gives nothing after Refuser or 10 minutes", async () => {
    const first = await askWithSdk();
    const mintedByHand = await screen<{ token: string }>("awa", "agents/createToken", {
      name: "X",
    });
    const agent = await mcpClient(mintedByHand.token);
    const denied = await agent.callTool({
      name: "agents_authorize",
      arguments: { requestId: first.id },
    });
    expect(JSON.stringify(denied.structuredContent)).toContain("kit.error.personOnly");
    await screen("awa", "agents/refuse", { requestId: first.id });
    const back = await browse("awa", `${base}/api/oauth/continue?request=${first.id}`);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("code")).toBeNull();

    const second = await askWithSdk();
    await db
      .update(coreAgentAuthorizations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(coreAgentAuthorizations.id, second.id));
    const lapsed = await screen<Requests>("awa", "agents/authorizations", {});
    expect(lapsed.requests.find((one) => one.id === second.id)?.state).toBe("expired");
    await expect(screen("awa", "agents/authorize", { requestId: second.id })).rejects.toThrow(
      /agents\.error\.requestGone/,
    );
    const tokens = await db.select().from(coreAgentTokens);
    expect(tokens.map((one) => one.name)).toEqual(["X"]);
  });

  it("refuses the client side, and a browser nobody is signed in on waits for whoever signs in there", async () => {
    const sdk = sdkProvider();
    await auth(sdk.provider, { serverUrl: `${base}/mcp` });
    const landed = await browse(null, sdk.kept.authorizationUrl?.toString() ?? "");
    const id = (landed.searchParams.get("at") ?? "").split("/")[2] ?? "";
    // Nobody else's list shows it; Marie, who signs in there, sees it but her role connects no agent.
    expect((await screen<Requests>("awa", "agents/authorizations", {})).requests).toEqual([]);
    const marie = await screen<Requests>("marie", "agents/authorizations", { requestId: id });
    expect(marie).toMatchObject({ canConnect: false, requests: [{ id, state: "pending" }] });
    await expect(screen("marie", "agents/authorize", { requestId: id })).rejects.toThrow(
      /agents\.error\.roleCannotConnect/,
    );
    // Karim, signed in there, lets it in: it becomes his.
    await screen("karim", "agents/authorize", { requestId: id });
    const back = await browse("karim", `${base}/api/oauth/continue?request=${id}`);
    expect(back.searchParams.get("code")).toBeTruthy();
  });

  it("refuses a web redirect, a plain PKCE and another resource", async () => {
    const register = (uris: string[]) =>
      fetch(`${base}/api/oauth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ client_name: "Phish", redirect_uris: uris }),
      });
    const web = await register(["https://evil.example/callback"]);
    expect(web.status).toBe(400);
    expect(await web.json()).toMatchObject({ error: "invalid_redirect_uri" });
    const ok = (await (await register(["http://127.0.0.1/cb"])).json()) as { client_id: string };
    const ask = (params: Record<string, string>) =>
      browse(
        "awa",
        `${base}/api/oauth/authorize?${new URLSearchParams({
          response_type: "code",
          client_id: ok.client_id,
          redirect_uri: "http://127.0.0.1:4567/cb",
          code_challenge: "a".repeat(43),
          code_challenge_method: "S256",
          state: "s1",
          ...params,
        })}`,
      );
    expect((await ask({ code_challenge_method: "plain" })).searchParams.get("error")).toBe(
      "invalid_request",
    );
    const other = await ask({ resource: "https://elsewhere.example/mcp" });
    expect(other.searchParams.get("error")).toBe("invalid_target");
    expect(other.searchParams.get("state")).toBe("s1");
    // A loopback port may change (RFC 8252); another address is refused here, never redirected to.
    expect((await ask({})).searchParams.get("w")).toBe("agents");
    const elsewhere = await fetch(
      `${base}/api/oauth/authorize?client_id=${ok.client_id}&redirect_uri=http://127.0.0.1/other`,
      { redirect: "manual" },
    );
    expect(elsewhere.status).toBe(400);
  });

  it("takes Cursor from its client ID metadata document", async () => {
    const challenge = createHash("sha256").update("v".repeat(43)).digest("base64url");
    const landed = await browse(
      "awa",
      `${base}/api/oauth/authorize?${new URLSearchParams({
        response_type: "code",
        client_id: DOCUMENT_ID,
        redirect_uri: "cursor://anysphere.cursor-retrieval/oauth/callback",
        code_challenge: challenge,
        code_challenge_method: "S256",
        resource: `${base}/mcp`,
      })}`,
    );
    const id = (landed.searchParams.get("at") ?? "").split("/")[2] ?? "";
    await screen("awa", "agents/authorize", { requestId: id });
    const back = await browse("awa", `${base}/api/oauth/continue?request=${id}`);
    const granted = await token({
      grant_type: "authorization_code",
      code: back.searchParams.get("code") ?? "",
      code_verifier: "v".repeat(43),
      client_id: DOCUMENT_ID,
      redirect_uri: "cursor://anysphere.cursor-retrieval/oauth/callback",
      resource: `${base}/mcp`,
    });
    expect(granted.status).toBe(200);
    const [stored] = await db.select().from(coreAgentTokens);
    expect(stored).toMatchObject({ client: "cursor", name: "Cursor · Mac d’Awa" });
  });

  it("gives an agent without a browser its token once Awa entered its code, and a second one is (2)", async () => {
    const device = async () => {
      const response = await fetch(
        `${base}/api/oauth/device`,
        form({ client_id: "koklo-cli", machine: "MacBook Pro d’Awa", time_zone: "Europe/Paris" }),
      );
      return (await response.json()) as {
        device_code: string;
        user_code: string;
        verification_uri_complete: string;
        interval: number;
      };
    };
    const poll = (deviceCode: string) =>
      token({
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        device_code: deviceCode,
        client_id: "koklo-cli",
      });
    const waitedLonger = () =>
      db.update(coreAgentAuthorizations).set({ polledAt: new Date(Date.now() - 10_000) });
    for (const expected of ["Koklo CLI · MacBook Pro d’Awa", "Koklo CLI · MacBook Pro d’Awa (2)"]) {
      const asked = await device();
      expect(asked.user_code).toMatch(/^[B-Z]{4}-[B-Z]{4}$/);
      expect(decodeURIComponent(asked.verification_uri_complete)).toContain(
        `at=/device/${asked.user_code}`,
      );
      expect((await poll(asked.device_code)).body.error).toBe("authorization_pending");
      expect((await poll(asked.device_code)).body.error).toBe("slow_down");
      // Nobody sees it before typing its code; typed loosely, it is found.
      expect(
        (await screen<Requests>("awa", "agents/authorizations", {})).requests.filter(
          (one) => one.state === "pending",
        ),
      ).toEqual([]);
      const typed = asked.user_code.toLowerCase().replace("-", " ");
      const found = await screen<Requests>("awa", "agents/authorizations", { userCode: typed });
      const request = found.requests.find((one) => one.state === "pending");
      expect(request).toMatchObject({
        flow: "device",
        machine: "MacBook Pro d’Awa",
        place: "Paris",
      });
      await expect(screen("awa", "agents/authorize", { requestId: request?.id })).rejects.toThrow(
        /requestGone/,
      );
      await screen("awa", "agents/authorize", { requestId: request?.id, userCode: typed });
      await waitedLonger();
      const granted = await poll(asked.device_code);
      expect(granted.status).toBe(200);
      expect(granted.body.access_token).toMatch(/^koklo_pat_/);
      expect((await poll(asked.device_code)).body.error).toBe("invalid_grant");
      const names = (await db.select().from(coreAgentTokens)).map((one) => one.name);
      expect(names).toContain(expected);
    }
  });

  it("tells a device agent when it was refused or nobody answered", async () => {
    const response = await fetch(`${base}/api/oauth/device`, form({ client_id: "koklo-cli" }));
    const asked = (await response.json()) as { device_code: string; user_code: string };
    const found = await screen<Requests>("awa", "agents/authorizations", {
      userCode: asked.user_code,
    });
    const id = found.requests[0]?.id;
    await screen("awa", "agents/refuse", { requestId: id, userCode: asked.user_code });
    const poll = () =>
      token({
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        device_code: asked.device_code,
        client_id: "koklo-cli",
      });
    expect((await poll()).body.error).toBe("access_denied");
    const late = await (
      await fetch(`${base}/api/oauth/device`, form({ client_id: "koklo-cli" }))
    ).json();
    await db
      .update(coreAgentAuthorizations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(coreAgentAuthorizations.state, "pending"));
    const expired = await token({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: (late as { device_code: string }).device_code,
      client_id: "koklo-cli",
    });
    expect(expired.body.error).toBe("expired_token");
    expect(await db.select().from(coreAgentTokens)).toEqual([]);
  });
});
