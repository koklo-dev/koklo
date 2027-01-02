import { dataMessages, SALON_TABLES } from "@koklo/data";
import { coreRoleGrants, coreShares, type Database, projects } from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { KOKLO_PROPOSAL_ANSWERS, SimulatedLlm } from "@koklo/llm/testing";
import { versionsMessages } from "@koklo/versions";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules, loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-1306: Data through the whole circuit, over Postgres and the screen's door. Koklo proposes the salon's 6 tables, the
 * team accepts the domain `Réservations` in the Review (2 tables) and reads a table's sheet there in its own words; Data
 * is frozen and reopened through the Framing; frozen in v0.1.0, a field added to `rendez_vous` for v0.2.0 shows in the
 * Versions' changes, and the version's elements list the tables, each opening its page in the Data app.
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

function instance() {
  const h = harness(db, {
    llm: new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS),
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "functional", "data"],
    modules: loadModules(installedModules, [
      "idea",
      "framing",
      "functional",
      "review",
      "versions",
      "team",
      "data",
    ]),
    messages: [functionalMessages, framingMessages, versionsMessages, dataMessages],
  });
  const call = async (operation: string, input: Json = {}, user = "awa") => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation.replace(".", "/")}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-test-user": user,
        origin: PUBLIC_URL,
        // Awa reads Koklo in French, as the boards.
        "accept-language": "fr-FR",
      },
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

type Api = ReturnType<typeof instance>;

const dataLine = (review: Json) => review.deliverables.find((line: Json) => line.id === "data");

/** The salon's tables, written by hand so that every table a field names already exists. */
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

