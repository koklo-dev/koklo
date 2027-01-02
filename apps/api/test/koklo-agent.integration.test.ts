import { confirmationCardOf } from "@koklo/contract/agent";
import {
  coreActivity,
  coreAgentConfirmations,
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  type Database,
  invitations,
  projects,
} from "@koklo/db";
import { example, exampleMessages } from "@koklo/example";
import {
  authorMessage,
  clientSpace,
  createTranslator,
  kitMessages,
  productSpace,
} from "@koklo/kit";
import type { LlmToolSet } from "@koklo/llm";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { Actor, ApiDeps } from "../src/deps.ts";
import { type KokloAgentPerson, kokloAgentSessionOf } from "../src/koklo-agent/tools.ts";
import { loadModules } from "../src/modules.ts";
import { createSpace, defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, type Harness, harness, seedMember } from "./helpers.ts";

/**
 * The Koklo agent's door (ADR 0005, KO-005): its tools are the registry's operations, run with door `agent` for the
 * person talking to Koklo. The tools are the ones the conversation will hand the model; each call here is what the
 * model's tool call runs (the AI SDK's own loop around them is tested in `@koklo/llm`, the only package allowed to
 * import the SDK, ADR 0011).
 */

let db: Database;
let pool: pg.Pool;
let screenApp: Harness["app"];
let toolsFor: (person: KokloAgentPerson) => LlmToolSet;

const people: Record<string, Actor> = {};
const modules = loadModules([example]);
const translator = createTranslator([kitMessages, exampleMessages]);

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  ({ app: screenApp } = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    modules,
    messages: [exampleMessages],
  }));
  const doors = operationDoorsOf({ db } as ApiDeps, {
    authHandler: async () => new Response(null, { status: 204 }),
    authSecret: "unused",
    publicUrl: "http://koklo.test",
    loginMethods: { github: false, magicLink: false },
    modules,
    messages: [exampleMessages],
  });
  toolsFor = doors.agentTools;
});

afterAll(async () => {
  await pool?.end();
});

