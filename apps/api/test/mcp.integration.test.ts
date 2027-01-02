import { type AddressInfo, createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { agentsMessages } from "@koklo/agents";
import {
  coreActivity,
  coreAgentConfirmations,
  coreAgentConversations,
  coreAgentMessages,
  coreAgentTokens,
  coreEvents,
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  type Database,
  invitations,
  members,
  organizations,
  projectCreations,
  projects,
  sessions,
  users,
} from "@koklo/db";
import { notifyPerson } from "@koklo/events";
import { example, exampleMessages } from "@koklo/example";
import {
  authorMessage,
  clientSpace,
  createTranslator,
  kitMessages,
  productSpace,
} from "@koklo/kit";
import { simulatedConversationModel } from "@koklo/llm/testing";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import { and, asc, desc, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { loadModules } from "../src/modules.ts";
import { createSpace, defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { startTelemetry } from "../src/telemetry.ts";
import { freshDatabase, harness, seedMember } from "./helpers.ts";

let db: Database;
let pool: pg.Pool;
let base: string;
/** The projects handed to the worker to create their repository, in order (KO-106). */
let creations: string[];
let stop: () => Promise<void>;
const clients: Client[] = [];

/** The screen's identity per `x-test-user` header; agents use their tokens. */
const people: Record<string, Actor> = {};
const byHeader = (request: Request) => people[request.headers.get("x-test-user") ?? ""];

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  const { app, creations: queued } = harness(db, {
    as: byHeader,
    modules: loadModules([example]),
    messages: [exampleMessages, agentsMessages],
    conversationModel: () => simulatedConversationModel(),
  });
  const port = await freePort();
  const server = serve({ fetch: app.fetch, port });
  base = `http://127.0.0.1:${port}`;
  creations = queued;
  stop = () => new Promise((resolve) => server.close(() => resolve()));
});

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close().catch(() => undefined);
  await stop();
});

afterAll(async () => {
  await pool?.end();
});

/**
 * Agence Lune (KO-016's cast): Awa (Owner), Léa (Designer), Marie (Client of Salon Lumière's space, with which the
 * site is shared). The example module is enabled in both spaces.
 */