async function salon({ ok }: Api) {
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

describe("Data in the Review (KO-1306)", () => {
  it("accepts the domain Réservations: 2 tables reviewed, and the Review's count drops", async () => {
    const api = instance();
    await api.ok("data.propose", {});
    const before = await api.ok("review.overview");
    expect(dataLine(before)).toMatchObject({
      takesPart: true,
      toReview: 6,
      total: 6,
      groups: "data.reviewGroups",
      acceptGroup: "data.acceptGroup",
      proposal: "data.reviewProposal",
    });
    const groups = await api.ok("data.reviewGroups", { group: "tables/reservations" });
    expect(groups.groups.map((group: Json) => [group.title, group.toReview])).toEqual([
      ["Réservations", 2],
      ["Clientes", 1],
      ["Salon", 2],
      ["Paiements", 1],
    ]);
    expect(groups.items.map((item: Json) => item.id)).toEqual([
      "tables.creneaux",
      "tables.rendez_vous",
    ]);

    expect(await api.ok("data.acceptGroup", { group: "tables/reservations" })).toEqual({
      group: "Réservations",
      accepted: 2,
    });
    const after = await api.ok("review.overview");
    expect(dataLine(after)).toMatchObject({ toReview: 4, reviewed: 2, total: 6 });
    expect(after.toReview).toBe(before.toReview - 2);
  });

  it("gives a table's sheet in the reader's words, and where it is changed in the Data app", async () => {
    const api = instance();
    await api.ok("data.propose", {});
    const read = await api.ok("data.reviewProposal", { proposal: "tables.rendez_vous" });
    expect(read.proposal).toMatchObject({
      id: "tables.rendez_vous",
      title: "Rendez-vous",
      summary: "Un rendez-vous pris par une cliente",
      state: "to_review",
      open: { app: "data", path: "/tables/reservations/rendez_vous" },
    });
    expect(read.proposal.criteria).toBeUndefined();
    const { sheet } = read.proposal;
    expect(sheet.rows).toEqual([
      { label: "Domaine", value: "Réservations" },
      { label: "Rôle", value: "Un rendez-vous pris par une cliente" },
      { label: "Liée à", value: "clientes, creneaux, prestations, employees" },
    ]);
    expect(sheet.table.title).toBe("Champs");
    expect(sheet.table.columns).toEqual(["Champ", "Type", "Obligatoire", "Note"]);
    expect(sheet.table.rows[0]).toEqual(["id", "uuid", "Oui", "Clé"]);
    expect(sheet.table.rows.at(-1)).toEqual(["cree_le", "date et heure", "Oui", ""]);
    // No message key is left raw (KO-1260).
    expect(JSON.stringify(sheet)).not.toContain("data.");
  });
});

describe("Data frozen and reopened through the Framing (KO-1306)", () => {
  it("refuses while tables are to review, then freezes once reviewed, and reopens", async () => {
    const api = instance();
    await api.ok("data.propose", {});
    const refused = await api.call("framing.freeze", { deliverable: "data" });
    expect(refused.status).toBe(400);
    expect(refused.json.data).toMatchObject({
      key: "framing.error.toReview",
      params: { count: 6 },
    });
    for (const group of ["reservations", "clientes", "salon", "paiements"]) {
      await api.ok("data.acceptGroup", { group: `tables/${group}` });
    }
    expect(await api.ok("framing.freeze", { deliverable: "data" })).toMatchObject({
      state: "frozen",
      changed: true,
    });
    expect(await api.ok("data.overview")).toMatchObject({ state: "frozen", canWrite: false });
    const folder = await api.ok("framing.overview");
    expect(folder.deliverables.find((line: Json) => line.id === "data").state).toBe("frozen");
    expect(await api.ok("framing.reopen", { deliverable: "data" })).toMatchObject({
      state: "open",
      changed: true,
    });
    expect(await api.ok("data.overview")).toMatchObject({ state: "open", canWrite: true });
  });
});

describe("Data in the Versions' changes (KO-1306)", () => {
  it("shows rendez_vous modified in v0.2.0 with the field added, Data being frozen in v0.1.0", async () => {
    const api = instance();
    await api.ok("versions.create", { number: "0.2.0" });
    await salon(api);
    await api.ok("framing.freeze", { deliverable: "data" });

    // The version's elements list the tables, each opening its page in the Data app.
    const first = await api.ok("versions.elements", { version: "0.1.0" });
    expect(first.elements.map((element: Json) => element.id)).toEqual([
      "acomptes",
      "categories",
      "clientes",
      "consentements",
      "creneaux",
      "employees",
      "fermetures",
      "horaires",
      "prestations",
      "rappels_sms",
      "remboursements",
      "rendez_vous",
    ]);
    expect(first.elements.at(-1)).toMatchObject({
      deliverable: "data",
      title: "Rendez-vous",
      state: "frozen",
      open: { app: "data", path: "/tables/reservations/rendez_vous" },
    });

    // Frozen in v0.1.0, rendez_vous changes for v0.2.0 only.
    const refused = await api.call("data.updateItem", {
      section: "tables",
      id: "rendez_vous",
      baseVersion: 1,
      data: { title: "Rendez-vous" },
    });
    expect(refused.json.data).toMatchObject({ key: "kit.deliverable.error.frozen" });
    const table = await api.ok("data.item", { section: "tables", id: "rendez_vous" });
    const planned = await api.ok("data.updateItem", {
      section: "tables",
      id: "rendez_vous",
      baseVersion: 0,
      forVersion: "0.2.0",
      data: {
        fields: [
          ...table.data.fields,
          { name: "note_interne", type: "text", required: false, personal: false },
        ],
      },
    });
    expect(planned.planned).toEqual({ version: "0.2.0", revision: 1 });
    const still = await api.ok("data.item", { section: "tables", id: "rendez_vous" });
    expect(still.data.fields).toHaveLength(9);
    const at = await api.ok("data.item", { section: "tables", id: "rendez_vous", at: "0.2.0" });
    expect(at.data.fields).toHaveLength(10);
    expect(at.planned).toEqual({ version: "0.2.0", revision: 1 });

    const diff = await api.ok("versions.diff", { to: "0.2.0" });
    expect(diff.counts).toEqual({ new: 0, modified: 1, retired: 0, deliverables: 1 });
    const [change] = diff.changes;
    expect(change).toMatchObject({
      deliverable: "data",
      id: "rendez_vous",
      title: "Rendez-vous",
      change: "modified",
      part: { id: "reservations", title: "Réservations" },
      what: { unit: "line", changed: 1, of: 13, fields: ["content"] },
      open: { app: "data", path: "/tables/reservations/rendez_vous" },
    });
    expect(change.before).toHaveLength(12);
    expect(change.before[0]).toEqual({
      id: "data.sheet.domain",
      text: "Domaine : Réservations",
      mark: "same",
    });
    expect(change.after.at(-1)).toEqual({
      id: "note_interne",
      text: "note_interne · texte · Non",
      mark: "added",
    });
    expect(change.after.filter((line: Json) => line.mark !== "same")).toHaveLength(1);

    // v0.2.0's elements list the change, opening the table as it will be there.
    const second = await api.ok("versions.elements", { version: "0.2.0" });
    expect(second.elements).toEqual([
      expect.objectContaining({
        deliverable: "data",
        id: "rendez_vous",
        change: "modified",
        open: { app: "data", path: "/tables/reservations/rendez_vous?at=0.2.0" },
      }),
    ]);
  });
});
