import {
  coreActivity,
  coreRoleGrants,
  coreShares,
  type Database,
  projects,
  projectVersions,
} from "@koklo/db";
import { finDesignFrozenEntities } from "@koklo/design";
import { productSpace } from "@koklo/kit";
import { defaultCodecs, writeEntity } from "@koklo/sync";
import { ticketsMessages } from "@koklo/tickets";
import { versionsMessages } from "@koklo/versions";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules, loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-901: the Tickets app's overview over Postgres and the screen's door. KO-902 to KO-905: the breakdown, the sprint's
 * board, a ticket's page, its brief (over MCP) and its history. It follows the signed version, counts its
 * sprints once its tickets exist, reads only for a Designer, and is refused to the client.
 */

let db: Database;
let pool: pg.Pool;
let projectId: string;
let spaceId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, name, role] of [
    ["awa", "Awa Diallo", "owner"],
    ["lea", "Léa Martin", "designer"],
    ["moussa", "Moussa Keita", "dev"],
    ["marie", "Marie Lefèvre", "client"],
  ] as const) {
    await seedMember(db, { id, name }, { id: "org-a", role });
    await grantLegacyRole(db, { organizationId: "org-a", userId: id, role });
    people[id] = {
      id,
      name,
      email: `${id}@example.com`,
      image: null,
      organizationId: "org-a",
      role,
    };
  }
  const space = await defaultSpaceOf(db, "org-a", productSpace, "awa");
  spaceId = space.id;
  const [row] = await db
    .insert(projects)
    .values({
      organizationId: "org-a",
      spaceId: space.id,
      name: "Portail",
      repoOwner: "atelier",
      repoName: "portail",
    })
    .returning();
  projectId = row!.id;
  const [hers] = await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "marie"));
  await db.insert(coreShares).values({
    organizationId: "org-a",
    resourceKind: "project",
    resourceId: projectId,
    fromSpaceId: space.id,
    toSpaceId: hers!.scopeId,
  });
});

afterAll(async () => {
  await pool?.end();
});

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

function instance(operation = "tickets/overview") {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "versions", "design", "tickets"],
    modules: loadModules(installedModules, [
      "idea",
      "framing",
      "functional",
      "review",
      "versions",
      "design",
      "team",
      "tickets",
    ]),
    messages: [versionsMessages, ticketsMessages],
  });
  return async (user: string, input: Json = {}) => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-test-user": user,
        origin: PUBLIC_URL,
        "accept-language": "fr-FR",
      },
      body: JSON.stringify({ json: { projectId, ...input } }),
    });
    const body = (await response.json().catch(() => ({}))) as { json?: Json };
    return { status: response.status, json: body.json as Json };
  };
}

/** Marie signed v0.1.0 (KO-605), as far as the overview reads it. */
const sign = () =>
  db
    .update(projectVersions)
    .set({ state: "validated", validatedAt: new Date("2027-02-09T10:00:00Z") })
    .where(eq(projectVersions.projectId, projectId));