async function world() {
  await seedMember(db, { id: "awa", name: "Awa" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "designer" });
  await seedMember(db, { id: "marie", name: "Marie" }, { id: "lune", role: "client" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "awa");
  const salon = await createSpace(db, { organizationId: "lune", template: clientSpace });
  await grantLegacyRole(db, { organizationId: "lune", userId: "awa", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lune", userId: "lea", role: "designer" });
  await db.insert(coreRoleGrants).values({
    organizationId: "lune",
    userId: "marie",
    scope: "space",
    scopeId: salon.id,
    role: "client",
  });
  await db.insert(coreSpaceModules).values(
    [product, salon].map((space) => ({
      spaceId: space.id,
      moduleId: "example",
      organizationId: "lune",
    })),
  );
  const [site] = await db
    .insert(projects)
    .values({
      organizationId: "lune",
      spaceId: product.id,
      name: "site-salon",
      repoOwner: "lune",
      repoName: "site-salon",
    })
    .returning();
  if (!site) throw new Error("project");
  await db.insert(coreShares).values({
    organizationId: "lune",
    resourceKind: "project",
    resourceId: site.id,
    fromSpaceId: product.id,
    toSpaceId: salon.id,
  });
  for (const id of ["awa", "lea", "marie"]) {
    people[id] = {
      id,
      name: id,
      email: `${id}@example.com`,
      image: null,
      organizationId: "lune",
      role: null,
    };
  }
  return { product, salon, site };
}

/** A call on the screen door, as the person signed in to Koklo. */
async function screen<T>(user: string, operation: string, input: unknown): Promise<T> {
  const response = await fetch(`${base}/rpc/${operation}`, {
    method: "POST",
    headers: { "x-test-user": user, "content-type": "application/json" },
    body: JSON.stringify({ json: input }),
  });
  const body = (await response.json()) as { json: T };
  if (!response.ok) throw new Error(`${operation}: ${JSON.stringify(body)}`);
  return body.json;
}

async function tokenOf(user: string, input: { name?: string; spaceId?: string } = {}) {
  return screen<{ id: string; token: string }>(user, "agents/createToken", {
    name: input.name ?? `${user}'s agent`,
    ...(input.spaceId ? { spaceId: input.spaceId } : {}),
  });
}

/** The official SDK client, on streamable HTTP, as Claude Code or Cursor would connect. */
async function agent(token: string): Promise<Client> {
  const client = new Client({ name: "test-agent", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  clients.push(client);
  return client;
}

const call = async (client: Client, name: string, args: Record<string, unknown>) =>
  (await client.callTool({ name, arguments: args })) as CallToolResult;

const textOf = (result: CallToolResult) =>
  result.content.map((part) => (part.type === "text" ? part.text : "")).join("\n");

/** What the SDK client throws when `/mcp` refuses the token: HTTP 401 with a JSON-RPC error. */
const authenticationError = {
  code: 401,
  message: expect.stringContaining(
    "Authentication failed: the agent token is missing, unknown or revoked.",
  ),
};

const translator = createTranslator([kitMessages, exampleMessages]);

describe("the MCP door (KO-004)", () => {
  it("gives Léa's agent the same tools as everyone's, with summaries and input schemas", async () => {
    await world();
    const tools = async (user: string) =>
      (await (await agent((await tokenOf(user)).token)).listTools()).tools;

    const lea = await tools("lea");
    expect(await tools("awa")).toEqual(lea);
    expect(await tools("marie")).toEqual(lea);
    expect(lea.map((tool) => tool.name)).toEqual([
      "example_hello",
      "example_wave",
      "example_seal",
      // Minting a token and answering for the person are human-only (KO-911): no MCP tool.
      "agents_listTokens",
      "agents_revokeToken",
      "agents_list",
      "agents_authorizations",
      "agents_get",
      "agents_actions",
      "agents_rights",
      "agents_pause",
      "agents_resume",
      "agents_listConfirmations",
      "koklo_listConversations",
      "koklo_listMessages",
      "koklo_openTurn",
      "koklo_ask",
      "koklo_suggest",
      "koklo_runSuggestion",
      "notifications_list",
      "notifications_markRead",
      "notifications_markAllRead",
      "activity_list",
      "search_query",
      "account_setPreferences",
      "organization_setDefaults",
      "team_setActiveOrganization",
      "team_checkSlug",
      "team_createOrganization",
      "team_summary",
      "team_members",
      "team_roles",
      "team_changeRole",
      "team_removeMember",
      "team_acceptInvitation",
      "team_declineInvitation",
      "team_invite",
      "team_resendInvitation",
      "team_cancelInvitation",
      "team_proposeInvitations",
      "project-info_inviteClient",
      "project-info_cancelClientInvitation",
      "project-info_removeClient",
      "me_get",
      "projects_list",
      "projects_get",
      "projects_update",
      "sync_status",
      "sync_retry",
      "conflicts_list",
      "conflicts_resolve",
      "desktop_get",
      "projects_create",
      "projects_creationStatus",
      "projects_retryCreation",
      "projects_setContentLanguage",
      "projects_people",
      "agent_monthlyUsage",
      "account_exportData",
      "account_erase",
      "organization_export",
      "functional_listEntities",
      "functional_createEntity",
      "functional_updateEntity",
      "functional_deleteEntity",
      "settings_listAiKeys",
      "settings_verifyAiKey",
      "settings_setAiKey",
      "settings_removeAiKey",
      "settings_getGithub",
      "settings_startGithubInstall",
      "settings_listGithubRepos",
    ]);
    expect(lea[0]).toMatchObject({
      name: "example_hello",
      description: example.operations[0].summary,
      inputSchema: {
        type: "object",
        properties: { projectId: { type: "string", format: "uuid" }, name: { type: "string" } },
        required: ["projectId", "name"],
      },
      annotations: { readOnlyHint: true, destructiveHint: false },
    });
    expect(lea.find((tool) => tool.name === "example_seal")?.annotations).toMatchObject({
      destructiveHint: true,
    });
  });

  it("answers Léa's agent that sealing belongs to the owner and admins, and runs nothing", async () => {
    const { site } = await world();
    const lea = await agent((await tokenOf("lea")).token);

    const refused = await call(lea, "example_seal", { projectId: site.id, name: "Léa" });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toEqual({
      error: {
        code: "FORBIDDEN",
        key: "kit.error.permissionHeldBy",
        params: { permission: "project.manage", roles: "Owner and Admin" },
      },
    });
    expect(textOf(refused)).toContain("belongs to: Owner and Admin.");
    expect(
      await db.select().from(coreActivity).where(eq(coreActivity.operationId, "example.seal")),
    ).toEqual([]);
    expect(await db.select().from(coreAgentConfirmations)).toEqual([]);
  });

  it("logs a write with the person, through their agent", async () => {
    const { site } = await world();
    const { id: tokenId, token } = await tokenOf("lea");
    const lea = await agent(token);

    const result = await call(lea, "example_wave", { projectId: site.id, name: "Léa" });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({ waved: true });
    const waves = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "example.wave"));
    expect(waves).toMatchObject([
      { userId: "lea", actorKind: "agent", actorId: tokenId, door: "mcp", projectId: site.id },
    ]);
    const [entry] = waves;
    if (!entry) throw new Error("no entry");
    const author = authorMessage(
      { kind: "agent", userId: "lea", agentId: tokenId },
      entry.door,
      "Léa",
    );
    expect(translator.forLocale("en")(author)).toBe("Léa, through their agent");
    expect(translator.forLocale("fr")(author)).toBe("Léa, via son agent");
    expect(translator.forLocale("en")({ key: entry.messageKey, params: entry.messageParams })).toBe(
      "Léa waved",
    );
  });

  it("refuses a revoked token, an unknown one, and a person who left the organization", async () => {
    const { site } = await world();
    const { id, token } = await tokenOf("lea");
    const lea = await agent(token);
    expect(
      (await call(lea, "example_hello", { projectId: site.id, name: "Léa" })).isError,
    ).toBeFalsy();

    await screen("lea", "agents/revokeToken", { tokenId: id });
    await expect(
      call(lea, "example_hello", { projectId: site.id, name: "Léa" }),
    ).rejects.toMatchObject(authenticationError);
    await expect(agent("koklo_pat_unknown")).rejects.toMatchObject(authenticationError);
    const missing = await fetch(`${base}/mcp`, { method: "POST", body: "{}" });
    expect(missing.status).toBe(401);

    const marie = await tokenOf("marie");
    await db.delete(members).where(eq(members.userId, "marie"));
    await expect(agent(marie.token)).rejects.toMatchObject(authenticationError);
  });

  it("lists a person's tokens without the tokens, and lets an agent revoke but never create one", async () => {
    await world();
    const { id, token } = await tokenOf("lea", { name: "Claude Code" });
    const lea = await agent(token);

    const listed = await call(lea, "agents_listTokens", {});
    expect(JSON.parse(textOf(listed))).toEqual([
      expect.objectContaining({
        id,
        name: "Claude Code",
        prefix: token.slice(0, 14),
        revokedAt: null,
      }),
    ]);
    expect(textOf(listed)).not.toContain(token);
    const [stored] = await db.select().from(coreAgentTokens);
    expect(stored?.tokenHash).not.toContain(token.slice(10));
    expect(stored?.lastUsedAt).toBeInstanceOf(Date);

    const minted = await call(lea, "agents_createToken", { name: "Another" });
    expect(minted.structuredContent).toMatchObject({ error: { key: "kit.error.humanOnly" } });
    expect(await db.select().from(coreAgentTokens)).toHaveLength(1);

    // Unplugging cannot be undone (KO-909): the agent asks its person first, then revokes its own token.
    const asked = await call(lea, "agents_revokeToken", { tokenId: id });
    expect(asked.isError).toBeFalsy();
    const [confirmation] = await db.select().from(coreAgentConfirmations);
    if (!confirmation) throw new Error("no confirmation");
    await screen("lea", "agents/approveConfirmation", { confirmationId: confirmation.id });
    expect((await call(lea, "agents_revokeToken", { tokenId: id })).isError).toBeFalsy();
    await expect(lea.listTools()).rejects.toMatchObject(authenticationError);
  });

  it("checks an address over MCP, and refuses to create a second organization for a person who has one (KO-103)", async () => {
    await world();
    const awa = await agent((await tokenOf("awa")).token);
    const taken = await call(awa, "team_checkSlug", { slug: "lune" });
    expect(taken.structuredContent).toMatchObject({ slug: "lune", status: "taken" });
    const free = await call(awa, "team_checkSlug", { slug: "atelier-lumiere" });
    expect(free.structuredContent).toMatchObject({ status: "free", suggestion: null });
    const refused = await call(awa, "team_createOrganization", {
      name: "Another",
      slug: "another",
    });
    expect(refused.structuredContent).toMatchObject({
      error: { key: "kit.error.alreadyInOrganization" },
    });
  });

  it("reads the organization's desktop over MCP, within the person's permissions (KO-105)", async () => {
    const { site } = await world();
    const awa = await agent((await tokenOf("awa")).token);
    const lea = await agent((await tokenOf("lea")).token);
    const marie = await agent((await tokenOf("marie")).token);

    const listed = await call(awa, "projects_list", {});
    // An array answer comes as the text of the result.
    expect(JSON.parse(textOf(listed))).toMatchObject([{ id: site.id, name: "site-salon" }]);
    const summary = await call(awa, "team_summary", {});
    expect(summary.structuredContent).toMatchObject({
      count: 2,
      people: [
        { id: "awa", role: "owner" },
        { id: "lea", role: "designer" },
      ],
      clients: [{ id: "marie", role: "client" }],
      clientCount: 1,
    });
    // The same as the screen door gives.
    expect(await screen("awa", "team/summary", {})).toEqual(summary.structuredContent);
    const usage = await call(awa, "agent_monthlyUsage", {});
    expect(usage.structuredContent).toMatchObject({ tokens: 0, calls: 0, keyProvider: null });
    // A designer's agent has the designer's permissions: the team, not the key's usage; a client's, neither.
    expect((await call(lea, "team_summary", {})).structuredContent).toMatchObject({ count: 2 });
    expect((await call(lea, "agent_monthlyUsage", {})).structuredContent).toMatchObject({
      error: { key: "kit.error.permissionHeldBy" },
    });
    expect((await call(marie, "team_summary", {})).structuredContent).toMatchObject({
      error: { key: "kit.error.permissionHeldBy", params: { permission: "team.members" } },
    });
  });

  it("creates a project over MCP like the screen does, within her permissions, and follows its creation (KO-106)", async () => {
    const { product } = await world();
    const awa = await agent((await tokenOf("awa")).token);

    const created = await call(awa, "projects_create", {
      name: "Portail de réservation",
      description: "Un portail où les clientes réservent un créneau.",
      client: { name: "Marie Lefèvre", email: "Marie@Salon-Lumiere.fr" },
    });
    expect(created.isError).toBeFalsy();
    const project = created.structuredContent as { id: string; contentLocale: string };
    expect(project).toMatchObject({
      name: "Portail de réservation",
      repoOwner: "lune",
      repoName: "portail-de-reservation",
      branch: "main",
      description: "Un portail où les clientes réservent un créneau.",
    });
    // The project belongs to the Product space, and the worker was handed it: no GitHub call in the request.
    const [row] = await db.select().from(projects).where(eq(projects.id, project.id));
    expect(row?.spaceId).toBe(product.id);
    expect(creations).toEqual([project.id]);

    // The creation is followed over the same door, and the screen door gives the same answer.
    const status = await call(awa, "projects_creationStatus", { projectId: project.id });
    expect(status.structuredContent).toMatchObject({
      state: "running",
      mode: "create",
      steps: [
        { id: "project", state: "done" },
        { id: "repository", state: "waiting" },
        { id: "spec", state: "waiting" },
        { id: "client", state: "waiting" },
      ],
      client: { name: "Marie Lefèvre", email: "marie@salon-lumiere.fr" },
    });
    expect(await screen("awa", "projects/creationStatus", { projectId: project.id })).toEqual(
      status.structuredContent,
    );

    // Nothing to retry while nothing failed; once a step failed, the retry hands the project to the worker again.
    expect(
      (await call(awa, "projects_retryCreation", { projectId: project.id })).structuredContent,
    ).toEqual({
      queued: false,
    });
    await db
      .update(projectCreations)
      .set({ repository: "failed", failure: "unavailable" })
      .where(eq(projectCreations.projectId, project.id));
    expect(
      (await call(awa, "projects_creationStatus", { projectId: project.id })).structuredContent,
    ).toMatchObject({ state: "failed", failure: { step: "repository", code: "unavailable" } });
    expect(
      (await screen("awa", "projects/retryCreation", { projectId: project.id })) as {
        queued: boolean;
      },
    ).toEqual({ queued: true });
    expect(creations).toEqual([project.id, project.id]);
    expect(
      (await call(awa, "projects_creationStatus", { projectId: project.id })).structuredContent,
    ).toMatchObject({ state: "running", failure: null });
    expect(
      await db
        .select()
        .from(coreActivity)
        .where(eq(coreActivity.operationId, "projects.retryCreation")),
    ).toHaveLength(2);
  });

  it("gives a new project the organization's language, and a local agent can change it (KO-106)", async () => {
    await world();
    await db.update(organizations).set({ defaultLocale: "fr" }).where(eq(organizations.id, "lune"));
    const awa = await agent((await tokenOf("awa")).token);
    const lea = await agent((await tokenOf("lea")).token);
    const created = (await call(awa, "projects_create", { name: "Vitrine" })).structuredContent as {
      id: string;
      contentLocale: string;
    };
    expect(created.contentLocale).toBe("fr");

    const changed = await call(awa, "projects_setContentLanguage", {
      projectId: created.id,
      locale: "en-gb",
    });
    expect(changed.structuredContent).toMatchObject({ contentLocale: "en-GB" });
    const [row] = await db.select().from(projects).where(eq(projects.id, created.id));
    expect(row?.contentLocale).toBe("en-GB");
    // The interface language of anyone is untouched, and a language Koklo does not write is refused.
    expect(
      (await call(awa, "projects_setContentLanguage", { projectId: created.id, locale: "xx" }))
        .isError,
    ).toBe(true);
    // A designer neither creates a project nor changes its language.
    expect((await call(lea, "projects_create", { name: "Autre" })).structuredContent).toMatchObject(
      { error: { key: "kit.error.permissionHeldBy", params: { permission: "projects.create" } } },
    );
    expect(
      (await call(lea, "projects_setContentLanguage", { projectId: created.id, locale: "fr" }))
        .structuredContent,
    ).toMatchObject({ error: { key: "kit.error.permissionHeldBy" } });
  });

  it("keeps the agency's own state from a Client's agent, and cuts her desktop down to the token's space (KO-306)", async () => {
    const { product, salon, site } = await world();
    // Marie is also a Client of a second company's space, with which a second project is shared.
    const other = await createSpace(db, { organizationId: "lune", template: clientSpace });
    await db.insert(coreRoleGrants).values({
      organizationId: "lune",
      userId: "marie",
      scope: "space",
      scopeId: other.id,
      role: "client",
    });
    const [second] = await db
      .insert(projects)
      .values({
        organizationId: "lune",
        spaceId: product.id,
        name: "boutique",
        repoOwner: "lune",
        repoName: "boutique",
      })
      .returning();
    if (!second) throw new Error("project");
    await db.insert(coreShares).values({
      organizationId: "lune",
      resourceKind: "project",
      resourceId: second.id,
      fromSpaceId: product.id,
      toSpaceId: other.id,
    });
    const marie = await agent((await tokenOf("marie")).token);
    const everything = (await call(marie, "desktop_get", {})).structuredContent as {
      kind: string;
      spaces: { id: string }[];
      projects: { id: string; spaceId: string }[];
    };
    expect(everything.kind).toBe("client");
    expect(everything.spaces.map((space) => space.id).sort()).toEqual([salon.id, other.id].sort());
    expect(everything.projects.map((project) => [project.id, project.spaceId]).sort()).toEqual(
      [
        [site.id, salon.id],
        [second.id, other.id],
      ].sort(),
    );
    // A token limited to one space reaches that space and its project only.
    const limited = await agent((await tokenOf("marie", { spaceId: salon.id })).token);
    const cut = (await call(limited, "desktop_get", {})).structuredContent as typeof everything;
    expect(cut.spaces.map((space) => space.id)).toEqual([salon.id]);
    expect(cut.projects.map((project) => project.id)).toEqual([site.id]);
    // The agency's sync state, conflicts and activity log are not hers, through any tool.
    for (const [tool, permission] of [
      ["sync_status", "team.members"],
      ["conflicts_list", "team.members"],
      ["activity_list", "team.members"],
    ] as const) {
      expect((await call(marie, tool, { projectId: site.id })).structuredContent).toMatchObject({
        error: { key: "kit.error.permissionHeldBy", params: { permission } },
      });
    }
  });

  it("refuses a Client's agent and a token limited to a space where projects are created, and validates every input (KO-106)", async () => {
    const { site, product, salon } = await world();
    const marie = await agent((await tokenOf("marie")).token);
    const inProduct = await agent((await tokenOf("awa", { spaceId: product.id })).token);
    const inSalon = await agent((await tokenOf("awa", { spaceId: salon.id })).token);
    const awa = await agent((await tokenOf("awa")).token);

    // The client side creates nothing and follows no creation; her agent has her permissions, never more.
    expect((await call(marie, "projects_create", { name: "X" })).structuredContent).toMatchObject({
      error: { key: "kit.error.permissionHeldBy", params: { permission: "projects.create" } },
    });
    expect(
      (await call(marie, "projects_creationStatus", { projectId: site.id })).structuredContent,
    ).toMatchObject({
      error: { key: "kit.error.permissionHeldBy", params: { permission: "project.manage" } },
    });
    expect(
      (await call(marie, "projects_people", { projectId: site.id })).structuredContent,
    ).toMatchObject({
      error: { key: "kit.error.permissionHeldBy", params: { permission: "team.members" } },
    });
    // Creating a project is an organization's act: a token limited to one space, even the Product space, is refused.
    for (const limited of [inProduct, inSalon]) {
      expect(
        (await call(limited, "projects_create", { name: "X" })).structuredContent,
      ).toMatchObject({
        error: { key: "kit.error.outsideTokenSpace" },
      });
    }
    expect(creations).toEqual([]);

    // Every input is checked on the server, whatever the door: nothing reaches the database or the queue.
    const invalid: Record<string, unknown>[] = [
      { name: "" },
      { name: "x".repeat(101) },
      { name: "Deux\u0007lignes" },
      { name: "A", description: "x".repeat(501) },
      { name: "A", client: { name: "Marie", email: "not-an-address" } },
      { name: "A", repository: { mode: "link", repoOwner: "..", repoName: "x" } },
      { name: "A", repository: { mode: "link", repoOwner: "lune", repoName: "a/b" } },
      {
        name: "A",
        repository: { mode: "link", repoOwner: "lune", repoName: "x", specPath: "../up" },
      },
      { name: "A", repository: { mode: "clone" } },
    ];
    for (const input of invalid) {
      expect((await call(awa, "projects_create", input)).isError, JSON.stringify(input)).toBe(true);
    }
    expect(creations).toEqual([]);
    expect(await db.select().from(projects)).toHaveLength(1);
    // A repository already used by another project is not used twice.
    expect(
      (
        await call(awa, "projects_create", {
          name: "Copie",
          repository: { mode: "link", repoOwner: "LUNE", repoName: "Site-Salon" },
        })
      ).structuredContent,
    ).toMatchObject({ error: { key: "kit.error.repositoryAlreadyLinked" } });
  });

  it("lists a project's people for the agency and tells the client named at creation (KO-106)", async () => {
    const { site } = await world();
    const awa = await agent((await tokenOf("awa")).token);
    const lea = await agent((await tokenOf("lea")).token);
    const created = (
      await call(awa, "projects_create", {
        name: "Portail",
        client: { name: "Marie Lefèvre", email: "marie@salon-lumiere.fr" },
      })
    ).structuredContent as { id: string };
    const people = await call(lea, "projects_people", { projectId: created.id });
    expect(people.structuredContent).toEqual({
      agency: [
        { id: "awa", name: "Awa", role: "owner" },
        { id: "lea", name: "Léa", role: "designer" },
      ],
      clients: [
        {
          name: "Marie Lefèvre",
          email: "marie@salon-lumiere.fr",
          state: "noted",
          at: null,
          company: null,
          role: null,
          invitationId: null,
        },
      ],
    });
    expect(await screen("lea", "projects/people", { projectId: created.id })).toEqual(
      people.structuredContent,
    );
    // A project shared with a Client space counts that space's members on the client side, as arrived.
    const shared = await call(lea, "projects_people", { projectId: site.id });
    expect(shared.structuredContent).toMatchObject({
      clients: [{ name: "Marie", email: "marie@example.com", state: "joined" }],
    });
  });

  it("lists the team only to the spaces a token reaches, and gives it no way to manage (KO-301)", async () => {
    const { product, salon } = await world();
    await db.insert(invitations).values({
      id: "i1",
      organizationId: "lune",
      email: "karim@example.com",
      role: "dev",
      status: "pending",
      expiresAt: new Date(Date.now() + 86_400_000),
      inviterId: "awa",
    });
    const names = (result: { structuredContent?: unknown }) =>
      (result.structuredContent as { members: { id: string }[] }).members.map((who) => who.id);
    const awa = await agent((await tokenOf("awa")).token);
    const inProduct = await agent((await tokenOf("awa", { spaceId: product.id })).token);
    const inSalon = await agent((await tokenOf("awa", { spaceId: salon.id })).token);
    const all = await call(awa, "team_members", {});
    expect(names(all)).toEqual(["awa", "lea"]);
    expect(all.structuredContent).toMatchObject({
      canManage: true,
      invitations: [{ email: "karim@example.com" }],
    });
    // Léa works in the Product space only: a token limited to the Salon does not show her.
    const product_ = await call(inProduct, "team_members", {});
    expect(names(product_)).toEqual(["awa", "lea"]);
    expect(product_.structuredContent).toMatchObject({ canManage: false, invitations: [] });
    const salon_ = await call(inSalon, "team_members", {});
    expect(names(salon_)).toEqual(["awa"]);
    expect(salon_.structuredContent).toMatchObject({ canManage: false, invitations: [] });
  });

  it("invites through a whole-organization token only, and only once the person confirmed (KO-302)", async () => {
    const { product } = await world();
    const awa = await agent((await tokenOf("awa")).token);
    const inProduct = await agent((await tokenOf("awa", { spaceId: product.id })).token);
    const invitation = { invitations: [{ email: "karim@example.com", role: "dev" }] };
    // Sending an email that grants access is irreversible: the agent asks, the person confirms on the screen.
    const asked = await call(awa, "team_invite", invitation);
    expect(asked.structuredContent).toMatchObject({ confirmation: { status: "pending" } });
    expect(await db.select().from(invitations)).toEqual([]);
    const { confirmation } = asked.structuredContent as { confirmation: { id: string } };
    await screen("awa", "agents/approveConfirmation", { confirmationId: confirmation.id });
    const allowed = await call(awa, "team_invite", invitation);
    expect(allowed.isError).toBeFalsy();
    expect(await db.select().from(invitations)).toHaveLength(1);

    // A token limited to a space manages nothing of the organization, confirmed or not.
    const limited = await call(inProduct, "team_invite", {
      invitations: [{ email: "nadia@example.com", role: "dev" }],
    });
    if (!limited.isError) {
      const { confirmation: pending } = limited.structuredContent as {
        confirmation: { id: string };
      };
      await screen("awa", "agents/approveConfirmation", { confirmationId: pending.id });
    }
    const retried = await call(inProduct, "team_invite", {
      invitations: [{ email: "nadia@example.com", role: "dev" }],
    });
    expect(retried.isError).toBe(true);
    expect(await db.select().from(invitations)).toHaveLength(1);
  });

  it("invites a client to a project only once the person confirmed, and never from a token limited to a space (KO-304)", async () => {
    const { product, site } = await world();
    const awa = await agent((await tokenOf("awa")).token);
    const inProduct = await agent((await tokenOf("awa", { spaceId: product.id })).token);
    const invitation = {
      projectId: site.id,
      name: "Paul Roy",
      email: "paul@salon-lumiere.fr",
      company: "Salon Lumière",
      role: "business",
    };
    // An email that gives access to a project is irreversible: the agent asks, the person confirms on the screen.
    const asked = await call(awa, "project-info_inviteClient", invitation);
    expect(asked.structuredContent).toMatchObject({ confirmation: { status: "pending" } });
    expect(await db.select().from(invitations)).toEqual([]);
    const { confirmation } = asked.structuredContent as { confirmation: { id: string } };
    await screen("awa", "agents/approveConfirmation", { confirmationId: confirmation.id });
    // The confirmation covers this very call: another person's address is another call, asked again.
    const other = await call(awa, "project-info_inviteClient", {
      ...invitation,
      email: "lea@salon-lumiere.fr",
    });
    expect(other.structuredContent).toMatchObject({ confirmation: { status: "pending" } });
    expect((await call(awa, "project-info_inviteClient", invitation)).isError).toBeFalsy();
    expect(await db.select().from(invitations)).toHaveLength(1);

    // A token limited to a space makes no Client space and shares nothing, confirmed or not.
    const limited = { ...invitation, email: "nadia@salon-lumiere.fr" };
    const first = await call(inProduct, "project-info_inviteClient", limited);
    if (!first.isError) {
      const { confirmation: pending } = first.structuredContent as { confirmation: { id: string } };
      await screen("awa", "agents/approveConfirmation", { confirmationId: pending.id });
    }
    expect((await call(inProduct, "project-info_inviteClient", limited)).isError).toBe(true);
    expect(await db.select().from(invitations)).toHaveLength(1);
  });

  it("keeps resending, canceling and proposing invitations from a token limited to a space (KO-302)", async () => {
    const { product } = await world();
    const awa = await agent((await tokenOf("awa")).token);
    const inProduct = await agent((await tokenOf("awa", { spaceId: product.id })).token);
    const input = { invitations: [{ email: "karim@example.com", role: "dev" }] };
    const asked = await call(awa, "team_invite", input);
    const { confirmation } = asked.structuredContent as { confirmation: { id: string } };
    await screen("awa", "agents/approveConfirmation", { confirmationId: confirmation.id });
    await call(awa, "team_invite", input);
    const [row] = await db.select().from(invitations);
    const before = JSON.stringify(row);
    const resend = { invitationId: row?.id ?? "" };

    // Resending asks for a confirmation too, and a limited token is refused once it is given.
    const resendAsked = await call(inProduct, "team_resendInvitation", resend);
    if (!resendAsked.isError) {
      const { confirmation: pending } = resendAsked.structuredContent as {
        confirmation: { id: string };
      };
      await screen("awa", "agents/approveConfirmation", { confirmationId: pending.id });
    }
    expect((await call(inProduct, "team_resendInvitation", resend)).isError).toBe(true);
    expect((await call(inProduct, "team_cancelInvitation", resend)).isError).toBe(true);
    expect(
      (await call(inProduct, "team_proposeInvitations", { request: "invite Léa" })).isError,
    ).toBe(true);
    expect(JSON.stringify((await db.select().from(invitations))[0])).toBe(before);
  });

  it("opens a project for every role that sees it and changes its name and sentence for its managers only (KO-107)", async () => {
    const { site, product, salon } = await world();
    const awa = await agent((await tokenOf("awa")).token);
    const lea = await agent((await tokenOf("lea")).token);
    const marie = await agent((await tokenOf("marie")).token);
    const inProduct = await agent((await tokenOf("awa", { spaceId: product.id })).token);
    const inSalon = await agent((await tokenOf("awa", { spaceId: salon.id })).token);

    // The agency sees the version and the stage; the client side sees neither, on any door.
    const opened = await call(awa, "projects_get", { projectId: site.id });
    expect(opened.structuredContent).toMatchObject({
      id: site.id,
      name: "site-salon",
      version: "0.1.0",
      stage: "idea",
      color: expect.stringMatching(/^#[0-9a-f]{6}$/),
    });
    expect((await call(lea, "projects_get", { projectId: site.id })).structuredContent).toEqual(
      opened.structuredContent,
    );
    expect(await screen("awa", "projects/get", { projectId: site.id })).toEqual(
      opened.structuredContent,
    );
    const seenByMarie = (await call(marie, "projects_get", { projectId: site.id }))
      .structuredContent;
    expect(seenByMarie).toMatchObject({ id: site.id, version: null, stage: null });
    expect(await screen("marie", "projects/get", { projectId: site.id })).toEqual(seenByMarie);
    expect(
      await screen<{ version: string | null; stage: string | null }[]>(
        "marie",
        "projects/list",
        {},
      ),
    ).toEqual([expect.objectContaining({ version: null, stage: null })]);
    expect(await screen("awa", "projects/list", {})).toEqual([opened.structuredContent]);

    // A token of the Product space reads it; one limited to another space does not reach it, and neither renames it.
    expect((await call(inProduct, "projects_get", { projectId: site.id })).isError).toBeFalsy();
    for (const tool of ["projects_get", "projects_update"]) {
      expect(
        (await call(inSalon, tool, { projectId: site.id, name: "X" })).structuredContent,
      ).toMatchObject({ error: { key: "kit.error.outsideTokenSpace" } });
    }
    // A project of another organization, or one that does not exist, is not found, and nothing of it changes.
    await seedMember(db, { id: "zoe", name: "Zoé" }, { id: "nord", role: "owner" });
    const nordSpace = await defaultSpaceOf(db, "nord", productSpace, "zoe");
    const [foreign] = await db
      .insert(projects)
      .values({
        organizationId: "nord",
        spaceId: nordSpace.id,
        name: "portail-nord",
        repoOwner: "nord",
        repoName: "portail-nord",
      })
      .returning();
    if (!foreign) throw new Error("project");
    for (const projectId of [foreign.id, crypto.randomUUID()]) {
      for (const [tool, extra] of [
        ["projects_get", {}],
        ["projects_update", { name: "Pris" }],
      ] as const) {
        expect(
          (await call(awa, tool, { projectId, ...extra })).structuredContent,
          `${tool} ${projectId}`,
        ).toMatchObject({ error: { key: "kit.error.notFound" } });
      }
    }
    const [untouched] = await db.select().from(projects).where(eq(projects.id, foreign.id));
    expect(untouched?.name).toBe("portail-nord");
    expect((await call(awa, "projects_get", { projectId: "nope" })).isError).toBe(true);

    // The idea published moves the stage, for the agency only.
    await db.insert(coreEvents).values({
      organizationId: "lune",
      projectId: site.id,
      actorKind: "person",
      userId: "awa",
      name: "idea.published",
      payload: {},
    });
    expect(
      (await call(lea, "projects_get", { projectId: site.id })).structuredContent,
    ).toMatchObject({
      stage: "framing",
    });
    expect(
      (await call(marie, "projects_get", { projectId: site.id })).structuredContent,
    ).toMatchObject({ stage: null });

    // Owner and Admin rename and write the sentence; the same call on the screen and over MCP.
    const renamed = await call(awa, "projects_update", {
      projectId: site.id,
      name: "  Salon \n Lumière ",
      description: "Un site pour réserver",
    });
    expect(renamed.structuredContent).toMatchObject({
      name: "Salon Lumière",
      description: "Un site pour réserver",
      repoName: "site-salon",
    });
    const cleared = await screen<{ name: string; description: string | null }>(
      "awa",
      "projects/update",
      { projectId: site.id, description: "" },
    );
    expect(cleared).toMatchObject({ name: "Salon Lumière", description: null });
    const [row] = await db.select().from(projects).where(eq(projects.id, site.id));
    expect([row?.name, row?.description, row?.repoName]).toEqual([
      "Salon Lumière",
      null,
      "site-salon",
    ]);
    const lines = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "projects.update"))
      .orderBy(asc(coreActivity.occurredAt));
    // The rename keeps the name the project had; a sentence alone is "updated".
    expect(lines.map((line) => [line.messageKey, line.messageParams])).toEqual([
      ["kit.log.projectRenamed", { old: "site-salon", name: "Salon Lumière" }],
      ["kit.log.projectUpdated", { name: "Salon Lumière" }],
    ]);

    // A designer, a client and a space-limited token neither rename nor rewrite; nothing changes.
    for (const refused of [lea, marie]) {
      expect(
        (await call(refused, "projects_update", { projectId: site.id, name: "Autre" }))
          .structuredContent,
      ).toMatchObject({
        error: { key: "kit.error.permissionHeldBy", params: { permission: "project.manage" } },
      });
    }
    // Every input is checked on the server.
    const invalid: Record<string, unknown>[] = [
      { projectId: site.id },
      { projectId: site.id, name: "" },
      { projectId: site.id, name: "x".repeat(101) },
      { projectId: site.id, name: "Deux\u0007lignes" },
      { projectId: site.id, description: "x".repeat(501) },
      { projectId: site.id, description: "Une\u0007ligne" },
      { projectId: "nope", name: "A" },
    ];
    for (const input of invalid) {
      expect((await call(awa, "projects_update", input)).isError, JSON.stringify(input)).toBe(true);
    }
    const [after] = await db.select().from(projects).where(eq(projects.id, site.id));
    expect(after?.name).toBe("Salon Lumière");
  });

  it("keeps team.summary inside a token's space and refuses a client, whatever her token (KO-105)", async () => {
    const { product, salon } = await world();
    const inProduct = await agent((await tokenOf("awa", { spaceId: product.id })).token);
    const inSalon = await agent((await tokenOf("awa", { spaceId: salon.id })).token);
    const leaInProduct = await agent((await tokenOf("lea", { spaceId: product.id })).token);
    const marieInSalon = await agent((await tokenOf("marie", { spaceId: salon.id })).token);

    // The Owner reaches both spaces: the token's space is all her agent sees there, and her own role shows.
    const inProductSummary = await call(inProduct, "team_summary", {});
    expect(inProductSummary.structuredContent).toMatchObject({
      count: 2,
      clients: [],
      clientCount: 0,
    });
    // Marie works in the client space only: her space shows her, not outside it.
    expect((await call(inSalon, "team_summary", {})).structuredContent).toMatchObject({
      count: 1,
      people: [{ id: "awa" }],
      clients: [{ id: "marie" }],
      clientCount: 1,
    });
    // A designer's token of the Product space shows the people of that space.
    expect((await call(leaInProduct, "team_summary", {})).structuredContent).toMatchObject({
      count: 2,
      clientCount: 0,
    });
    expect((await call(marieInSalon, "team_summary", {})).structuredContent).toMatchObject({
      error: { key: "kit.error.permissionHeldBy" },
    });
  });

  it("keeps a token restricted to one space inside it", async () => {
    const { site, product, salon } = await world();
    const inSalon = await agent((await tokenOf("awa", { spaceId: salon.id })).token);
    const inProduct = await agent((await tokenOf("awa", { spaceId: product.id })).token);

    const outside = await call(inSalon, "example_hello", { projectId: site.id, name: "Awa" });
    expect(outside.structuredContent).toMatchObject({
      error: { key: "kit.error.outsideTokenSpace" },
    });
    const inside = await call(inProduct, "example_hello", { projectId: site.id, name: "Awa" });
    expect(inside.structuredContent).toEqual({ projectId: site.id, greeting: "Hello Awa!" });
    // Marie cannot restrict a token to a space she does not reach: it does not exist for her.
    await expect(tokenOf("marie", { spaceId: product.id })).rejects.toThrow(/NOT_FOUND/);
  });

  it("lets a token pick its own organization without touching the person's browser sessions (KO-102)", async () => {
    const { salon } = await world();
    await seedMember(db, { id: "awa", name: "Awa" }, { id: "autre", role: "owner" });
    const inAwaSession = {
      id: "session-awa",
      userId: "awa",
      token: "token-awa",
      expiresAt: new Date(Date.now() + 3_600_000),
      activeOrganizationId: null,
    };
    await db.insert(sessions).values(inAwaSession);
    const open = await agent((await tokenOf("awa")).token);
    const restricted = await agent((await tokenOf("awa", { spaceId: salon.id })).token);

    // A real call: the token's own organization is accepted and moves nobody's screen.
    const own = await call(open, "team_setActiveOrganization", { organizationId: "lune" });
    expect(own.isError).toBeFalsy();
    expect(own.structuredContent).toEqual({ activeOrganizationId: "lune" });
    // Another of her organizations is not what this token is for.
    const other = await call(open, "team_setActiveOrganization", { organizationId: "autre" });
    expect(other.structuredContent).toMatchObject({
      error: { key: "kit.error.outsideTokenOrganization" },
    });
    // A token limited to one space is refused outright.
    const narrow = await call(restricted, "team_setActiveOrganization", { organizationId: "lune" });
    expect(narrow.structuredContent).toMatchObject({
      error: { key: "kit.error.outsideTokenSpace" },
    });
    const [kept] = await db.select().from(sessions).where(eq(sessions.id, "session-awa"));
    expect(kept?.activeOrganizationId).toBeNull();
    const [membership] = await db
      .select()
      .from(members)
      .where(and(eq(members.userId, "awa"), eq(members.organizationId, "lune")));
    expect(membership?.lastOpenedAt).toBeNull();
  });

  it("gives an agent its person's bell and search ⌘K, and nobody else's (KO-011)", async () => {
    const { site } = await world();
    const tell = (userId: string, item: string) =>
      notifyPerson(db, {
        organizationId: "lune",
        userId,
        app: "sync",
        message: { key: "kit.notification.syncConflict", params: { item } },
      });
    await tell("lea", "F-1");
    await tell("lea", "F-2");
    await tell("awa", "F-3");
    const { id: tokenId, token } = await tokenOf("lea");
    const lea = await agent(token);

    const bell = await call(lea, "notifications_list", {});
    expect(bell.isError).toBeFalsy();
    expect(bell.structuredContent).toMatchObject({ unread: 2, hasMore: false });
    const items = (
      bell.structuredContent as { items: { message: { params: object }; text: string }[] }
    ).items;
    expect(items.map((item) => item.message.params)).toEqual([{ item: "F-2" }, { item: "F-1" }]);
    // Rendered for the agent in its person's language (KO-024).
    expect(items.map((item) => item.text)).toEqual([
      "Conflict to resolve on F-2",
      "Conflict to resolve on F-1",
    ]);

    const read = await call(lea, "notifications_markAllRead", {});
    expect(read.structuredContent).toEqual({ unread: 0 });
    expect(
      await db
        .select()
        .from(coreActivity)
        .where(eq(coreActivity.operationId, "notifications.markAllRead")),
    ).toMatchObject([{ userId: "lea", actorKind: "agent", actorId: tokenId, door: "mcp" }]);
    expect((await screen<{ unread: number }>("awa", "notifications/list", {})).unread).toBe(1);

    // The example module declares no search: search ⌘K answers with no group, and fails nothing.
    const search = await call(lea, "search_query", { query: "salon", projectId: site.id });
    expect(search.isError).toBeFalsy();
    expect(search.structuredContent).toEqual({ groups: [] });
  });

  it("asks the person to confirm an irreversible operation, then runs it once", async () => {
    const { site } = await world();
    const { id: tokenId, token } = await tokenOf("awa");
    const awa = await agent(token);
    const seal = { projectId: site.id, name: "Awa" };

    const asked = await call(awa, "example_seal", seal);
    expect(asked.isError).toBe(false);
    const { confirmation } = asked.structuredContent as {
      confirmation: { id: string; status: string };
    };
    expect(confirmation.status).toBe("pending");
    expect(textOf(asked)).toContain("must first be approved in Koklo");
    // Polling with the same call keeps the same request, and nothing runs.
    const again = await call(awa, "example_seal", seal);
    expect(again.structuredContent).toMatchObject({ confirmation: { id: confirmation.id } });
    expect(await db.select().from(coreAgentConfirmations)).toHaveLength(1);
    const pending = await screen<{ id: string; tokenId: string }[]>(
      "awa",
      "agents/listConfirmations",
      {},
    );
    expect(pending).toMatchObject([{ id: confirmation.id, tokenId, operationId: "example.seal" }]);

    // The agent cannot approve what it asked for, with its own token.
    const selfApproved = await call(awa, "agents_approveConfirmation", {
      confirmationId: confirmation.id,
    });
    expect(selfApproved.structuredContent).toMatchObject({
      error: { key: "kit.error.humanOnly" },
    });
    // Nor can someone else approve it.
    await expect(
      screen("lea", "agents/approveConfirmation", { confirmationId: confirmation.id }),
    ).rejects.toThrow(/NOT_FOUND/);

    await screen("awa", "agents/approveConfirmation", { confirmationId: confirmation.id });
    const done = await call(awa, "example_seal", seal);
    expect(done.structuredContent).toEqual({ sealed: true });
    const sealed = () =>
      db.select().from(coreActivity).where(eq(coreActivity.operationId, "example.seal"));
    expect(await sealed()).toMatchObject([{ userId: "awa", actorKind: "agent", door: "mcp" }]);
    const [row] = await db
      .select()
      .from(coreAgentConfirmations)
      .where(eq(coreAgentConfirmations.id, confirmation.id));
    expect(row).toMatchObject({ status: "done" });

    // Once only: the next identical call is a new request.
    const next = await call(awa, "example_seal", seal);
    expect(next.structuredContent).toMatchObject({ confirmation: { status: "pending" } });
    expect(next.structuredContent).not.toMatchObject({ confirmation: { id: confirmation.id } });
    expect(await sealed()).toHaveLength(1);
  });

  it("tells the agent once that the person refused, without running anything", async () => {
    const { site } = await world();
    const awa = await agent((await tokenOf("awa")).token);
    const seal = { projectId: site.id, name: "Awa" };

    const asked = await call(awa, "example_seal", seal);
    const { confirmation } = asked.structuredContent as { confirmation: { id: string } };
    await screen("awa", "agents/denyConfirmation", { confirmationId: confirmation.id });
    const refused = await call(awa, "example_seal", seal);
    expect(refused).toMatchObject({
      isError: true,
      structuredContent: { error: { key: "kit.error.confirmationDenied" } },
    });
    const [row] = await db
      .select()
      .from(coreAgentConfirmations)
      .where(
        and(
          eq(coreAgentConfirmations.id, confirmation.id),
          eq(coreAgentConfirmations.status, "denied"),
        ),
      );
    expect(row?.settledAt).toBeInstanceOf(Date);
    expect(
      await db.select().from(coreActivity).where(eq(coreActivity.operationId, "example.seal")),
    ).toEqual([]);
  });

  it("serves the same tools over stdio with koklo mcp, relaying to the API", async () => {
    const { site } = await world();
    const { token } = await tokenOf("lea");
    const overHttp = (await (await agent(token)).listTools()).tools;

    const cli = fileURLToPath(new URL("../../cli/src/main.ts", import.meta.url));
    const local = new Client({ name: "local-agent", version: "1.0.0" });
    await local.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [cli, "mcp"],
        env: { KOKLO_URL: base, KOKLO_TOKEN: token, PATH: process.env.PATH ?? "" },
        stderr: "pipe",
      }),
    );
    clients.push(local);
    expect((await local.listTools()).tools).toEqual(overHttp);
    const hello = await call(local, "example_hello", { projectId: site.id, name: "Léa" });
    expect(hello.structuredContent).toEqual({ projectId: site.id, greeting: "Hello Léa!" });
    const refused = await call(local, "example_seal", { projectId: site.id, name: "Léa" });
    expect(textOf(refused)).toContain("belongs to: Owner and Admin.");
  });
});

