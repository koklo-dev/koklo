import {
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  type Database,
  projects,
  specEntities,
} from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { defineDeliverable, defineModule, productSpace, z } from "@koklo/kit";
import { versionsMessages } from "@koklo/versions";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules, loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-1302: a deliverable declared once, through the Framing folder, the freeze, the Review and the Versions page, over
 * Postgres and the doors. The real Data module comes with KO-1304: this test declares a small one on the engine, over
 * the `data.group` and `data.table` kinds of the spec (KO-1301).
 */

const tables = defineDeliverable({
  module: "data",
  deliverable: "data",
  sections: [{ id: "tables", kind: "list", title: "data.section.tables", item: "data.table" }],
  items: [
    {
      kind: "data.table",
      unit: "table",
      summaryField: "role",
      input: z.object({
        title: z.string(),
        role: z.string().default(""),
        fields: z.array(z.object({ name: z.string(), type: z.string() })).default([]),
      }),
      measures: [
        { unit: "field", count: (table) => (table.fields as unknown[] | undefined)?.length ?? 0 },
      ],
    },
  ],
});

const data = defineModule({
  id: "data",
  name: "Data",
  color: "#c2410c",
  spaces: ["product"],
  permissions: tables.permissions,
  operations: tables.operations,
  entities: tables.entities,
  review: tables.review,
  versionChanges: tables.versionChanges,
  framing: tables.framing,
  requires: ["framing"],
});

let db: Database;
let pool: pg.Pool;
let projectId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, role] of [
    ["awa", "owner"],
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
  // The product space gets the Data app by default with KO-1304; here the test turns it on.
  await db
    .insert(coreSpaceModules)
    .values({ spaceId: space.id, moduleId: "data", organizationId: "org-a" });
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

function instance() {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "functional"],
    modules: loadModules(
      [...installedModules, data],
      ["idea", "framing", "functional", "review", "versions", "team", "data"],
    ),
    messages: [functionalMessages, framingMessages, versionsMessages],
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
  const tool = async (name: string, args: Json) => {
    const created = (await (
      await h.app.request(`${PUBLIC_URL}/rpc/agents/createToken`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-test-user": "awa", origin: PUBLIC_URL },
        body: JSON.stringify({ json: { name: "awa's agent" } }),
      })
    ).json()) as { json: { token: string } };
    const client = new Client({ name: "test-agent", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${PUBLIC_URL}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${created.json.token}` } },
        fetch: async (url, init) => h.app.fetch(new Request(url, init)),
      }),
    );
    const result = (await client.callTool({ name, arguments: args })) as CallToolResult;
    await client.close();
    return result;
  };
  return { call, ok, tool };
}

const fields = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ name: `field_${index + 1}`, type: "text" }));

/** Six tables holding 31 fields, in one group: `toReview` of them as Koklo proposed them. */
async function sixTables(ok: ReturnType<typeof instance>["ok"], toReview = 0) {
  await ok("data.createGroup", { section: "tables", title: "Réservations" });
  for (const [index, count] of [5, 5, 5, 5, 5, 6].entries()) {
    await ok("data.createItem", {
      section: "tables",
      group: "reservations",
      data: { title: `Table ${index + 1}`, fields: fields(count) },
    });
  }
  const rows = await db.select().from(specEntities).where(eq(specEntities.kind, "data.table"));
  for (const row of rows.slice(0, toReview)) {
    await db
      .update(specEntities)
      .set({ data: { ...(row.data as object), proposedBy: "koklo", toReview: true } })
      .where(eq(specEntities.id, row.id));
  }
}

describe("a deliverable declared once (KO-1302)", () => {
  it("is in progress in the folder and counted in the version's contents: 6 tables · 31 fields", async () => {
    const { ok } = instance();
    const before = await ok("framing.overview");
    expect(before.deliverables.find((line: Json) => line.id === "data")).toMatchObject({
      state: "todo",
      measures: [],
    });
    await sixTables(ok);
    const stored = await db
      .select()
      .from(specEntities)
      .where(and(eq(specEntities.kind, "data.table"), eq(specEntities.key, "table_1")));
    expect(stored[0]?.data).toMatchObject({
      id: "table_1",
      group: "reservations",
      addedIn: "0.1.0",
    });

    const overview = await ok("framing.overview");
    const line = overview.deliverables.find((item: Json) => item.id === "data");
    expect(line).toMatchObject({
      state: "in_progress",
      measures: [
        { unit: "table", count: 6 },
        { unit: "field", count: 31 },
      ],
    });
    const page = await ok("versions.get");
    expect(page.contents.find((item: Json) => item.deliverable === "data")).toEqual({
      deliverable: "data",
      state: "in_progress",
      counts: null,
      measures: [
        { unit: "table", count: 6 },
        { unit: "field", count: 31 },
      ],
    });
    // The version's elements list the tables, opening in the Data app.
    const elements = await ok("versions.elements", { version: "0.1.0" });
    expect(elements.elements).toHaveLength(6);
    expect(elements.elements[0]).toMatchObject({
      deliverable: "data",
      id: "table_1",
      title: "Table 1",
      change: "new",
      state: "toFrame",
      open: { app: "data", path: "/tables/table_1" },
    });
  });

  it("refuses to freeze while tables are to review, with the count, then freezes and locks them", async () => {
    const { ok, call } = instance();
    expect((await call("framing.freeze", { deliverable: "data" })).json.data).toMatchObject({
      key: "framing.error.nothingInDeliverable",
    });
    await sixTables(ok, 2);
    const refused = await call("framing.freeze", { deliverable: "data" });
    expect(refused.status).toBe(400);
    expect(refused.json.data).toMatchObject({
      key: "framing.error.toReview",
      params: { count: 2 },
    });

    // The Review reads the module's counts, and accepting the group clears them.
    expect(await ok("data.reviewSummary")).toMatchObject({ toReview: 2, total: 2 });
    const review = await ok("review.overview");
    expect(review.deliverables.find((item: Json) => item.id === "data")).toMatchObject({
      takesPart: true,
      toReview: 2,
    });
    expect(await ok("data.acceptGroup", { group: "tables/reservations" })).toEqual({
      group: "Réservations",
      accepted: 2,
    });

    expect(await ok("framing.freeze", { deliverable: "data" })).toMatchObject({
      deliverable: "data",
      state: "frozen",
      changed: true,
    });
    const write = await call("data.createItem", { section: "tables", data: { title: "Late" } });
    expect(write.status).toBe(400);
    expect(write.json.data).toMatchObject({ key: "kit.deliverable.error.frozen" });
    const elements = await ok("versions.elements", { version: "0.1.0" });
    expect(new Set(elements.elements.map((item: Json) => item.state))).toEqual(new Set(["frozen"]));

    // Set aside only once reopened, and only empty.
    await ok("framing.reopen", { deliverable: "data" });
    const dismissed = await call("framing.dismiss", { deliverable: "data", reason: "Plus tard" });
    expect(dismissed.json.data).toMatchObject({
      key: "framing.error.deliverableNotEmpty",
      params: { count: 6 },
    });
  });

  it("serves every generated operation on the MCP door with the person's permissions", async () => {
    const { ok, tool, call } = instance();
    await sixTables(ok);
    const listed = await tool("data_items", { projectId, section: "tables", page: 1 });
    expect(listed.isError).not.toBe(true);
    expect(listed.structuredContent).toMatchObject({ total: 6, pageSize: 8 });
    // The client holds no permission of the module.
    expect((await call("data.overview", {}, "marie")).status).toBe(403);
  });
});
