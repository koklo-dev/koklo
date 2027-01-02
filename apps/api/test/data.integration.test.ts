import { DATA_CARDINALITIES, DATA_FIELD_TYPES, dataMessages, SALON_TABLES } from "@koklo/data";
import { coreRoleGrants, coreShares, type Database, projects, specEntities } from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { productSpace } from "@koklo/kit";
import { KOKLO_PROPOSAL_ANSWERS, SimulatedLlm } from "@koklo/llm/testing";
import {
  DATA_CARDINALITIES as FORMAT_CARDINALITIES,
  DATA_FIELD_TYPES as FORMAT_TYPES,
} from "@koklo/schema";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules, loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-1304: the Data app over Postgres and the screen's door. The salon's 6 tables in 4 domains are written by hand, in
 * an order that lets each reference name a table that exists; the diagram reads them; a reference to a table removed
 * refuses the save with the field's name; the client reaches none of it.
 */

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

function instance(options: { llm?: boolean } = {}) {
  const h = harness(db, {
    ...(options.llm ? { llm: new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS) } : {}),
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "data"],
    modules: loadModules(installedModules, ["idea", "framing", "team", "data"]),
    messages: [framingMessages, dataMessages],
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
  return { call, ok };
}

/** The salon's tables, written so that every table a field names already exists. */
const ORDER = [
  "clientes",
  "consentements",
  "categories",
  "prestations",
  "employees",
  "horaires",
  "creneaux",
  "fermetures",
  "rendez_vous",
  "rappels_sms",
  "acomptes",
  "remboursements",
];

async function salon(ok: ReturnType<typeof instance>["ok"]) {
  for (const title of ["Clientes", "Réservations", "Salon", "Messages", "Paiements"]) {
    await ok("data.createGroup", { section: "tables", title });
  }
  for (const id of ORDER) {
    const { group, title, role, fields, relations } = SALON_TABLES.find(
      (table) => table.id === id,
    )!;
    await ok("data.createItem", {
      section: "tables",
      group,
      id,
      data: { title, role, fields, relations },
    });
  }
}

describe("the Data app (KO-1304)", () => {
  it("draws the salon's 5 domains and opens creneaux's sheet from them", async () => {
    const { ok } = instance();
    await salon(ok);
    const diagram = await ok("data.diagram");
    expect(diagram.tables).toBe(12);
    expect(
      diagram.domains.map((domain: Json) => [domain.title, domain.tables.map((t: Json) => t.id)]),
    ).toEqual([
      ["Clientes", ["clientes", "consentements"]],
      ["Réservations", ["creneaux", "fermetures", "rendez_vous"]],
      ["Salon", ["categories", "employees", "horaires", "prestations"]],
      ["Messages", ["rappels_sms"]],
      ["Paiements", ["acomptes", "remboursements"]],
    ]);
    expect(diagram.ungrouped).toEqual([]);
    expect(diagram.links).toContainEqual({
      from: "rendez_vous",
      to: "employees",
      cardinality: "n-1",
      optional: true,
      field: "employee_id",
    });
    expect(diagram.links).toContainEqual({
      from: "acomptes",
      to: "rendez_vous",
      cardinality: "1-1",
      optional: false,
      field: "rendez_vous_id",
    });
    expect(diagram.links).toHaveLength(13);

    const overview = await ok("data.overview");
    expect(overview.sections.find((section: Json) => section.id === "diagram")).toMatchObject({
      items: 12,
      groups: 5,
    });
    expect(overview.measures).toEqual([
      { unit: "table", count: 12 },
      { unit: "field", count: 63 },
    ]);

    // A click on creneaux opens its sheet: its domain, its role, what it is linked to, its fields.
    const sheet = await ok("data.item", { section: "tables", id: "creneaux" });
    expect(sheet.group).toMatchObject({ id: "reservations", title: "Réservations" });
    expect(sheet.sheet.rows).toEqual([
      { label: "data.sheet.domain", value: "Réservations" },
      { label: "data.sheet.role", value: "Une plage ouverte à la réservation." },
      { label: "data.sheet.linked", value: "employees" },
    ]);
    expect(sheet.sheet.table.rows).toEqual([
      ["id", "data.type.uuid", "data.value.yes", "data.field.primary"],
      ["employee_id", "→ employees", "data.value.yes", ""],
      ["debut", "data.type.timestamp", "data.value.yes", ""],
      ["fin", "data.type.timestamp", "data.value.yes", ""],
    ]);
    expect(sheet.file.path).toBe("data/tables/creneaux.yaml");
    expect(sheet.file.content).toContain("reference: employees");

    const listed = await ok("data.items", { section: "tables", group: "reservations" });
    expect(listed.items.map((item: Json) => [item.id, item.summary, ...item.cells])).toEqual([
      ["creneaux", "Une plage ouverte à la réservation.", "4", "employees"],
      ["fermetures", "Un congé, un jour férié, un créneau bloqué.", "5", "employees"],
      [
        "rendez_vous",
        "Un rendez-vous pris par une cliente, pour une prestation, sur un créneau.",
        "9",
        "clientes, creneaux, prestations, employees",
      ],
    ]);

    const picked = await ok("data.fieldsFor", {
      names: ["clientes.telephone", "Créneaux", "nope"],
    });
    expect(
      picked.tables.map((table: Json) => [table.id, table.fields.map((f: Json) => f.name)]),
    ).toEqual([
      ["clientes", ["telephone"]],
      ["creneaux", ["id", "employee_id", "debut", "fin"]],
    ]);
    expect(picked.tables[0].fields[0]).toMatchObject({
      type: "text",
      personal: true,
      required: true,
    });
    expect(picked.unknown).toEqual(["nope"]);
  });

  it("refuses a save whose field names a table removed, with the field's name", async () => {
    const { ok, call } = instance();
    await salon(ok);
    const gone = await ok("data.item", { section: "tables", id: "clientes" });
    await ok("data.deleteItem", {
      section: "tables",
      id: "clientes",
      baseVersion: gone.item.version,
    });

    const table = await ok("data.item", { section: "tables", id: "rendez_vous" });
    const refused = await call("data.updateItem", {
      section: "tables",
      id: "rendez_vous",
      baseVersion: table.item.version,
      data: { role: "Un rendez-vous, changé" },
    });
    expect(refused.status).toBe(400);
    expect(refused.json.data).toMatchObject({
      key: "data.error.unknownReference",
      params: { field: "cliente_id", table: "clientes" },
    });
    // A new table naming a table that never existed is refused alike, and nothing is written.
    const created = await call("data.createItem", {
      section: "tables",
      data: { title: "Avis", fields: [{ name: "salon_id", type: "uuid", reference: "salons" }] },
    });
    expect(created.json.data).toMatchObject({
      key: "data.error.unknownReference",
      params: { field: "salon_id", table: "salons" },
    });
    const kept = await db.select().from(specEntities).where(eq(specEntities.key, "avis"));
    expect(kept).toEqual([]);
    // A type outside the closed list is refused field by field.
    const typed = await call("data.createItem", {
      section: "tables",
      data: { title: "Avis", fields: [{ name: "note", type: "stars" }] },
    });
    expect(typed.json.data).toMatchObject({ key: "kit.error.invalidInput" });

    // Once the reference is removed, the save goes through.
    const fields = (table.data.fields as Json[]).filter((field) => field.name !== "cliente_id");
    const relations = (table.data.relations as Json[]).filter((r) => r.target !== "clientes");
    await ok("data.updateItem", {
      section: "tables",
      id: "rendez_vous",
      baseVersion: table.item.version,
      data: { fields, relations },
    });
  });

  it("refuses the team's operations to the client", async () => {
    const { ok, call } = instance();
    await salon(ok);
    for (const [operation, input] of [
      ["data.overview", {}],
      ["data.diagram", {}],
      ["data.items", { section: "tables" }],
      ["data.fieldsFor", { names: ["clientes"] }],
      ["data.createItem", { section: "tables", data: { title: "Avis" } }],
      ["data.createGroup", { section: "tables", title: "Avis" }],
    ] as const) {
      expect((await call(operation, input, "marie")).status, operation).toBe(403);
    }
  });

  it("keeps the module's closed lists those of the spec format", () => {
    expect([...DATA_FIELD_TYPES]).toEqual([...FORMAT_TYPES]);
    expect([...DATA_CARDINALITIES]).toEqual([...FORMAT_CARDINALITIES]);
  });
});