describe("the team's agents, paused and unplugged (KO-909)", () => {
  /** Karim joins Agence Lune as a Developer; Awa and Karim plug in their agents, Léa has none. */
  async function team() {
    const built = await world();
    await seedMember(db, { id: "karim", name: "Karim Haddad" }, { id: "lune", role: "dev" });
    await grantLegacyRole(db, { organizationId: "lune", userId: "karim", role: "dev" });
    people.karim = {
      ...(people.awa as Actor & object),
      id: "karim",
      name: "karim",
      email: "karim@example.com",
    } as Actor;
    const awa = await screen<{ id: string; token: string }>("awa", "agents/createToken", {
      name: "Claude Code",
      client: "claude-code",
      machine: "MacBook Pro d’Awa",
    });
    const karim = await screen<{ id: string; token: string }>("karim", "agents/createToken", {
      name: "Codex",
      client: "codex",
      machine: "Poste fixe de Karim",
    });
    return { ...built, awa, karim };
  }

  interface Listed {
    agents: {
      id: string;
      client: string;
      machine: string | null;
      person: { name: string; role: string | null };
      paused: { by: string | null } | null;
      mine: boolean;
      canManage: boolean;
    }[];
    you: { role: string | null; hasAgent: boolean; rights: string[]; reach: string };
  }

  it("lists the team's agents to Léa without agent, never a token, and refuses the client", async () => {
    const { awa, karim } = await team();
    const listed = await screen<Listed>("lea", "agents/list", {});
    expect(listed.agents).toMatchObject([
      {
        id: awa.id,
        client: "claude-code",
        machine: "MacBook Pro d’Awa",
        person: { name: "Awa", role: "owner" },
        paused: null,
        mine: false,
        canManage: false,
      },
      { id: karim.id, client: "codex", person: { role: "dev" }, canManage: false },
    ]);
    expect(listed.you).toEqual({
      role: "designer",
      hasAgent: false,
      rights: ["readSpec", "propose", "editMockup"],
      reach: "design",
      canConnect: true,
    });
    const said = JSON.stringify(listed);
    expect(said).not.toContain(awa.token);
    expect(said).not.toContain(awa.token.slice(0, 14));
    // Awa may pause any agent; her own is hers.
    const owner = await screen<Listed>("awa", "agents/list", {});
    expect(owner.agents.map((agent) => [agent.mine, agent.canManage])).toEqual([
      [true, true],
      [false, true],
    ]);
    expect(owner.you).toMatchObject({ hasAgent: true, reach: "build" });
    await expect(screen("marie", "agents/list", {})).rejects.toThrow(/FORBIDDEN/);
  });

  it("refuses a paused agent's calls in its person's language, naming who paused it, until it is resumed", async () => {
    const { site, karim } = await team();
    const codex = await agent(karim.token);
    expect(
      (await call(codex, "example_hello", { projectId: site.id, name: "K" })).isError,
    ).toBeFalsy();

    await screen("awa", "agents/pause", { agentId: karim.id });
    const refused = await call(codex, "example_hello", { projectId: site.id, name: "K" });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({
      error: { code: "FORBIDDEN", key: "agents.error.paused", params: { name: "Awa" } },
    });
    expect(textOf(refused)).toMatch(
      /^This agent has been paused since .+, paused by Awa\. Resume it in Agents\./,
    );
    // Its tools stay listed, and the refused call is no action of its.
    expect((await codex.listTools()).tools.length).toBeGreaterThan(0);
    const listed = await screen<Listed>("karim", "agents/list", {});
    expect(listed.agents.find((line) => line.id === karim.id)?.paused).toMatchObject({ by: "Awa" });

    await screen("awa", "agents/resume", { agentId: karim.id });
    expect(
      (await call(codex, "example_hello", { projectId: site.id, name: "K" })).isError,
    ).toBeFalsy();
  });

  it("says the pause in French to a French person", async () => {
    const { site, karim } = await team();
    await db.update(users).set({ locale: "fr-FR" }).where(eq(users.id, "karim"));
    await screen("karim", "agents/pause", { agentId: karim.id });
    const refused = await call(await agent(karim.token), "example_hello", {
      projectId: site.id,
      name: "K",
    });
    expect(textOf(refused)).toMatch(
      /^Cet agent est en pause depuis le .+, mis en pause par Karim Haddad\./,
    );
  });

  it("does not let Karim pause or unplug Awa's agent, but his own", async () => {
    const { awa, karim } = await team();
    await expect(screen("karim", "agents/pause", { agentId: awa.id })).rejects.toThrow(
      /agents\.error\.notYours/,
    );
    await expect(screen("karim", "agents/revokeToken", { tokenId: awa.id })).rejects.toThrow(
      /agents\.error\.notYours/,
    );
    const sheet = await screen<{ canManage: boolean; rights: string[] }>("karim", "agents/get", {
      agentId: awa.id,
    });
    expect(sheet).toMatchObject({ canManage: false });
    expect(sheet.rights).toEqual([
      "readSpec",
      "takeTicket",
      "pullRequest",
      "propose",
      "editMockup",
    ]);
    const own = await screen<{ pausedAt: string | null }>("karim", "agents/pause", {
      agentId: karim.id,
    });
    expect(own.pausedAt).not.toBeNull();
  });

  it("unplugs an agent: it leaves the list, is refused, and what it did stays in the log", async () => {
    const { site, awa } = await team();
    const claude = await agent(awa.token);
    await call(claude, "example_wave", { projectId: site.id, name: "Awa" });
    const sheet = await screen<{ actions: { text: string; where: string | null }[] }>(
      "lea",
      "agents/get",
      { agentId: awa.id },
    );
    expect(sheet.actions).toHaveLength(1);
    expect(sheet.actions[0]?.text).toBe("Awa waved");

    await screen("awa", "agents/revokeToken", { tokenId: awa.id });
    const listed = await screen<Listed>("awa", "agents/list", {});
    expect(listed.agents.map((line) => line.id)).not.toContain(awa.id);
    await expect(screen("awa", "agents/get", { agentId: awa.id })).rejects.toThrow(
      /agents\.error\.notFound/,
    );
    await expect(claude.listTools()).rejects.toMatchObject(authenticationError);
    expect(
      await db.select().from(coreActivity).where(eq(coreActivity.actorId, awa.id)),
    ).toHaveLength(1);
  });
});