describe("tickets.overview over the screen's door (KO-901)", () => {
  it("says no version is signed, then follows v0.1.0 once Marie signed it, not broken down", async () => {
    const overview = instance();
    const before = await overview("awa");
    expect(before).toMatchObject({ status: 200, json: { version: null, brokenDown: false } });
    await sign();
    const after = await overview("awa", { versionId: "0.1.0" });
    expect(after.json).toEqual({
      version: { number: "0.1.0", state: "validated" },
      brokenDown: false,
      proposed: null,
      tickets: { total: 0, done: 0 },
      sprints: [],
      agents: { working: 0 },
      canManage: true,
    });
  });

  it("counts the sprints once the tickets exist, and opens read-only for a Designer", async () => {
    await sign();
    await db.execute(sql`
      insert into tickets_sprints (organization_id, space_id, project_id, version, number, starts_on, ends_on)
      values ('org-a', ${spaceId}, ${projectId}, '0.1.0', 1, '2027-02-10', '2027-02-17')`);
    for (const [number, state] of [
      [101, "done"],
      [102, "in_progress"],
    ] as const) {
      await db.execute(sql`
        insert into tickets_tickets (organization_id, space_id, project_id, number, title, version, sprint, feature_ids, state)
        values ('org-a', ${spaceId}, ${projectId}, ${number}, 'Payer l’acompte', '0.1.0', 1, '["F-016"]', ${state})`);
    }
    const overview = instance();
    const lea = await overview("lea");
    expect(lea.status).toBe(200);
    expect(lea.json).toMatchObject({
      brokenDown: true,
      tickets: { total: 2, done: 1 },
      sprints: [{ number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17", total: 2, done: 1 }],
      canManage: false,
    });
  });

  it("is refused to the client, who follows the construction in her own app", async () => {
    await sign();
    const marie = await instance()("marie");
    expect(marie.status).toBe(403);
  });
});

/** Board FinDesignFige's Design: 14 screens validated by Marie, in their journeys, written the way every door writes. */
async function validatedScreens() {
  const codecs = defaultCodecs();
  const author = { id: "awa", name: "Awa Diallo", email: "awa@example.com" };
  for (const entity of finDesignFrozenEntities("marie")) {
    await writeEntity(db, codecs, {
      op: "create",
      kind: entity.kind,
      data: entity.data,
      projectId,
      author,
    });
  }
}

describe("the breakdown over Postgres (KO-902)", () => {
  it("proposes 14 tickets in 2 sprints, creates TK-101 to TK-114 once, and the version reads en construction", async () => {
    await validatedScreens();
    await sign();
    const proposed = await instance("tickets/proposeBreakdown")("awa");
    // No AI in these tests: the tickets are named after their screens.
    expect(proposed).toMatchObject({
      status: 200,
      json: { version: "0.1.0", tickets: 14, sprints: 2, naming: "rules" },
    });
    const read = await instance("tickets/breakdown")("lea");
    expect(read.json.proposal).toMatchObject({ namedBy: "rules", screens: 14, sprints: 2 });
    expect(read.json.proposal.tickets[0]).toMatchObject({ key: "TK-101", sprint: 1 });
    expect(read.json.proposal.tickets.at(-1)).toMatchObject({ key: "TK-114", sprint: 2 });
    expect(read.json.canManage).toBe(false);
    expect((await instance("tickets/overview")("awa")).json.proposed).toBe(14);

    // The Designer reads the proposal and creates nothing; the developer creates the tickets.
    expect((await instance("tickets/create")("lea")).status).toBe(403);
    const created = await instance("tickets/create")("moussa");
    expect(created).toMatchObject({
      status: 200,
      json: { version: "0.1.0", tickets: 14, sprints: 2, first: "TK-101", last: "TK-114" },
    });
    const [version] = await db
      .select()
      .from(projectVersions)
      .where(eq(projectVersions.projectId, projectId));
    expect(version?.state).toBe("construction");
    const overview = await instance("tickets/overview")("awa");
    expect(overview.json).toMatchObject({
      version: { number: "0.1.0", state: "construction" },
      brokenDown: true,
      tickets: { total: 14, done: 0 },
    });
    expect(overview.json.sprints.map((sprint: Json) => sprint.total)).toEqual([7, 7]);

    const again = await instance("tickets/create")("awa");
    expect(again.status).toBe(409);
    expect((await instance("tickets/proposeBreakdown")("awa")).status).toBe(409);
  });

  it("refuses a proposal without a validated screen, and versions.markBuilding for an unsigned version", async () => {
    await sign();
    const empty = await instance("tickets/proposeBreakdown")("awa");
    expect(empty.status).toBe(400);
    await db
      .update(projectVersions)
      .set({ state: "framing" })
      .where(eq(projectVersions.projectId, projectId));
    const unsigned = await instance("versions/markBuilding")("awa", { version: "0.1.0" });
    expect(unsigned.status).toBe(400);
    expect((await instance("versions/markBuilding")("lea", { version: "0.1.0" })).status).toBe(403);
  });
});

/** Sprint 2 of board FinTicketsSprint, as far as the board's acceptance criteria read it: TK-111 blocked, TK-113 to do. */
async function sprintTwo() {
  await sign();
  await db.execute(sql`
    insert into tickets_sprints (organization_id, space_id, project_id, version, number, starts_on, ends_on)
    values ('org-a', ${spaceId}, ${projectId}, '0.1.0', 1, '2027-02-10', '2027-02-17'),
           ('org-a', ${spaceId}, ${projectId}, '0.1.0', 2, '2027-02-18', '2027-02-24')`);
  for (const [number, state, position, blocked] of [
    [111, "to_do", 0, "attend la clé Stripe de test"],
    [113, "to_do", 1, null],
    [114, "to_do", 2, null],
    [112, "in_progress", 0, null],
    [110, "in_review", 0, null],
    [108, "done", 0, null],
    [109, "done", 1, null],
  ] as const) {
    await db.execute(sql`
      insert into tickets_tickets (organization_id, space_id, project_id, number, title, version, sprint, feature_ids, state, position, blocked_reason, assignee_id)
      values ('org-a', ${spaceId}, ${projectId}, ${number}, ${`Ticket ${number}`}, '0.1.0', 2, '["F-016"]', ${state}, ${position}, ${blocked}, 'moussa')`);
  }
}

describe("a sprint's board over Postgres (KO-904)", () => {
  it("holds 3, 1, 1 and 2 tickets; Karim's move shows for Awa and the log says who moved it", async () => {
    await sprintTwo();
    const before = await instance("tickets/sprint")("awa", { sprint: 2 });
    expect(before.status).toBe(200);
    const count = (json: Json, state: string) =>
      json.tickets.filter((ticket: Json) => ticket.state === state).length;
    expect(
      ["to_do", "in_progress", "in_review", "done"].map((state) => count(before.json, state)),
    ).toEqual([3, 1, 1, 2]);
    expect(before.json.tickets[0]).toMatchObject({
      key: "TK-111",
      blockedReason: "attend la clé Stripe de test",
      assignee: { id: "moussa", name: "Moussa Keita" },
    });
    expect(before.json.people.map((person: Json) => person.id)).toContain("moussa");

    const moved = await instance("tickets/move")("moussa", {
      ticket: "TK-113",
      state: "in_progress",
      position: 0,
    });
    expect(moved).toMatchObject({ status: 200, json: { key: "TK-113", state: "in_progress" } });
    const after = await instance("tickets/sprint")("awa", { sprint: 2 });
    expect(
      after.json.tickets
        .filter((ticket: Json) => ticket.state === "in_progress")
        .map((ticket: Json) => ticket.key),
    ).toEqual(["TK-113", "TK-112"]);
    const log = (await db.select().from(coreActivity)).filter(
      (entry) => entry.operationId === "tickets.move",
    );
    expect(log).toMatchObject([
      {
        userId: "moussa",
        messageKey: "tickets.log.moved",
        messageParams: { key: "TK-113", state: "in_progress" },
      },
    ]);
  });

  it("keeps a blocked ticket blocked when it moves, flags and clears, and refuses the Designer", async () => {
    await sprintTwo();
    await instance("tickets/move")("awa", { ticket: "TK-111", state: "in_review" });
    const read = await instance("tickets/sprint")("lea", { sprint: 2 });
    expect(read.json.canManage).toBe(false);
    expect(read.json.people).toEqual([]);
    expect(read.json.tickets.find((ticket: Json) => ticket.key === "TK-111")).toMatchObject({
      state: "in_review",
      blockedReason: "attend la clé Stripe de test",
    });
    for (const [operation, input] of [
      ["tickets/move", { ticket: "TK-113", state: "done" }],
      ["tickets/assign", { ticket: "TK-113", assigneeId: "lea" }],
      ["tickets/block", { ticket: "TK-113", reason: "attend" }],
      ["tickets/unblock", { ticket: "TK-111" }],
    ] as const) {
      expect((await instance(operation)("lea", input)).status).toBe(403);
    }
    const blocked = await instance("tickets/block")("moussa", {
      ticket: "TK-113",
      reason: "attend les textes de Marie",
    });
    expect(blocked.json).toMatchObject({ blockedReason: "attend les textes de Marie" });
    const cleared = await instance("tickets/unblock")("moussa", { ticket: "TK-113" });
    expect(cleared.json.blockedReason).toBeNull();
    const given = await instance("tickets/assign")("awa", { ticket: "TK-113", assigneeId: "lea" });
    expect(given.json.assigneeId).toBe("lea");
    const stranger = await instance("tickets/assign")("awa", {
      ticket: "TK-113",
      assigneeId: "nobody",
    });
    expect(stranger.status).toBe(400);
    expect((await instance("tickets/sprint")("marie", { sprint: 2 })).status).toBe(403);
  });
});

/** What a tool answered over MCP, with the person's own agent token (KO-905: the coding agent reads its brief). */
async function toolAs(user: string, name: string, args: Json) {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "versions", "design", "tickets"],
    modules: loadModules(installedModules, [
      "idea",
      "framing",
      "functional",
      "review",
      "versions",
      "design",
      "team",
      "tickets",
    ]),
    messages: [versionsMessages, ticketsMessages],
  });
  const minted = (await (
    await h.app.request(`${PUBLIC_URL}/rpc/agents/createToken`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: { name: `${user}'s agent` } }),
    })
  ).json()) as { json: { token: string } };
  const client = new Client({ name: "test-agent", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${PUBLIC_URL}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${minted.json.token}` } },
      fetch: async (url, init) => h.app.fetch(new Request(url, init)),
    }),
  );
  const result = (await client.callTool({ name, arguments: args })) as CallToolResult;
  await client.close();
  return { error: result.isError === true, json: result.structuredContent as Json };
}

describe("a ticket's page and brief over Postgres (KO-905)", () => {
  it("gives TK-101 with its validated screen, its brief to the agent over MCP, and its history from the log", async () => {
    await validatedScreens();
    await sign();
    await instance("tickets/proposeBreakdown")("awa");
    await instance("tickets/create")("moussa");
    await instance("tickets/move")("moussa", { ticket: "TK-101", state: "in_progress" });
    await instance("tickets/assign")("awa", { ticket: "TK-101", assigneeId: "moussa" });
    await instance("tickets/block")("awa", { ticket: "TK-102", reason: "attend" });

    // The Designer reads the page (read-only): S-01, its title, the drift limit, Moussa without agent yet.
    const page = await instance("tickets/ticket")("lea", { ticket: "TK-101" });
    expect(page).toMatchObject({
      status: 200,
      json: {
        version: { number: "0.1.0", state: "construction" },
        ticket: {
          key: "TK-101",
          state: "in_progress",
          sprint: 1,
          assignee: { id: "moussa", name: "Moussa Keita" },
          agent: null,
        },
        driftLimit: 4,
        screen: { id: "S-01", title: "Accueil du salon", pushed: false },
        canManage: false,
      },
    });

    const brief = await toolAs("moussa", "tickets_brief", { projectId, ticket: "TK-101" });
    expect(brief.error).toBe(false);
    expect(brief.json).toMatchObject({
      key: "TK-101",
      tag: "spec-v0.1.0",
      branch: "tk-101-accueil-du-salon",
      pullRequestTitle: "Accueil du salon (TK-101)",
      commands: ["koklo tickets screen push TK-101"],
      screen: { screen: { id: "S-01" }, driftLimit: 4 },
    });
    // The agent reads in its person’s language, English here (no browser says otherwise).
    expect(brief.json.rules[0]).toMatch(/^Never merge the pull request/);

    // Its history: given, moved, and the creation it was one of; TK-102's block is not in it.
    const history = await instance("tickets/history")("lea", { ticket: "TK-101" });
    expect(history.json.complete).toBe(true);
    expect(history.json.entries.map((entry: Json) => [entry.operationId, entry.text])).toEqual([
      ["tickets.assign", "a attribué TK-101"],
      ["tickets.move", "a passé TK-101 à « En cours »"],
      ["tickets.create", "a créé 14 tickets pour v0.1.0 (TK-101 à TK-114)"],
    ]);
    expect(history.json.entries[0].author).toBe("Awa Diallo");

    expect((await instance("tickets/ticket")("marie", { ticket: "TK-101" })).status).toBe(403);
    expect((await instance("tickets/brief")("awa", { ticket: "TK-999" })).status).toBe(404);
  });
});

/** A person's agent over MCP with one personal token, named as she named it (KO-906: one agent, several calls). */
async function agentOf(user: string, name: string) {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "versions", "design", "tickets"],
    modules: loadModules(installedModules, [
      "idea",
      "framing",
      "functional",
      "review",
      "versions",
      "design",
      "team",
      "tickets",
    ]),
    messages: [versionsMessages, ticketsMessages],
  });
  const minted = (await (
    await h.app.request(`${PUBLIC_URL}/rpc/agents/createToken`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: { name } }),
    })
  ).json()) as { json: { token: string } };
  return async (tool: string, args: Json) => {
    const client = new Client({ name: "test-agent", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${PUBLIC_URL}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${minted.json.token}` } },
        fetch: async (url, init) => h.app.fetch(new Request(url, init)),
      }),
    );
    const result = (await client.callTool({ name: tool, arguments: args })) as CallToolResult;
    await client.close();
    return { error: result.isError === true, json: result.structuredContent as Json };
  };
}

