import { dataMessages, SALON_TABLES } from "@koklo/data";
import { coreRoleGrants, coreShares, type Database, projects, specEntities } from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { KOKLO_PROPOSAL_ANSWERS, SimulatedLlm } from "@koklo/llm/testing";
import { versionsMessages } from "@koklo/versions";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules, loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-1307: Marie reads the plain-language summary of the Data, over Postgres and the screen's door. Koklo (the simulated
 * AI) writes the salon's 4 points once the Data is frozen; she reads them, with the team's document read only, only once
 * v0.1.0 holding the Data frozen is handed to her, and never the team's working document; she validates nothing there,
 * and her signature of the version does not wait for the Data.
 */

let db: Database;
let pool: pg.Pool;
let projectId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, name, role] of [
    ["awa", "Awa Diallo", "owner"],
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

/** The salon's 6 tables in 4 domains, written by hand (nothing to review). */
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

/** One group of two features for v0.1.0, the Functional spec frozen. */
async function functional({ ok }: Api) {
  const { group } = await ok("functional.createGroup", { title: "Rappels" });
  await ok("functional.createFeature", {
    group: group.id,
    title: "Recevoir un rappel par SMS",
    criteria: ["La veille à 18 h."],
  });
  await ok("framing.freeze", { deliverable: "functional" });
}

const EMPTY = { summary: null, document: { sections: [], items: [] } };

describe("Marie's summary of the Data (KO-1307)", () => {
  it("is written by Koklo once frozen, and shown to her with its points once v0.1.0 is handed to her", async () => {
    const api = instance();
    await functional(api);
    await salon(api);
    await api.ok("framing.freeze", { deliverable: "data" });
    expect((await api.ok("data.summary")).summary).toBeNull();

    // Koklo writes it (the window asks right after the freeze): the salon's 4 points, in plain words.
    const written = await api.ok("data.writeSummary");
    expect(written.summary.points.map((point: Json) => point.title)).toEqual([
      "Ce qui est gardé",
      "Ce qui ne l’est jamais",
      "Où",
      "Combien de temps",
    ]);
    expect(written).toMatchObject({ shown: false, client: "Marie" });
    expect(written.summary).toMatchObject({ byKoklo: true, writtenBy: "koklo" });
    const [file] = await db
      .select()
      .from(specEntities)
      .where(and(eq(specEntities.projectId, projectId), eq(specEntities.kind, "data.summary")));
    expect(file?.key).toBe("summary");

    // Not handed yet: she reads nothing.
    expect(await api.ok("data.clientSummary", {}, "marie")).toEqual(EMPTY);

    await api.ok("versions.submit", { note: "" });
    const hers = await api.ok("data.clientSummary", {}, "marie");
    expect(hers.summary).toMatchObject({
      lead: "Ce que le site garde sur vos clientes, et ce qu’il ne garde pas.",
      byKoklo: true,
      measures: [
        { unit: "table", count: 12 },
        { unit: "field", count: 63 },
      ],
    });
    expect(hers.summary.frozenAt).toEqual(expect.any(String));
    expect(hers.summary.points).toHaveLength(4);
    expect(hers.document.items.map((item: Json) => item.id).sort()).toEqual([...ORDER].sort());
    const rdv = hers.document.items.find((item: Json) => item.id === "rendez_vous");
    expect(rdv.sheet.rows.map((row: Json) => row.label)).toEqual(["Domaine", "Rôle", "Liée à"]);
    expect(JSON.stringify(hers)).not.toContain("data.type.");
    expect((await api.ok("data.summary")).shown).toBe(true);

    // The team changes it: she reads the team's words.
    await api.ok("data.updateSummary", {
      lead: "Ce que le site garde sur vos clientes.",
      points: [{ title: "Ce qui est gardé", text: "Le nom et le téléphone." }],
      baseVersion: written.summary.version,
    });
    expect((await api.ok("data.clientSummary", {}, "marie")).summary).toMatchObject({
      byKoklo: false,
      points: [{ title: "Ce qui est gardé", text: "Le nom et le téléphone." }],
    });
  });

  it("gives her no button to validate and none of the team's document or writes", async () => {
    const api = instance();
    await salon(api);
    for (const [operation, input] of [
      ["data.overview", {}],
      ["data.items", { section: "tables" }],
      ["data.item", { section: "tables", id: "rendez_vous" }],
      ["data.summary", {}],
      ["data.writeSummary", {}],
      [
        "data.updateSummary",
        { lead: "Vos données.", points: [{ title: "A", text: "a" }], baseVersion: null },
      ],
    ] as const) {
      expect((await api.call(operation, input, "marie")).status, operation).toBe(403);
    }
    expect((await api.call("data.clientSummary", {}, "marie")).status).toBe(200);
  });

  it("lets her sign the version whatever the Data, which takes no part in her validation", async () => {
    const api = instance();
    await functional(api);
    // The Data holds tables but is neither frozen nor summarised.
    await salon(api);
    await api.ok("versions.submit", { note: "" });
    expect(await api.ok("data.clientSummary", {}, "marie")).toEqual(EMPTY);
    await api.ok("functional.validateGroup", { group: "rappels" }, "marie");
    expect((await api.ok("functional.clientSpec", {}, "marie")).canSign).toBe(true);
    const signed = await api.ok("versions.approve", {}, "marie");
    expect(signed).toBeTruthy();
  });
});