describe("what the agents did and their rights, and the human-only gestures (KO-911)", () => {
  /** Awa (Owner) and Karim (Developer) plug in their agents; Léa (Designer) has none. */
  async function team() {
    const built = await world();
    await seedMember(db, { id: "karim", name: "Karim Haddad" }, { id: "lune", role: "dev" });
    await grantLegacyRole(db, { organizationId: "lune", userId: "karim", role: "dev" });
    people.karim = { ...(people.awa as Actor & object), id: "karim", name: "karim" } as Actor;
    const awa = await screen<{ id: string; token: string }>("awa", "agents/createToken", {
      name: "Claude Code",
      client: "claude-code",
    });
    const karim = await screen<{ id: string; token: string }>("karim", "agents/createToken", {
      name: "Codex",
      client: "codex",
    });
    return { ...built, awa, karim };
  }

  interface Actions {
    actions: {
      text: string;
      where: string | null;
      appId: string | null;
      occurredAt: string;
      agent: { id: string; client: string; person: { id: string; name: string } };
    }[];
    total: number;
    page: number;
    perPage: number;
  }

  it("shows 24 agent actions 10 a page, newest first, finds TK-110's two, and keeps an unplugged agent's", async () => {
    const { site, awa, karim } = await team();
    const start = Date.UTC(2027, 0, 1, 8, 0);
    await db.insert(coreActivity).values(
      Array.from({ length: 24 }, (_, index) => {
        const mine = index % 3 === 0;
        return {
          organizationId: "lune",
          projectId: site.id,
          actorKind: "agent" as const,
          actorId: mine ? awa.id : karim.id,
          userId: mine ? "awa" : "karim",
          door: "mcp" as const,
          operationId: "example.wave",
          messageKey: "example.log.waved",
          messageParams: { name: index === 4 || index === 20 ? "TK-110" : `Agent ${index}` },
          occurredAt: new Date(start + index * 60_000),
        };
      }),
    );
    // A person's own action is not an agent's.
    await screen("awa", "example/wave", { projectId: site.id, name: "Awa" });

    const first = await screen<Actions>("lea", "agents/actions", {});
    expect(first).toMatchObject({ total: 24, page: 1, perPage: 10 });
    expect(first.actions).toHaveLength(10);
    expect(first.actions[0]).toMatchObject({
      text: "Agent 23 waved",
      // The example module has no app: its actions say no place.
      where: null,
      appId: null,
      agent: { id: karim.id, client: "codex", person: { id: "karim", name: "Karim Haddad" } },
    });
    const times = first.actions.map((action) => action.occurredAt);
    expect([...times].sort().reverse()).toEqual(times);
    expect((await screen<Actions>("lea", "agents/actions", { page: 3 })).actions).toHaveLength(4);

    const found = await screen<Actions>("lea", "agents/actions", { query: "tk-110" });
    expect(found.total).toBe(2);
    expect(found.actions.map((action) => action.text)).toEqual(["TK-110 waved", "TK-110 waved"]);
    expect((await screen<Actions>("lea", "agents/actions", { query: "nothing" })).total).toBe(0);
    const awasOnly = await screen<Actions>("lea", "agents/actions", { personId: "awa" });
    expect(awasOnly.total).toBe(8);

    // Unplugged, the agent leaves the list; what it did stays.
    await screen("awa", "agents/revokeToken", { tokenId: awa.id });
    expect((await screen<Actions>("lea", "agents/actions", {})).total).toBe(24);
    await expect(screen("marie", "agents/actions", {})).rejects.toThrow(/FORBIDDEN/);
  });

  it("derives the rights from the roles: the Designer takes no ticket, and no role merges, freezes or signs", async () => {
    await team();
    const rights = await screen<{
      rows: { id: string; humanOnly: boolean }[];
      columns: { roles: string[]; answers: Record<string, string> }[];
    }>("lea", "agents/rights", {});
    expect(rights.rows.map((row) => row.id)).toEqual([
      "readSpec",
      "propose",
      "takeTicket",
      "pullRequest",
      "editMockup",
      "freeze",
      "merge",
      "sign",
    ]);
    const designer = rights.columns.find((column) => column.roles.includes("designer"));
    expect(designer?.answers).toMatchObject({ takeTicket: "no", editMockup: "yes" });
    for (const column of rights.columns) {
      expect(column.answers).toMatchObject({ freeze: "never", merge: "never", sign: "never" });
    }
    // Roles with the same answers share a column.
    expect(rights.columns.map((column) => column.roles)).toEqual([
      ["owner", "admin", "dev"],
      ["designer"],
    ]);
  });

  it("refuses an Owner's agent what only a person does, and does not list it", async () => {
    const { awa } = await team();
    const claude = await agent(awa.token);
    const names = (await claude.listTools()).tools.map((tool) => tool.name);
    expect(names).not.toContain("agents_createToken");
    expect(names).not.toContain("agents_approveConfirmation");
    const refused = await call(claude, "agents_createToken", { name: "Another" });
    expect(refused.structuredContent).toMatchObject({
      error: { code: "FORBIDDEN", key: "kit.error.humanOnly" },
    });
    expect(textOf(refused)).toContain(
      "Only a person can do this, in Koklo or on GitHub. No agent does it.",
    );
  });
});

