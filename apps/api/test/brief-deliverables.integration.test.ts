import { dataMessages, SALON_TABLES } from "@koklo/data";
import { type Database, projects } from "@koklo/db";
import { designMessages, finDesignFicheEntities } from "@koklo/design";
import { framingMessages } from "@koklo/framing";
import { productSpace } from "@koklo/kit";
import { defaultCodecs, writeEntity } from "@koklo/sync";
import { SALON_API_GROUPS, SALON_OPERATIONS, technicalMessages } from "@koklo/technical";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules, loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-1311: what the coding agent receives for a screen, over Postgres. With the Data and Technical modules on, S-04's
 * sheet (board FinDesignFiche) gives `Créneau.début` typed from the Data deliverable, flags the names Data does not hold
 * and names the operations of the API its features call; without them, the sheet's own list, as before.
 */

let db: Database;
let pool: pg.Pool;
let projectId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  await seedMember(db, { id: "awa", name: "Awa Diallo" }, { id: "org-a", role: "owner" });
  await grantLegacyRole(db, { organizationId: "org-a", userId: "awa", role: "owner" });
  people.awa = {
    id: "awa",
    name: "Awa Diallo",
    email: "awa@example.com",
    image: null,
    organizationId: "org-a",
    role: "owner",
  };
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
  const codecs = defaultCodecs();
  const author = { id: "awa", name: "Awa Diallo", email: "awa@example.com" };
  for (const entity of finDesignFicheEntities("marie", "lea", "awa")) {
    await writeEntity(db, codecs, {
      op: "create",
      kind: entity.kind,
      data: entity.data,
      projectId,
      author,
    });
  }
});

afterAll(async () => {
  await pool?.end();
});

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

function instance(deliverables: boolean) {
  const extra = deliverables ? (["data", "technical"] as const) : ([] as const);
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "design", ...extra],
    modules: loadModules(installedModules, ["idea", "framing", "team", "design", ...extra]),
    messages: [framingMessages, designMessages, dataMessages, technicalMessages],
  });
  const call = async (operation: string, input: Json = {}) => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation.replace(".", "/")}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": "awa", origin: PUBLIC_URL },
      body: JSON.stringify({ json: { projectId, ...input } }),
    });
    const body = (await response.json().catch(() => ({}))) as { json?: Json };
    return { status: response.status, json: body.json as Json };
  };
  const ok = async (operation: string, input: Json = {}) => {
    const out = await call(operation, input);
    expect(out, `${operation}: ${JSON.stringify(out.json)}`).toMatchObject({ status: 200 });
    return out.json;
  };
  return { call, ok };
}

type Api = ReturnType<typeof instance>;

/** The salon's twelve tables, each written once the tables it names exist, then its API's 4 zones and 8 operations. */
async function salon({ ok }: Api) {
  for (const title of ["Clientes", "Réservations", "Salon", "Messages", "Paiements"]) {
    await ok("data.createGroup", { section: "tables", title });
  }
  for (const id of [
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
  ]) {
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
  for (const { title, description } of SALON_API_GROUPS) {
    await ok("technical.createGroup", { section: "api", title, description });
  }
  for (const { id, group, ...operation } of SALON_OPERATIONS) {
    await ok("technical.createItem", {
      section: "api",
      group,
      id,
      data: JSON.parse(JSON.stringify(operation)),
    });
  }
}

describe("what the coding agent receives from the deliverables (KO-1311)", () => {
  it("gives S-04's Créneau.début typed from Data, flags what Data lacks, and names the operations called", async () => {
    const api = instance(true);
    await salon(api);
    const brief = await api.ok("design.brief", { screenId: "S-04" });
    expect(brief.data.from).toBe("data");
    expect(brief.data.typed).toContainEqual({
      name: "Créneau.début",
      table: "creneaux",
      tableTitle: "Créneaux",
      field: "debut",
      type: "timestamp",
      required: true,
      note: null,
      reference: null,
      personal: false,
    });
    expect(brief.data.typed.map((field: Json) => `${field.table}.${field.field}`)).toEqual([
      "creneaux.debut",
      "employees.prenom",
    ]);
    expect(brief.data.missing).toEqual(["Créneau.libre", "Prestation.durée"]);
    const called = SALON_OPERATIONS.filter((operation) =>
      operation.features.some((feature) => ["F-004", "F-005", "F-006"].includes(feature)),
    ).map((operation) => operation.id);
    expect(brief.operations.map((operation: Json) => operation.id).sort()).toEqual(
      [...called].sort(),
    );
    expect(brief.operations).toContainEqual(
      expect.objectContaining({ id: "rdv.create", call: "POST /rendez-vous", access: "write" }),
    );
  });

  it("keeps the sheet's own list, and names no operation, while Data holds no table", async () => {
    const brief = await instance(true).ok("design.brief", { screenId: "S-04" });
    expect(brief.data).toEqual({
      from: "screen",
      fields: ["Créneau.début", "Créneau.libre", "Employée.prénom", "Prestation.durée"],
      typed: [],
      missing: [],
    });
    expect(brief.operations).toEqual([]);
  });

  it("behaves as before without the Data and Technical modules", async () => {
    const brief = await instance(false).ok("design.brief", { screenId: "S-04" });
    expect(brief.data).toMatchObject({ from: "screen", typed: [], missing: [] });
    expect(brief.operations).toEqual([]);
  });
});
