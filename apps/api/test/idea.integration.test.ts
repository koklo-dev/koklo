import { type AddressInfo, createServer } from "node:net";
import { serve } from "@hono/node-server";
import {
  coreActivity,
  coreEvents,
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  coreSpaces,
  type Database,
  projects,
  specChanges,
  specEntities,
  syncConflicts,
} from "@koklo/db";
import { idea, ideaMessages } from "@koklo/idea";
import { clientSpace, productSpace } from "@koklo/kit";
import { defaultCodecs } from "@koklo/sync";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { Actor, ApiDeps } from "../src/deps.ts";
import { loadModules } from "../src/modules.ts";
import { createSpace, defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * The idea's write operations (KO-202) on the app's real wiring over Postgres: the three doors (screen, MCP, Koklo agent)
 * give the same answers, a write goes through `writeEntity` (database, change log, git sync requested), and two people
 * saving one page never overwrite each other.
 */

let db: Database;
let pool: pg.Pool;
let base: string;
let stop: () => Promise<void>;
let synced: string[];
let onSync: (projectId: string) => Promise<void> = async () => undefined;
let doors: ReturnType<typeof operationDoorsOf>;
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

const options = {
  authHandler: async () => new Response(null, { status: 204 }),
  authSecret: "unused",
  publicUrl: PUBLIC_URL,
  loginMethods: { github: false, magicLink: false },
};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  const modules = loadModules([idea]);
  onSync = async () => undefined;
  const built = harness(db, {
    as: byHeader,
    modules,
    messages: [ideaMessages],
    onSync: (projectId) => onSync(projectId),
  });
  synced = built.synced;
  const port = await freePort();
  const server = serve({ fetch: built.app.fetch, port });
  base = `http://127.0.0.1:${port}`;
  stop = () => new Promise((resolve) => server.close(() => resolve()));
  doors = operationDoorsOf(
    { db, codecs: defaultCodecs(), requestSync: async () => true } as unknown as ApiDeps,
    { ...options, modules, messages: [ideaMessages] },
  );
});

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close().catch(() => undefined);
  await stop();
});

afterAll(async () => {
  await pool?.end();
});

/** Agence Lune: Awa and Léa write the idea, Marie (Client of Salon Lumière's space) reads it. */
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
  return site.id;
}

interface Page {
  id: string;
  status: string;
  contentMd: string;
  dismissed: boolean;
  version: number | null;
}
type Answer =
  | { page: Page; changed?: boolean }
  | { pages: Page[]; canWrite: boolean; published: { version: number } | null }
  | { version: number; publishedAt: string };
type Failure = { code: string | undefined; key: string | undefined };

/** A call as each door makes it, resolved to the operation's output or the failure's code and message key. */
type Door = (
  user: string,
  operation: string,
  input: Record<string, unknown>,
) => Promise<Answer | Failure>;

const screen: Door = async (user, operation, input) => {
  const response = await fetch(`${base}/rpc/${operation.replace(".", "/")}`, {
    method: "POST",
    headers: { "x-test-user": user, "content-type": "application/json" },
    body: JSON.stringify({ json: input }),
  });
  const body = (await response.json()) as {
    json: Answer & { code?: string; data?: { key?: string } };
  };
  if (response.ok) return body.json;
  return { code: body.json.code, key: body.json.data?.key };
};

async function tokenOf(user: string): Promise<string> {
  const response = await fetch(`${base}/rpc/agents/createToken`, {
    method: "POST",
    headers: { "x-test-user": user, "content-type": "application/json" },
    body: JSON.stringify({ json: { name: `${user}'s agent` } }),
  });
  return ((await response.json()) as { json: { token: string } }).json.token;
}

