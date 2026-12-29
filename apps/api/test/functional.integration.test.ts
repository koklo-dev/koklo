import type { Database } from "@koklo/db";
import { coreRoleGrants, coreShares, projects, projectVersions, specEntities } from "@koklo/db";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { defaultCodecs, syncProject } from "@koklo/sync";
import { MemoryGit } from "@koklo/sync/testing";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-403: the Functional spec's operations over Postgres, their permissions, git and the preview flag. */
let db: Database;
let pool: pg.Pool;
let projectId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, role] of [
    ["awa", "owner"],
    ["lea", "designer"],
    ["marie", "client"],
  ] as const) {
    await seedMember(db, { id, name: id }, { id: "org-a", role });
    await grantLegacyRole(db, { organizationId: "org-a", userId: id, role });
    people[id] = {
      id,
      name: id,
      email: `${id}@example.com`,
      image: null,
      organizationId: "org-a",
      role,
    };
  }
  const space = await defaultSpaceOf(db, "org-a", productSpace, "awa");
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
  // The client is on the project, so it exists for her: what refuses her is the permission, not a hidden project.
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

function instance(
  previewModules: readonly ("framing" | "functional")[] = ["framing", "functional"],
) {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules,
    messages: [functionalMessages],
  });
  const call = async (operation: string, input: Json = {}, user = "awa") => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation.replace(".", "/")}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: { projectId, ...input } }),
    });
    const body = (await response.json().catch(() => ({}))) as { json?: Json };
    return { status: response.status, json: body.json as Json };
  };
  const ok = async (operation: string, input: Json = {}, user = "awa") => {
    const out = await call(operation, input, user);
    expect(out, `${operation}: ${JSON.stringify(out.json)}`).toMatchObject({ status: 200 });
    return out.json;
  };
  const tokenOf = async (user: string) =>
    (
      await h.app.request(`${PUBLIC_URL}/rpc/agents/createToken`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
        body: JSON.stringify({ json: { name: `${user}'s agent` } }),
      })
    ).json() as Promise<{ json: { token: string } }>;
  const tool = async (user: string, name: string, args: Json) => {
    const client = new Client({ name: "test-agent", version: "1.0.0" });
    const { json } = await tokenOf(user);
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${PUBLIC_URL}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${json.token}` } },
        fetch: async (url, init) => h.app.fetch(new Request(url, init)),
      }),
    );
    const result = (await client.callTool({ name, arguments: args })) as CallToolResult;
    await client.close();
    answered = result.structuredContent ?? result.content;
    return result.isError === true;
  };
  /** What the last tool answered. */
  let answered: unknown;
  return { h, call, ok, tool, answer: () => JSON.stringify(answered) };
}

const sync = (memory: MemoryGit) =>
  syncProject(
    { db, codecs: defaultCodecs(), git: memory, versioned: true, functional: true },
    projectId,
  );
const specFiles = (memory: MemoryGit) =>
  [...memory.files().keys()].filter((path) => path.startsWith("functional/")).sort();

describe("the Functional spec written by hand (KO-403)", () => {
  it("creates a group, which is listed with nothing in it", async () => {
    const { ok } = instance();
    await ok("functional.createGroup", { title: "Prestations" });
    const spec = await ok("functional.list");
    expect(spec.groups).toMatchObject([
      { id: "prestations", title: "Prestations", featureCount: 0, criteriaCount: 0 },
    ]);
    expect(spec.versions).toMatchObject([{ number: "0.1.0", current: true, signed: false }]);
  });

  it("numbers features in the project and criteria in their feature", async () => {
    const { ok } = instance();
    await ok("functional.createGroup", { title: "Paiement de l'acompte" });
    await ok("functional.createGroup", { title: "Rappels" });
    const group = "paiement-de-l-acompte";
    const first = await ok("functional.createFeature", {
      group,
      title: "Payer un acompte",
      criteria: ["Un.", "Deux.", "Trois."],
    });
    expect(first.feature).toMatchObject({
      id: "F-001",
      plannedFor: "0.1.0",
      addedIn: "0.1.0",
      criteria: [{ id: "C1" }, { id: "C2" }, { id: "C3" }],
    });
    const second = await ok("functional.createFeature", { group: "rappels", title: "E-mail" });
    expect(second.feature.id).toBe("F-002");

    const changed = await ok("functional.updateFeature", {
      feature: "F-001",
      baseVersion: first.feature.version,
      criteria: [...first.feature.criteria, { text: "Quatre." }],
    });
    expect(changed.feature.criteria.at(-1)).toEqual({ id: "C4", text: "Quatre." });
    const spec = await ok("functional.list");
    expect(spec.groups[0]).toMatchObject({ featureCount: 1, criteriaCount: 4 });

    // A deleted feature keeps its number.
    await ok("functional.deleteFeature", { feature: "F-002", baseVersion: 1 });
    const third = await ok("functional.createFeature", { group, title: "Être remboursée" });
    expect(third.feature.id).toBe("F-003");
  });

  it("refuses a change on an older version of the feature", async () => {
    const { ok, call } = instance();
    await ok("functional.createGroup", { title: "Rappels" });
    await ok("functional.createFeature", { group: "rappels", title: "E-mail" });
    await ok("functional.updateFeature", {
      feature: "F-001",
      baseVersion: 1,
      summary: "La veille.",
    });
    const stale = await call("functional.updateFeature", {
      feature: "F-001",
      baseVersion: 1,
      summary: "Le matin.",
    });
    expect(stale.status).toBe(409);
    expect(stale.json.data.key).toBe("kit.error.editedMeanwhile");
  });

  it("plans a feature for v0.2.0: v0.1.0 no longer lists it and git says planned_for: v0.2.0", async () => {
    const { ok, call } = instance();
    await ok("versions.create", { title: "Payer en ligne" });
    await ok("functional.createGroup", { title: "Paiement" });
    await ok("functional.createFeature", {
      group: "paiement",
      title: "Payer un acompte",
      criteria: ["Le montant s'affiche."],
    });
    const memory = new MemoryGit();
    await sync(memory);
    const file = "functional/paiement/F-001-payer-un-acompte.md";
    expect(specFiles(memory)).toEqual(["functional/paiement/_group.md", file].sort());
    expect(memory.files().get(file)).toContain("planned_for: v0.1.0");

    await ok("functional.updateFeature", { feature: "F-001", baseVersion: 1, plannedFor: "0.2.0" });
    expect((await ok("functional.list", { version: "0.1.0" })).features).toEqual([]);
    expect((await ok("functional.list", { version: "0.2.0" })).features).toHaveLength(1);
    await sync(memory);
    expect(memory.files().get(file)).toContain("planned_for: v0.2.0");
    expect(
      (
        await call("functional.updateFeature", {
          feature: "F-001",
          baseVersion: 2,
          plannedFor: "9.0.0",
        })
      ).status,
    ).toBe(400);
  });

  it("moves a feature to another group: its file follows, and it keeps its number", async () => {
    const { ok } = instance();
    await ok("functional.createGroup", { title: "Rappels" });
    await ok("functional.createGroup", { title: "Agenda" });
    await ok("functional.createFeature", { group: "rappels", title: "E-mail" });
    const memory = new MemoryGit();
    await sync(memory);
    await ok("functional.moveFeature", { feature: "F-001", baseVersion: 1, group: "agenda" });
    await sync(memory);
    expect(specFiles(memory)).toEqual([
      "functional/agenda/F-001-e-mail.md",
      "functional/agenda/_group.md",
      "functional/rappels/_group.md",
    ]);
    const [row] = await db.select().from(specEntities).where(eq(specEntities.key, "F-001"));
    expect(row?.path).toBe("functional/agenda/F-001-e-mail.md");
    // Nothing left to say: the next sync makes no commit.
    const head = memory.headSha;
    await sync(memory);
    expect(memory.headSha).toBe(head);
  });

  it("reads back what is pushed, a feature moved by hand included", async () => {
    const { ok } = instance();
    await ok("functional.createGroup", { title: "Rappels" });
    await ok("functional.createGroup", { title: "Agenda" });
    await ok("functional.createFeature", { group: "rappels", title: "E-mail", criteria: ["Un."] });
    const memory = new MemoryGit();
    await sync(memory);
    const from = "functional/rappels/F-001-e-mail.md";
    const content = memory.files().get(from)!;
    memory.push({
      [from]: null,
      "functional/agenda/F-001-e-mail.md": content.replace("Un.", "Deux."),
    });
    await sync(memory);
    const out = await ok("functional.get", { feature: "F-001" });
    expect(out.feature).toMatchObject({
      group: "agenda",
      plannedFor: "0.1.0",
      criteria: [{ id: "C1", text: "Deux." }],
    });
  });

  it("deletes a group with its features, and their files", async () => {
    const { ok } = instance();
    await ok("functional.createGroup", { title: "Rappels" });
    await ok("functional.createFeature", { group: "rappels", title: "E-mail" });
    const memory = new MemoryGit();
    await sync(memory);
    const out = await ok("functional.deleteGroup", { group: "rappels", baseVersion: 1 });
    expect(out).toMatchObject({ title: "Rappels", features: 1 });
    await sync(memory);
    expect(specFiles(memory)).toEqual([]);
    expect((await ok("functional.list")).groups).toEqual([]);
    // The folder of a deleted group is not reused.
    expect((await ok("functional.createGroup", { title: "Rappels" })).group.id).toBe("rappels-2");
  });

  it("logs what was done", async () => {
    const { ok } = instance();
    await ok("functional.createGroup", { title: "Rappels" });
    await ok("functional.createFeature", { group: "rappels", title: "E-mail" });
    const log = await ok("activity.list");
    expect(log.items).toHaveLength(2);
  });

  it("lets Léa, a Designer, write (the roles board), and gives the client side nothing", async () => {
    const { ok, call } = instance();
    await ok("functional.createGroup", { title: "Rappels" }, "lea");
    await ok("functional.createFeature", { group: "rappels", title: "E-mail" }, "lea");
    expect(await ok("functional.list", {}, "marie")).toEqual({
      canWrite: false,
      versions: [],
      version: null,
      groups: [],
      features: [],
      toReview: 0,
      proposal: null,
      total: 0,
      page: 1,
      pageSize: null,
    });
    expect((await call("functional.get", { feature: "F-001" }, "marie")).status).toBe(404);
    expect((await call("functional.createGroup", { title: "x" }, "marie")).status).toBe(403);
  });

  it("serves the same operations to an agent over MCP, with the person's permissions", async () => {
    const { tool, ok } = instance();
    await ok("functional.createGroup", { title: "Rappels" });
    const input = { projectId, group: "rappels", title: "E-mail" };
    expect(await tool("awa", "functional_createFeature", input)).toBe(false);
    expect(await tool("marie", "functional_createFeature", input)).toBe(true);
    expect((await ok("functional.list")).features).toHaveLength(1);
  });
});

describe("a group read as a list (KO-404)", () => {
  async function filled() {
    const made = instance();
    await made.ok("versions.create", { title: "Payer en ligne" });
    await made.ok("functional.createGroup", { title: "Prestations" });
    await made.ok("functional.createGroup", { title: "Reservation" });
    for (let index = 1; index <= 15; index += 1) {
      await made.ok("functional.createFeature", {
        group: index <= 3 ? "prestations" : "reservation",
        title: `Feature ${index}`,
        criteria: ["One."],
        ...(index === 15 ? { plannedFor: "0.2.0" } : {}),
      });
    }
    return made;
  }
  const ids = (out: Json) => out.features.map((feature: Json) => feature.id);
  const page = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => `F-${String(from + i).padStart(3, "0")}`);

  it("pages a group by ten on the screen's door, with totals", async () => {
    const { ok } = await filled();
    const first = await ok("functional.list", { group: "reservation", page: 1 });
    expect(ids(first)).toEqual(page(4, 13));
    expect(first).toMatchObject({ total: 12, page: 1, pageSize: 10 });
    const second = await ok("functional.list", { group: "reservation", page: 2 });
    expect(ids(second)).toEqual(["F-014", "F-015"]);
  });

  it("filters on the planned version, counts included", async () => {
    const { ok } = await filled();
    const out = await ok("functional.list", { group: "reservation", version: "0.2.0", page: 1 });
    expect(ids(out)).toEqual(["F-015"]);
    expect(out).toMatchObject({ total: 1, version: "0.2.0" });
    // Prestations holds only v0.1.0 features: a version's list leaves it out (KO-604, FinParFonctionnelV2).
    expect(out.groups).toMatchObject([{ id: "reservation", featureCount: 1, criteriaCount: 1 }]);
    expect(await ok("functional.list", { version: "current" })).toMatchObject({ total: 14 });
  });

  it("takes the same filters over MCP", async () => {
    const { tool, answer } = await filled();
    const input = { projectId, group: "reservation", version: "0.1.0", page: 2, pageSize: 5 };
    expect(await tool("awa", "functional_list", input)).toBe(false);
    expect(answer()).toContain("F-009");
    expect(answer()).not.toContain("F-008");
    expect(answer()).not.toContain("F-014");
  });

  it("refuses a page size past the limit", async () => {
    const { call } = await filled();
    expect((await call("functional.list", { pageSize: 500 })).status).toBe(400);
  });
});

describe("searching the features (KO-406)", () => {
  async function written() {
    const made = instance();
    await made.ok("functional.createGroup", { title: "Réservation d’un créneau" });
    await made.ok("functional.createGroup", { title: "Paiement de l’acompte" });
    const add = (group: string, title: string, more: Json = {}) =>
      made.ok("functional.createFeature", { group, title, ...more });
    await add("reservation-d-un-creneau", "Annuler depuis l’e-mail");
    await add("paiement-de-l-acompte", "Être remboursée", {
      criteria: ["Si elle annule plus de 24 h avant."],
    });
    await add("paiement-de-l-acompte", "Payer un acompte", { summary: "Elle paie 10 €." });
    return made;
  }
  const ids = (out: Json) => out.features.map((feature: Json) => feature.id);

  it("finds titles, summaries, criteria and numbers, case and accents aside", async () => {
    const { ok } = await written();
    const out = await ok("functional.search", { query: "ANNUL" });
    expect(ids(out)).toEqual(["F-001", "F-002"]);
    expect(out).toMatchObject({ total: 2, groupCount: 2, page: 1, pageSize: 10 });
    expect(out.features[1]).toMatchObject({
      groupTitle: "Paiement de l’acompte",
      plannedFor: "0.1.0",
      state: "written",
    });
    expect(ids(await ok("functional.search", { query: "remboursee" }))).toEqual(["F-002"]);
    expect(ids(await ok("functional.search", { query: "l'e-mail" }))).toEqual(["F-001"]);
    expect(ids(await ok("functional.search", { query: "elle paie" }))).toEqual(["F-003"]);
    expect(ids(await ok("functional.search", { query: "f-003" }))).toEqual(["F-003"]);
    expect(await ok("functional.search", { query: "fidélité" })).toMatchObject({
      features: [],
      items: [],
      total: 0,
      groupCount: 0,
    });
  });

  it("pages by ten with totals", async () => {
    const { ok } = await written();
    for (let index = 1; index <= 11; index += 1) {
      await ok("functional.createFeature", {
        group: "reservation-d-un-creneau",
        title: `Annulation ${index}`,
      });
    }
    const first = await ok("functional.search", { query: "annul" });
    expect(first).toMatchObject({ total: 13, page: 1, groupCount: 2 });
    expect(first.features).toHaveLength(10);
    expect(ids(await ok("functional.search", { query: "annul", page: 2 }))).toEqual([
      "F-012",
      "F-013",
      "F-014",
    ]);
  });

  it("gives search ⌘K the features with their group", async () => {
    const { ok } = await written();
    const out = await ok("search.query", { query: "remboursée" });
    expect(out.groups).toEqual([
      {
        module: "functional",
        items: [
          {
            id: "F-002",
            title: "Être remboursée",
            detail: {
              key: "functional.search.where",
              params: { number: "F-002", group: "Paiement de l’acompte" },
            },
            app: "functional",
            path: "/feature/F-002",
          },
        ],
      },
    ]);
  });

  it("answers an agent over MCP, and gives the client side nothing", async () => {
    const { tool, answer, ok } = await written();
    expect(await tool("awa", "functional_search", { projectId, query: "annul" })).toBe(false);
    expect(answer()).toContain("F-002");
    expect(await ok("functional.search", { query: "annul" }, "marie")).toMatchObject({
      features: [],
      items: [],
      total: 0,
    });
    expect((await ok("search.query", { query: "annul" }, "marie")).groups).toEqual([]);
  });
});

describe("concurrent writes (KO-403)", () => {
  it("gives two features added at once distinct numbers", async () => {
    const { ok } = instance();
    await ok("functional.createGroup", { title: "Rappels" });
    const add = (title: string) => ok("functional.createFeature", { group: "rappels", title });
    const made = await Promise.all([add("E-mail"), add("SMS")]);
    expect(made.map((out) => out.feature.id).sort()).toEqual(["F-001", "F-002"]);
  });

  it("gives two groups of one title their own folder and position", async () => {
    const { ok } = instance();
    const add = () => ok("functional.createGroup", { title: "Rappels" });
    const made = await Promise.all([add(), add()]);
    expect(made.map((out) => out.group.id).sort()).toEqual(["rappels", "rappels-2"]);
    const rows = await db.select().from(specEntities);
    expect(rows.map((row) => row.data.position).sort()).toEqual([1, 2]);
  });

  it("leaves no feature in a group deleted while one is added to it", async () => {
    const { ok, call } = instance();
    await ok("functional.createGroup", { title: "Rappels" });
    await Promise.all([
      call("functional.createFeature", { group: "rappels", title: "E-mail" }),
      call("functional.deleteGroup", { group: "rappels", baseVersion: 1 }),
    ]);
    const spec = await ok("functional.list");
    expect(spec).toMatchObject({ groups: [], features: [] });
  });
});

describe("another project and another organization (KO-403)", () => {
  /** A second project of Awa's organization, and a person of another one. */
  async function elsewhere() {
    const [own] = await db.select().from(projects).where(eq(projects.id, projectId));
    const [second] = await db
      .insert(projects)
      .values({
        organizationId: "org-a",
        spaceId: own!.spaceId,
        name: "Vitrine",
        repoOwner: "atelier",
        repoName: "vitrine",
      })
      .returning();
    await seedMember(db, { id: "zoe", name: "zoe" }, { id: "org-b", role: "owner" });
    await grantLegacyRole(db, { organizationId: "org-b", userId: "zoe", role: "owner" });
    people.zoe = {
      id: "zoe",
      name: "zoe",
      email: "zoe@example.com",
      image: null,
      organizationId: "org-b",
      role: "owner",
    };
    return second!.id;
  }

  const attempts = [
    ["functional.get", { feature: "F-001" }],
    ["functional.updateFeature", { feature: "F-001", baseVersion: 1, title: "x" }],
    ["functional.moveFeature", { feature: "F-001", baseVersion: 1, group: "rappels" }],
    ["functional.deleteFeature", { feature: "F-001", baseVersion: 1 }],
    ["functional.updateGroup", { group: "rappels", baseVersion: 1, title: "x" }],
    ["functional.deleteGroup", { group: "rappels", baseVersion: 1 }],
    ["functional.createFeature", { group: "rappels", title: "x" }],
  ] as const;

  async function filled() {
    const made = instance();
    await made.ok("functional.createGroup", { title: "Rappels" });
    await made.ok("functional.createFeature", { group: "rappels", title: "E-mail" });
    return { ...made, second: await elsewhere() };
  }

  const untouched = async () => {
    const rows = await db.select().from(specEntities);
    expect(rows.map((row) => [row.version, row.deletedAt])).toEqual([
      [1, null],
      [1, null],
    ]);
  };

  it("finds nothing through the screen", async () => {
    const { call, second } = await filled();
    for (const [operation, input] of attempts) {
      const own = await call(operation, { ...input, projectId: second });
      expect(own.status, `${operation} in another project`).toBe(404);
      const theirs = await call(operation, input, "zoe");
      expect([403, 404], `${operation} from another organization`).toContain(theirs.status);
    }
    expect((await call("functional.list", {}, "zoe")).status).toBe(404);
    await untouched();
  });

  it("finds nothing over MCP", async () => {
    const { tool, second } = await filled();
    for (const [operation, input] of attempts) {
      const name = operation.replace(".", "_");
      expect(await tool("awa", name, { ...input, projectId: second }), name).toBe(true);
      expect(await tool("zoe", name, { ...input, projectId }), name).toBe(true);
    }
    await untouched();
  });
});

describe("the preview flag (KO-403)", () => {
  it("keeps the temporary Functional operations of v0.1.0 without it, and replaces them with it", async () => {
    const { ok, call } = instance([]);
    expect((await call("functional.list")).status).toBe(404);
    expect((await call("functional.search", { query: "annul" })).status).toBe(404);
    expect((await call("search.query", { query: "annul" })).json.groups).toEqual([]);
    await ok("functional.createEntity", { kind: "feature", data: legacy });
    const listed = await ok("functional.listEntities", { kind: "feature" });
    expect(listed.items).toHaveLength(1);
    // The legacy feature is still planned for the current version.
    const [row] = await db.select().from(specEntities);
    const [version] = await db.select().from(projectVersions);
    expect(row?.plannedVersionId).toBe(version!.id);

    const on = instance();
    expect((await on.call("functional.listEntities", { kind: "feature" })).status).toBe(404);
    expect((await on.call("functional.list")).status).toBe(200);
  });
});

const legacy = {
  id: "F-001",
  titre: "Ancienne",
  statut: "brouillon",
  priorite: "must",
  tables: [],
  endpoints: [],
  ecrans: [],
  roles: [],
  regles: [],
  nfr: [],
  description: "Une description.",
  criteres: [],
};