/** Agence Lune (KO-016's cast): Awa is the owner, Léa a designer. */
async function world() {
  await seedMember(db, { id: "awa", name: "Awa" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "designer" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "awa");
  await grantLegacyRole(db, { organizationId: "lune", userId: "awa", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lune", userId: "lea", role: "designer" });
  await db
    .insert(coreSpaceModules)
    .values({ spaceId: product.id, moduleId: "example", organizationId: "lune" });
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
  // Marie, a Client of Salon Lumière's space, with which the site is shared.
  await seedMember(db, { id: "marie", name: "Marie" }, { id: "lune", role: "client" });
  const salon = await createSpace(db, { organizationId: "lune", template: clientSpace });
  await db.insert(coreRoleGrants).values({
    organizationId: "lune",
    userId: "marie",
    scope: "space",
    scopeId: salon.id,
    role: "client",
  });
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
  return { site };
}

/** One turn of a conversation with Koklo, as `person`: the model calls `toolName` and Koklo's tool answers. */
async function turn(person: string, toolName: string, input: unknown) {
  const tools = toolsFor({ userId: person, organizationId: "lune", request: null });
  const execute = tools[toolName]?.execute;
  if (!execute) throw new Error(`No tool ${toolName}`);
  const output = await execute(input, { toolCallId: "call-1", messages: [], context: {} });
  return { output: output as Record<string, unknown>, tools };
}

/** A call on the screen door, as the person signed in to Koklo: a confirmation card's buttons. */
async function screen(user: string, operation: string, input: unknown) {
  const response = await screenApp.request(`/rpc/${operation}`, {
    method: "POST",
    headers: { "x-test-user": user, "content-type": "application/json" },
    body: JSON.stringify({ json: input }),
  });
  const body = (await response.json()) as { json: unknown };
  if (!response.ok) throw new Error(`${operation}: ${JSON.stringify(body)}`);
  return body.json;
}

const sealed = () =>
  db.select().from(coreActivity).where(eq(coreActivity.operationId, "example.seal"));

describe("the Koklo agent's tools (KO-005)", () => {
  it("gives the agent one tool per operation, described by its summary, with the MCP input schema", async () => {
    const tools = toolsFor({ userId: "awa", organizationId: "lune", request: null });
    expect(Object.keys(tools)).toEqual([
      "example_hello",
      "example_wave",
      "example_seal",
      "agents_createToken",
      "agents_listTokens",
      "agents_revokeToken",
      "agents_list",
      "agents_authorizations",
      "agents_authorize",
      "agents_refuse",
      "agents_get",
      "agents_actions",
      "agents_rights",
      "agents_pause",
      "agents_resume",
      "agents_listConfirmations",
      "agents_approveConfirmation",
      "agents_denyConfirmation",
      "koklo_listConversations",
      "koklo_listMessages",
      // The chips under Koklo's answer (KO-505): a read that checks what may become one.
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
      // Koklo prepares invitations in `team.proposeInvitations`, which runs a model: no tool for it (KO-302).
      "team_invite",
      "team_resendInvitation",
      "team_cancelInvitation",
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
    expect(tools.example_seal).toMatchObject({
      description: example.operations[2]?.summary,
      metadata: { operationId: "example.seal", effect: "irreversible" },
    });
    const preferences = async () => ({ locale: "fr", timeZone: "Africa/Lome" });
    const person = { userId: "awa", organizationId: "lune", request: null };
    expect(await kokloAgentSessionOf(person, preferences)).toEqual({
      actor: { kind: "agent", userId: "awa", agentId: "koklo" },
      organizationId: "lune",
      locale: "fr",
      timeZone: "Africa/Lome",
    });
  });

  it("runs a write for the person, logged as the person through their agent", async () => {
    const { site } = await world();

    const { output, tools } = await turn("lea", "example_wave", {
      projectId: site.id,
      name: "Léa",
    });

    expect(output).toMatchObject({ status: "done", output: { waved: true } });
    expect(Object.keys(tools)).toContain("example_seal");
    const waves = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "example.wave"));
    expect(waves).toMatchObject([
      { userId: "lea", actorKind: "agent", actorId: "koklo", door: "agent", projectId: site.id },
    ]);
    const author = authorMessage(
      { kind: "agent", userId: "lea", agentId: "koklo" },
      waves[0]?.door ?? null,
      "Léa",
    );
    expect(translator.forLocale("en")(author)).toBe("Léa, through their agent");
  });

  it("keeps the agency's sync state, conflicts and activity from a Client's Koklo", async () => {
    const { site } = await world();
    for (const tool of ["sync_status", "conflicts_list", "activity_list"]) {
      const { output } = await turn("marie", tool, { projectId: site.id });
      expect(output).toMatchObject({
        status: "error",
        error: { code: "FORBIDDEN", params: { permission: "team.members" } },
      });
    }
    // The same tools answer the agency's people.
    expect((await turn("lea", "sync_status", { projectId: site.id })).output.status).not.toBe(
      "error",
    );
  });

  it("keeps the person's permissions: Léa's Koklo cannot seal, and says whom to ask", async () => {
    const { site } = await world();

    const { output } = await turn("lea", "example_seal", { projectId: site.id, name: "Léa" });

    expect(output).toMatchObject({
      status: "error",
      error: {
        code: "FORBIDDEN",
        key: "kit.error.permissionHeldBy",
        params: { permission: "project.manage", roles: "Owner and Admin" },
      },
    });
    expect(output.message).toContain("Owner and Admin");
    expect(await sealed()).toEqual([]);
    expect(await db.select().from(coreAgentConfirmations)).toEqual([]);
  });

  it("shows a confirmation card for an irreversible operation, and nothing happens before approval", async () => {
    const { site } = await world();
    const seal = { projectId: site.id, name: "Awa" };

    const { output } = await turn("awa", "example_seal", seal);

    const card = confirmationCardOf(output);
    expect(card).toEqual({
      type: "confirmation",
      confirmationId: expect.any(String),
      operationId: "example.seal",
      summary: example.operations[2]?.summary,
      input: seal,
      status: "pending",
      expiresAt: expect.any(String),
      messageKey: "kit.confirmation.card",
      approve: "agents.approveConfirmation",
      deny: "agents.denyConfirmation",
    });
    if (!card) throw new Error("no card");
    expect(output.message).toContain("must first be approved in Koklo");
    expect(translator.forLocale("fr")({ key: card.messageKey })).toContain("Rien ne se passe");
    // Nothing happened: no log entry, one pending request of the Koklo agent, without a token.
    expect(await sealed()).toEqual([]);
    expect(await db.select().from(coreAgentConfirmations)).toMatchObject([
      { id: card.confirmationId, door: "agent", tokenId: null, userId: "awa", status: "pending" },
    ]);
    // Asking again keeps the same card, and still runs nothing.
    const again = await turn("awa", "example_seal", seal);
    expect(confirmationCardOf(again.output)?.confirmationId).toBe(card.confirmationId);
    expect(await sealed()).toEqual([]);
    // The person sees it among her pending confirmations.
    expect(await screen("awa", "agents/listConfirmations", {})).toMatchObject([
      { id: card.confirmationId, door: "agent", tokenId: null, operationId: "example.seal" },
    ]);

    // Koklo cannot approve its own request: only the person can, on the card.
    const self = await turn("awa", "agents_approveConfirmation", {
      confirmationId: card.confirmationId,
    });
    expect(self.output).toMatchObject({ status: "error", error: { key: "kit.error.personOnly" } });
    // Nor can Léa, for whom it does not exist.
    await expect(
      screen("lea", "agents/approveConfirmation", { confirmationId: card.confirmationId }),
    ).rejects.toThrow(/NOT_FOUND/);
    expect(await sealed()).toEqual([]);

    // Awa approves on the card; the agent's next identical call runs it, once.
    await screen("awa", card.approve.replace(".", "/"), { confirmationId: card.confirmationId });
    const done = await turn("awa", "example_seal", seal);
    expect(done.output).toMatchObject({ status: "done", output: { sealed: true } });
    expect(await sealed()).toMatchObject([
      { userId: "awa", actorKind: "agent", actorId: "koklo", door: "agent" },
    ]);
    const next = await turn("awa", "example_seal", seal);
    expect(confirmationCardOf(next.output)?.confirmationId).not.toBe(card.confirmationId);
    expect(await sealed()).toHaveLength(1);
  });

  it("asks for a confirmation card before it invites or sends an invitation again, and creates nothing (KO-302)", async () => {
    await world();
    const invitation = { invitations: [{ email: "karim@example.com", role: "dev" }] };
    const { output } = await turn("awa", "team_invite", invitation);
    const card = confirmationCardOf(output);
    expect(card).toMatchObject({
      operationId: "team.invite",
      input: invitation,
      status: "pending",
      approve: "agents.approveConfirmation",
    });
    // A text on a page cannot make Koklo send an invitation: no row, so no email either, before the person approves.
    expect(await db.select().from(invitations)).toEqual([]);
    const resent = await turn("awa", "team_resendInvitation", { invitationId: "anything" });
    expect(confirmationCardOf(resent.output)).toMatchObject({
      operationId: "team.resendInvitation",
    });
    expect(await db.select().from(invitations)).toEqual([]);
    expect(await db.select().from(coreAgentConfirmations)).toHaveLength(2);
  });

  it("tells Koklo once that the person refused on the card, without running anything", async () => {
    const { site } = await world();
    const seal = { projectId: site.id, name: "Awa" };
    const card = confirmationCardOf((await turn("awa", "example_seal", seal)).output);
    if (!card) throw new Error("no card");

    await screen("awa", card.deny.replace(".", "/"), { confirmationId: card.confirmationId });
    const refused = await turn("awa", "example_seal", seal);

    expect(refused.output).toMatchObject({
      status: "error",
      error: { code: "FORBIDDEN", key: "kit.error.confirmationDenied" },
    });
    expect(await sealed()).toEqual([]);
  });

  it("stores Koklo's requests without a token, and a local agent's always with one", async () => {
    await world();
    const { id: tokenId } = (await screen("awa", "agents/createToken", { name: "laptop" })) as {
      id: string;
    };
    const request = (door: "mcp" | "agent", token: string | null) =>
      db.insert(coreAgentConfirmations).values({
        organizationId: "lune",
        userId: "awa",
        door,
        tokenId: token,
        operationId: "example.seal",
        input: {},
        inputHash: "hash",
        expiresAt: new Date(Date.now() + 60_000),
      });

    await expect(request("agent", tokenId)).rejects.toThrow();
    await expect(request("mcp", null)).rejects.toThrow();
    await request("agent", null);
    await request("mcp", tokenId);
    expect(await db.select().from(coreAgentConfirmations)).toHaveLength(2);
  });
});