describe("an agent's session on a ticket over Postgres (KO-906, KO-1285)", () => {
  it("takes TK-101, notes the brief it read and the steps it reports, then ends; others are refused", async () => {
    await validatedScreens();
    await sign();
    await instance("tickets/proposeBreakdown")("awa");
    await instance("tickets/create")("moussa");
    const agent = await agentOf("moussa", "Claude Code sur le MacBook de Moussa");

    const mine = await agent("tickets_mine", { projectId });
    expect(mine).toMatchObject({ error: false, json: { sprint: 1, tickets: [] } });
    const taken = await agent("tickets_take", { projectId, ticket: "TK-101" });
    expect(taken).toMatchObject({
      error: false,
      json: { key: "TK-101", state: "in_progress", assigneeId: "moussa", session: true },
    });
    const held = await agent("tickets_mine", { projectId });
    expect(held.json.tickets).toEqual([expect.objectContaining({ key: "TK-101", taken: true })]);

    // Reading the brief is noted in the session (KO-1285); Awa reading it on the screen adds nothing.
    expect((await agent("tickets_brief", { projectId, ticket: "TK-101" })).error).toBe(false);
    expect((await instance("tickets/brief")("awa", { ticket: "TK-101" })).status).toBe(200);
    const reported = await agent("tickets_report", {
      projectId,
      ticket: "TK-101",
      step: "tests_written",
      count: 9,
    });
    expect(reported.json.step.text).toBe("Wrote 9 tests, one per criterion");
    await agent("tickets_report", { projectId, ticket: "TK-101", words: "Je relis l’accueil" });

    const session = await instance("tickets/session")("lea", { ticket: "TK-101" });
    expect(session.status).toBe(200);
    expect(session.json.session).toMatchObject({
      state: "working",
      client: "claude-code",
      person: { id: "moussa", name: "Moussa Keita", role: "dev" },
    });
    expect(session.json.session.steps.map((step: Json) => [step.source, step.text])).toEqual([
      [
        "koklo",
        expect.stringMatching(
          /^A lu TK-101 : \d+ fonctionnalités?, \d+ critères? et l’écran S-01$/,
        ),
      ],
      ["agent", "A écrit 9 tests, un par critère"],
      ["agent", "Je relis l’accueil"],
    ]);

    // The robot on its card, the agent on its page, one agent at work.
    const board = await instance("tickets/sprint")("lea", { sprint: 1 });
    expect(
      board.json.tickets.filter((ticket: Json) => ticket.agent).map((ticket: Json) => ticket.key),
    ).toEqual(["TK-101"]);
    const page = await instance("tickets/ticket")("lea", { ticket: "TK-101" });
    expect(page.json.ticket.agent).toEqual({ client: "claude-code" });
    expect((await instance()("lea")).json.agents).toEqual({ working: 1 });

    // Taken by Moussa: refused to Awa; a Designer's agent cannot take tickets; Karim's agent reports nothing.
    const awa = await instance("tickets/take")("awa", { ticket: "TK-101" });
    expect(awa.status).toBe(409);
    const designer = await agentOf("lea", "Cursor de Léa");
    expect((await designer("tickets_take", { projectId, ticket: "TK-102" })).error).toBe(true);
    const other = await agentOf("awa", "Codex");
    expect(
      (await other("tickets_report", { projectId, ticket: "TK-101", step: "tests_passing" })).error,
    ).toBe(true);

    const ended = await agent("tickets_endSession", { projectId, ticket: "TK-101" });
    expect(ended.error).toBe(false);
    const after = await instance("tickets/session")("lea", { ticket: "TK-101" });
    expect(after.json.session.state).toBe("ended");
    const history = await instance("tickets/history")("lea", { ticket: "TK-101" });
    expect(history.json.entries.map((entry: Json) => entry.operationId)).toEqual([
      "tickets.endSession",
      "tickets.take",
      "tickets.create",
    ]);
    expect((await instance("tickets/session")("marie", { ticket: "TK-101" })).status).toBe(403);
  });
});