describe("Koklo proposes the data model (KO-1305)", () => {
  it("says why when there is no AI key, and leaves the data model as it was", async () => {
    const { ok, call } = instance();
    const refused = await call("data.propose", { depth: "essential" });
    expect(refused.status).toBe(400);
    expect(refused.json.data).toMatchObject({ key: "kit.error.agentUnavailable" });
    expect((await ok("data.overview")).items).toBe(0);
    const { run } = await ok("data.proposal");
    expect(run).toMatchObject({ state: "failed", errorKey: "kit.error.agentUnavailable" });
    expect(run.error).toEqual(expect.any(String));
  });

  it("proposes the salon's 6 tables in 4 domains with the simulated AI, all to review, and keeps them the next time", async () => {
    const { ok, call } = instance({ llm: true });
    const out = await ok("data.propose", {});
    expect(out.items.map((item: Json) => item.id).sort()).toEqual(
      ["acomptes", "clientes", "creneaux", "employees", "prestations", "rendez_vous"].sort(),
    );
    expect(out.groups).toBe(4);
    expect(out.run).toMatchObject({ state: "done", depth: "essential", total: 6, written: 6 });
    expect(out.run.leftOut.map((entry: Json) => entry.title)).toContain(
      "Historique des modifications",
    );

    const overview = await ok("data.overview");
    expect(overview).toMatchObject({ items: 6, toReview: 6, proposable: true });
    expect(overview.measures).toEqual([
      { unit: "table", count: 6 },
      { unit: "field", count: 31 },
    ]);
    const diagram = await ok("data.diagram");
    expect(diagram.domains.map((domain: Json) => domain.title)).toEqual([
      "Réservations",
      "Clientes",
      "Salon",
      "Paiements",
    ]);
    const sheet = await ok("data.item", { section: "tables", id: "acomptes" });
    expect(sheet.item).toMatchObject({
      state: "to_review",
      reason: expect.stringContaining("F-016"),
    });
    expect(sheet.file.content).toContain("proposed_by: koklo");

    const [run] = (await db.execute(sql`select state, requested_by, written from data_runs`))
      .rows as Json[];
    expect(run).toEqual({ state: "done", requested_by: "awa", written: 6 });

    // Proposed again, the tables already there stay as they are.
    const again = await ok("data.propose", { depth: "complete" });
    expect(again.items.map((item: Json) => item.id).sort()).toEqual(["charge", "demo", "limites"]);
    expect(again.run.leftOut.filter((entry: Json) => entry.reason.length > 0)).toHaveLength(7);

    expect((await call("data.propose", {}, "marie")).status).toBe(403);
  });
});