const mcp: Door = async (user, operation, input) => {
  const client = new Client({ name: "test-agent", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${await tokenOf(user)}` } },
    }),
  );
  clients.push(client);
  const result = (await client.callTool({
    name: operation.replace(".", "_"),
    arguments: input,
  })) as CallToolResult;
  const text = result.content.map((part) => (part.type === "text" ? part.text : "")).join("\n");
  if (result.isError) return { code: undefined, key: text };
  return JSON.parse(text) as Answer;
};

const agent: Door = async (user, operation, input) => {
  const tools = doors.agentTools({ userId: user, organizationId: "lune", request: null });
  const out = await tools[operation.replace(".", "_")]?.execute?.(input, {
    toolCallId: "call",
    messages: [],
    context: {},
  });
  const result = out as {
    status: string;
    output?: Answer;
    error?: { code?: string; key?: string };
  };
  if (result.status === "done" && result.output) return result.output;
  return { code: result.error?.code, key: result.error?.key };
};

const rowOf = async (projectId: string, key: string) =>
  (
    await db
      .select()
      .from(specEntities)
      .where(and(eq(specEntities.projectId, projectId), eq(specEntities.key, key)))
  )[0];

describe("idea.updatePage, idea.dismissPage and idea.restorePage (KO-202)", () => {
  it("writes a page through writeEntity: database row, change log, git sync asked, activity entry", async () => {
    const projectId = await world();
    const saved = await screen("awa", "idea.updatePage", {
      projectId,
      page: "pour-qui",
      contentMd: "Les clientes du salon.",
      baseVersion: null,
    });
    expect(saved).toMatchObject({
      page: { id: "pour-qui", status: "draft", contentMd: "Les clientes du salon.", version: 1 },
    });
    const row = await rowOf(projectId, "pour-qui");
    expect(row).toMatchObject({ kind: "idea-page", version: 1, path: "idea/pour-qui.md" });
    expect(row?.data).toMatchObject({ origin: "user", status: "draft", required: false });
    expect(await db.select().from(specChanges)).toHaveLength(1);
    expect(synced).toContain(projectId);
    expect((await db.select().from(coreActivity)).map((entry) => entry.messageKey)).toEqual([
      "idea.log.pageSaved",
    ]);

    const next = await screen("lea", "idea.updatePage", {
      projectId,
      page: "pour-qui",
      contentMd: "",
      baseVersion: 1,
    });
    expect(next).toMatchObject({ page: { status: "empty", contentMd: "", version: 2 } });
    const read = (await screen("awa", "idea.get", { projectId })) as { pages: Page[] };
    expect(read.pages[1]).toMatchObject({ id: "pour-qui", version: 2, dismissed: false });
  });

  it("serves the same answers on the screen, over MCP and to the Koklo agent", async () => {
    const projectId = await world();
    const doorsInOrder: [string, Door][] = [
      ["besoin", screen],
      ["pour-qui", mcp],
      ["objectifs", agent],
    ];
    for (const [page, door] of doorsInOrder) {
      const saved = await door("awa", "idea.updatePage", {
        projectId,
        page,
        contentMd: `Texte ${page}`,
        baseVersion: null,
      });
      expect(saved).toEqual({
        page: {
          id: page,
          required: page === "besoin",
          status: "draft",
          contentMd: `Texte ${page}`,
          dismissed: false,
          version: 1,
        },
        changed: true,
      });
    }
    const dismissed = await Promise.all(
      doorsInOrder
        .slice(1)
        .map(([page, door]) => door("awa", "idea.dismissPage", { projectId, page })),
    );
    expect(dismissed.map((answer) => (answer as { changed: boolean }).changed)).toEqual([
      true,
      true,
    ]);
    for (const [, door] of doorsInOrder) {
      const read = (await door("marie", "idea.get", { projectId })) as {
        pages: Page[];
        canWrite: boolean;
      };
      expect(read.canWrite).toBe(false);
      // Nothing is published: the client side is given no page at all, and so no dismissed page's text either.
      expect(read.pages).toEqual([]);
      // The team sees them whole.
      const team = (await door("awa", "idea.get", { projectId })) as {
        pages: Page[];
        canWrite: boolean;
      };
      expect(team.canWrite).toBe(true);
      expect(team.pages.map((page) => [page.id, page.dismissed, page.contentMd])).toEqual([
        ["besoin", false, "Texte besoin"],
        ["pour-qui", true, "Texte pour-qui"],
        ["objectifs", true, "Texte objectifs"],
        ["perimetre", false, ""],
        ["concurrence", false, ""],
      ]);
    }
    const restored = await Promise.all(
      doorsInOrder
        .slice(1)
        .map(([page, door]) => door("awa", "idea.restorePage", { projectId, page })),
    );
    expect(restored.map((answer) => (answer as { page: Page }).page.contentMd)).toEqual([
      "Texte pour-qui",
      "Texte objectifs",
    ]);
  });

  it("refuses the second of two writers who saw the same version, and keeps the first one's text", async () => {
    const projectId = await world();
    await screen("awa", "idea.updatePage", {
      projectId,
      page: "besoin",
      contentMd: "Version de départ",
      baseVersion: null,
    });
    const first = await screen("awa", "idea.updatePage", {
      projectId,
      page: "besoin",
      contentMd: "Le texte d'Awa",
      baseVersion: 1,
    });
    const second = await screen("lea", "idea.updatePage", {
      projectId,
      page: "besoin",
      contentMd: "Le texte de Léa",
      baseVersion: 1,
    });
    expect(first).toMatchObject({ page: { version: 2 } });
    expect(second).toEqual({ code: "CONFLICT", key: "kit.error.editedMeanwhile" });
    expect((await rowOf(projectId, "besoin"))?.data).toMatchObject({ contentMd: "Le texte d'Awa" });
    // Léa reads the page again and chooses: her text over Awa's, on top of version 2.
    const kept = await screen("lea", "idea.updatePage", {
      projectId,
      page: "besoin",
      contentMd: "Le texte de Léa",
      baseVersion: 2,
    });
    expect(kept).toMatchObject({ page: { version: 3, contentMd: "Le texte de Léa" } });
    expect(await db.select().from(specChanges)).toHaveLength(3);
  });

  it("treats a first save over a page someone wrote meanwhile as a conflict too", async () => {
    const projectId = await world();
    const input = { projectId, page: "perimetre", contentMd: "Plus tard", baseVersion: null };
    expect(await screen("awa", "idea.updatePage", input)).toMatchObject({ page: { version: 1 } });
    expect(await screen("lea", "idea.updatePage", { ...input, contentMd: "Autre chose" })).toEqual({
      code: "CONFLICT",
      key: "kit.error.editedMeanwhile",
    });
    // The same words are not worth a conflict, nor a new version.
    expect(await screen("lea", "idea.updatePage", input)).toMatchObject({
      changed: false,
      page: { version: 1 },
    });
  });

  it("sets an optional page aside and brings it back with its text; the need cannot be dismissed", async () => {
    const projectId = await world();
    await screen("awa", "idea.updatePage", {
      projectId,
      page: "concurrence",
      contentMd: "Deux salons voisins.",
      baseVersion: null,
    });
    expect(await screen("awa", "idea.dismissPage", { projectId, page: "besoin" })).toEqual({
      code: "BAD_REQUEST",
      key: "idea.error.requiredPage",
    });

    const dismissed = await screen("awa", "idea.dismissPage", { projectId, page: "concurrence" });
    expect(dismissed).toMatchObject({
      changed: true,
      page: { dismissed: true, contentMd: "Deux salons voisins.", version: 2 },
    });
    // The file says so, and reads back as dismissed.
    const stored = (await rowOf(projectId, "concurrence"))?.data as Record<string, unknown>;
    expect(stored.dismissed).toBe(true);
    const codec = defaultCodecs().get("idea-page");
    const file = codec.emit(stored);
    expect(file).toContain("ecartee: true");
    expect(codec.parse("idea/concurrence.md", file)).toMatchObject({
      ok: true,
      data: { dismissed: true },
    });

    // Setting aside twice writes nothing more and has no line in the log.
    const again = await screen("awa", "idea.dismissPage", { projectId, page: "concurrence" });
    expect(again).toMatchObject({ changed: false, page: { version: 2 } });
    const restored = await screen("awa", "idea.restorePage", { projectId, page: "concurrence" });
    expect(restored).toMatchObject({
      changed: true,
      page: { dismissed: false, contentMd: "Deux salons voisins.", version: 3 },
    });
    expect((await rowOf(projectId, "concurrence"))?.data).not.toHaveProperty("dismissed");
    expect(
      await screen("awa", "idea.restorePage", { projectId, page: "concurrence" }),
    ).toMatchObject({ changed: false });
    expect((await db.select().from(coreActivity)).map((entry) => entry.messageKey)).toEqual([
      "idea.log.pageSaved",
      "idea.log.pageDismissed",
      "idea.log.pageRestored",
    ]);

    // A page nobody wrote can be set aside as it is.
    const blank = await screen("awa", "idea.dismissPage", { projectId, page: "perimetre" });
    expect(blank).toMatchObject({
      changed: true,
      page: { id: "perimetre", dismissed: true, status: "empty", version: 1 },
    });
  });

  it("leaves one activity line per person and page in ten minutes, and none for an unchanged text", async () => {
    const projectId = await world();
    const save = (user: string, page: string, contentMd: string, baseVersion: number | null) =>
      screen(user, "idea.updatePage", { projectId, page, contentMd, baseVersion });
    await save("awa", "besoin", "a", null);
    await save("awa", "besoin", "ab", 1);
    await save("awa", "besoin", "abc", 2);
    // Another page, and another person, each have their own line.
    await save("awa", "pour-qui", "x", null);
    await save("lea", "besoin", "abcd", 3);
    const logged = async () =>
      (await db.select().from(coreActivity)).map((entry) => [entry.userId, entry.messageParams]);
    expect(await logged()).toEqual([
      ["awa", { page: "besoin" }],
      ["awa", { page: "pourQui" }],
      ["lea", { page: "besoin" }],
    ]);
    // Every save is in the spec's change log, so nothing is lost.
    expect(await db.select().from(specChanges)).toHaveLength(5);
    // Ten minutes later the same person leaves a new line.
    await db.update(coreActivity).set({ occurredAt: new Date(Date.now() - 11 * 60_000) });
    await save("awa", "besoin", "abcde", 4);
    expect(await logged()).toHaveLength(4);
    // The same text again is no new version, no change-log row, no line.
    const again = await save("awa", "besoin", "abcde", 4);
    expect(again).toMatchObject({ changed: false, page: { version: 5 } });
    expect(await db.select().from(specChanges)).toHaveLength(6);
    expect(await logged()).toHaveLength(4);
  });

  it("asks for the git sync once the save is committed, and a queue that is down does not undo it", async () => {
    const projectId = await world();
    const seen: boolean[] = [];
    onSync = async () => {
      // Read on the pool, outside the operation's transaction: the row is there only if the save committed.
      seen.push((await db.select().from(specEntities)).length === 1);
      throw new Error("queue down");
    };
    const saved = await screen("awa", "idea.updatePage", {
      projectId,
      page: "besoin",
      contentMd: "Texte",
      baseVersion: null,
    });
    expect(saved).toMatchObject({ page: { version: 1 }, changed: true });
    expect(seen).toEqual([true]);
    expect((await rowOf(projectId, "besoin"))?.data).toMatchObject({ contentMd: "Texte" });
    expect(await db.select().from(coreActivity)).toHaveLength(1);
  });

  it("answers CONFLICT when two people set a blank page aside at the same moment", async () => {
    const projectId = await world();
    const answers = await Promise.all(
      ["awa", "lea", "awa", "lea"].map((user) =>
        screen(user, "idea.dismissPage", { projectId, page: "perimetre" }),
      ),
    );
    const failures = answers.filter((answer) => "code" in answer);
    // Whoever lost the race is told the page was edited meanwhile, never an internal error.
    for (const failure of failures) {
      expect(failure).toEqual({ code: "CONFLICT", key: "kit.error.editedMeanwhile" });
    }
    expect(answers.some((answer) => "page" in answer && answer.changed === true)).toBe(true);
    expect((await rowOf(projectId, "perimetre"))?.version).toBe(1);
  });

  it("refuses the idea to a client once the Idea is off in her space, whatever she is shared", async () => {
    const projectId = await world();
    const [salon] = await db.select().from(coreSpaces).where(eq(coreSpaces.template, "client"));
    expect(await screen("marie", "idea.get", { projectId })).toMatchObject({
      pages: expect.any(Array),
    });
    await db
      .delete(coreSpaceModules)
      .where(
        and(eq(coreSpaceModules.spaceId, salon?.id ?? ""), eq(coreSpaceModules.moduleId, "idea")),
      );
    expect(await screen("marie", "idea.get", { projectId })).toMatchObject({
      code: expect.stringMatching(/FORBIDDEN|NOT_FOUND/),
    });
    // The agency's own space still holds it.
    expect(await screen("awa", "idea.get", { projectId })).toMatchObject({
      pages: expect.any(Array),
    });
  });

  it("lets the client side read the idea and refuses its writes", async () => {
    const projectId = await world();
    expect(await screen("marie", "idea.get", { projectId })).toMatchObject({
      pages: expect.any(Array),
    });
    const write = { projectId, page: "besoin", contentMd: "Non", baseVersion: null };
    expect(await screen("marie", "idea.updatePage", write)).toMatchObject({ code: "FORBIDDEN" });
    expect(
      await screen("marie", "idea.dismissPage", { projectId, page: "objectifs" }),
    ).toMatchObject({ code: "FORBIDDEN" });
    expect(await db.select().from(specEntities)).toEqual([]);
  });
});

describe("idea.publish (KO-203)", () => {
  const writeIdea = async (projectId: string, pages: Record<string, string>) => {
    for (const [page, contentMd] of Object.entries(pages)) {
      await screen("awa", "idea.updatePage", { projectId, page, contentMd, baseVersion: null });
    }
  };
  const doors3: [string, Door][] = [
    ["the screen", screen],
    ["MCP", mcp],
    ["the Koklo agent", agent],
  ];

  it.each(doors3)(
    "publishes over %s: version 1, event, log, spec file, git sync asked",
    async (_name, door) => {
      const projectId = await world();
      const empty = await door("awa", "idea.publish", { projectId });
      expect(JSON.stringify(empty)).toContain("idea.error.needRequired");
      expect(await db.select().from(coreEvents)).toEqual([]);

      await writeIdea(projectId, { besoin: "Réserver en ligne.", "pour-qui": "Les clientes." });
      synced.length = 0;
      const out = await door("awa", "idea.publish", { projectId });
      expect(out).toMatchObject({ version: 1, publishedAt: expect.any(String) });

      const row = await rowOf(projectId, "1");
      expect(row).toMatchObject({ kind: "idea-version", version: 1, path: "idea/versions/1.yaml" });
      expect(row?.data).toMatchObject({
        number: 1,
        pages: [
          { id: "besoin", contentMd: "Réserver en ligne." },
          { id: "pour-qui", contentMd: "Les clientes." },
        ],
      });
      // The agent's door of this test has its own sync port; the other two share the harness's.
      if (door !== agent) expect(synced).toContain(projectId);
      const events = await db.select().from(coreEvents);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        name: "idea.published",
        payload: { projectId, version: 1 },
      });
      const log = (await db.select().from(coreActivity)).filter(
        (entry) => entry.messageKey === "idea.log.published",
      );
      expect(log).toMatchObject([{ userId: "awa", messageParams: { version: "1" } }]);

      // Published once: a second call is told so, and nothing more is written.
      expect(JSON.stringify(await door("awa", "idea.publish", { projectId }))).toContain(
        "idea.error.alreadyPublished",
      );
      expect(await db.select().from(coreEvents)).toHaveLength(1);
    },
  );

  it("refuses Léa, a Designer, on every door, and the client side too; nothing is written", async () => {
    const projectId = await world();
    await writeIdea(projectId, { besoin: "Réserver en ligne." });
    for (const user of ["lea", "marie"]) {
      for (const [, door] of doors3) {
        const refused = await door(user, "idea.publish", { projectId });
        expect(JSON.stringify(refused)).toContain("kit.error.permissionHeldBy");
      }
    }
    expect(await db.select().from(coreEvents)).toEqual([]);
    expect(await rowOf(projectId, "1")).toBeUndefined();
    // Léa still writes the idea: only publishing is held back.
    expect(
      await screen("lea", "idea.updatePage", {
        projectId,
        page: "pour-qui",
        contentMd: "Les clientes.",
        baseVersion: null,
      }),
    ).toMatchObject({ changed: true });
  });

  it("gives Marie Besoin, Pour qui and Objectifs as published, never Périmètre nor Concurrence, on every door", async () => {
    const projectId = await world();
    await writeIdea(projectId, {
      besoin: "Réserver en ligne.",
      "pour-qui": "Les clientes.",
      objectifs: "Moins de rendez-vous manqués.",
      perimetre: "SECRET-PERIMETRE",
      concurrence: "SECRET-CONCURRENCE",
    });
    expect(await screen("marie", "idea.get", { projectId })).toMatchObject({
      pages: [],
      published: null,
    });
    expect(await screen("awa", "idea.publish", { projectId })).toMatchObject({ version: 1 });
    // The team keeps writing: what Marie reads is the frozen version.
    await screen("awa", "idea.updatePage", {
      projectId,
      page: "besoin",
      contentMd: "Texte modifié après.",
      baseVersion: 1,
    });
    for (const [, door] of doors3) {
      const read = await door("marie", "idea.get", { projectId });
      expect(read).toMatchObject({ canWrite: false, published: { version: 1 } });
      const pages = (read as { pages: Page[] }).pages;
      expect(pages.map((page) => [page.id, page.contentMd])).toEqual([
        ["besoin", "Réserver en ligne."],
        ["pour-qui", "Les clientes."],
        ["objectifs", "Moins de rendez-vous manqués."],
      ]);
      expect(JSON.stringify(read)).not.toMatch(/SECRET|modifié/);
      const team = (await door("lea", "idea.get", { projectId })) as { pages: Page[] };
      expect(team.pages.map((page) => page.contentMd)).toContain("SECRET-PERIMETRE");
    }
  });

  it("refuses Marie both idea kinds through functional.listEntities, and hides their conflicts, on every door", async () => {
    const projectId = await world();
    await writeIdea(projectId, { besoin: "Réserver en ligne.", perimetre: "SECRET-PERIMETRE" });
    expect(await screen("awa", "idea.publish", { projectId })).toMatchObject({ version: 1 });
    const page = await rowOf(projectId, "perimetre");
    const frozen = await rowOf(projectId, "1");
    if (!page || !frozen) throw new Error("rows");
    for (const entity of [page, frozen]) {
      await db.insert(syncConflicts).values({
        projectId,
        entityId: entity.id,
        base: entity.data,
        ours: entity.data,
        theirs: { changed: "SECRET-THEIRS" },
        theirsSha: "abc",
        fields: ["*"],
      });
    }
    for (const [, door] of doors3) {
      for (const kind of ["idea-page", "idea-version"]) {
        const refused = await door("marie", "functional.listEntities", { projectId, kind });
        expect(JSON.stringify(refused)).toContain("kit.error.unknownKind");
        expect(JSON.stringify(refused)).not.toMatch(/SECRET|Réserver/);
      }
      // The conflicts are the agency's: the client side is refused them, so nothing of the pages comes with them.
      expect(JSON.stringify(await door("marie", "conflicts.list", { projectId }))).toContain(
        "FORBIDDEN",
      );
      const team = (await door("awa", "conflicts.list", { projectId })) as unknown as unknown[];
      expect(team).toHaveLength(2);
    }
  });

  it("refuses Léa, who holds functional.write, the creation, edit and deletion of idea kinds", async () => {
    const projectId = await world();
    await writeIdea(projectId, { besoin: "Réserver en ligne." });
    expect(await screen("awa", "idea.publish", { projectId })).toMatchObject({ version: 1 });
    const frozen = await rowOf(projectId, "1");
    for (const [, door] of doors3) {
      const calls: [string, Record<string, unknown>][] = [
        ["functional.deleteEntity", { projectId, kind: "idea-version", key: "1", baseVersion: 1 }],
        [
          "functional.updateEntity",
          { projectId, kind: "idea-version", key: "1", baseVersion: 1, data: frozen?.data },
        ],
        [
          "functional.createEntity",
          {
            projectId,
            kind: "idea-version",
            data: { number: 2, publishedAt: "2026-02-03T10:00:00.000Z", pages: [] },
          },
        ],
        [
          "functional.deleteEntity",
          { projectId, kind: "idea-page", key: "besoin", baseVersion: 1 },
        ],
      ];
      for (const [operation, input] of calls) {
        expect(JSON.stringify(await door("lea", operation, input))).toContain(
          "kit.error.unknownKind",
        );
      }
    }
    expect(await rowOf(projectId, "1")).toMatchObject({ deletedAt: null, version: 1 });
    expect(await rowOf(projectId, "2")).toBeUndefined();
    expect(await rowOf(projectId, "besoin")).toMatchObject({ deletedAt: null });
  });
});