describe("traces of the MCP door (KO-017)", () => {
  it("exports nothing without OTEL_EXPORTER_OTLP_ENDPOINT", () => {
    expect(startTelemetry("koklo-api", { env: {} })).toBeUndefined();
  });

  it("gives an operation called over MCP a span with koklo.door=mcp and the operation id", async () => {
    const exporter = new InMemorySpanExporter();
    const telemetry = startTelemetry("koklo-api", {
      env: { OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector.invalid:4318" },
      exporter,
    });
    if (!telemetry) throw new Error("telemetry should start when the endpoint is set");
    try {
      const { site } = await world();
      const lea = await agent((await tokenOf("lea")).token);
      const waved = await call(lea, "example_wave", { projectId: site.id, name: "Léa" });
      expect(waved.isError).toBeFalsy();
      expect((await call(lea, "example_seal", { projectId: site.id, name: "Léa" })).isError).toBe(
        true,
      );
      await telemetry.flush();

      const spans = exporter.getFinishedSpans();
      const wave = spans.find((span) => span.attributes["koklo.operation"] === "example.wave");
      expect(wave?.name).toBe("operation example.wave");
      expect(wave?.attributes).toMatchObject({
        "koklo.door": "mcp",
        "koklo.operation": "example.wave",
        "koklo.module": "example",
        "koklo.result": "ok",
      });
      expect(wave?.attributes["koklo.duration_ms"]).toEqual(expect.any(Number));
      expect(wave?.resource.attributes["service.name"]).toBe("koklo-api");
      const seal = spans.find((span) => span.attributes["koklo.operation"] === "example.seal");
      expect(seal?.attributes).toMatchObject({
        "koklo.door": "mcp",
        "koklo.result": "error",
        "koklo.error": "FORBIDDEN",
      });
      // The token was created on the screen door: its span says so.
      expect(
        spans.find((span) => span.attributes["koklo.operation"] === "agents.createToken")
          ?.attributes["koklo.door"],
      ).toBe("screen");
    } finally {
      await telemetry.shutdown();
    }
  });
});

describe("Koklo's conversation over a token limited to one space (KO-004, KO-206)", () => {
  async function otherProject(salonId: string) {
    const [other] = await db
      .insert(projects)
      .values({
        organizationId: "lune",
        spaceId: salonId,
        name: "salon-lumiere",
        repoOwner: "lune",
        repoName: "salon-lumiere",
      })
      .returning();
    if (!other) throw new Error("project");
    return other;
  }

  it("refuses to open a turn, ask or list in a project outside the token's space", async () => {
    const { product, salon, site } = await world();
    const other = await otherProject(salon.id);
    const inProduct = await agent((await tokenOf("awa", { spaceId: product.id })).token);

    for (const [tool, args] of [
      ["koklo_openTurn", { projectId: other.id, message: "Hello" }],
      ["koklo_ask", { projectId: other.id, message: "Hello" }],
      ["koklo_listConversations", { projectId: other.id }],
    ] as const) {
      const refused = await call(inProduct, tool, args);
      expect(refused.isError, tool).toBe(true);
    }
    // Nothing was stored in the project the token does not reach.
    expect(await db.select().from(coreAgentConversations)).toEqual([]);

    // The same token reaches its own space's project.
    const asked = await call(inProduct, "koklo_ask", { projectId: site.id, message: "Hello" });
    expect(asked.isError).not.toBe(true);
    expect(textOf(asked)).toContain("Simulated Koklo: Hello");
    // And an unlimited token of the same person reaches both.
    const everywhere = await agent((await tokenOf("awa")).token);
    expect(
      (await call(everywhere, "koklo_ask", { projectId: other.id, message: "Hi" })).isError,
    ).not.toBe(true);
  });

  it("keeps the token's space in Koklo's own session: its tools do not reach the person's other spaces", async () => {
    const { product, salon, site } = await world();
    const other = await otherProject(salon.id);
    const script = (projectId: string) => `call projects_get ${JSON.stringify({ projectId })}`;
    const outputOf = async (client: Client, id: string) => {
      const asked = await call(client, "koklo_ask", { projectId: site.id, message: script(id) });
      expect(asked.isError).not.toBe(true);
      const [conversation] = await db
        .select()
        .from(coreAgentConversations)
        .orderBy(desc(coreAgentConversations.createdAt))
        .limit(1);
      const [answer] = await db
        .select()
        .from(coreAgentMessages)
        .where(
          and(
            eq(coreAgentMessages.conversationId, conversation?.id ?? ""),
            eq(coreAgentMessages.role, "assistant"),
          ),
        );
      const part = ((answer?.parts ?? []) as { type: string; output?: { status?: string } }[]).find(
        (item) => item.type === "tool-projects_get",
      );
      return part?.output?.status;
    };
    const everywhere = await agent((await tokenOf("awa")).token);
    expect(await outputOf(everywhere, other.id)).toBe("done");
    const inProduct = await agent((await tokenOf("awa", { spaceId: product.id })).token);
    expect(await outputOf(inProduct, other.id)).toBe("error");
    expect(await outputOf(inProduct, site.id)).toBe("done");
  });
});
