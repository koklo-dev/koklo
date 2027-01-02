import { dataMessages, SALON_TABLES } from "@koklo/data";
import { coreRoleGrants, coreShares, type Database, projects, specEntities } from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { KOKLO_PROPOSAL_ANSWERS, SimulatedLlm } from "@koklo/llm/testing";
import {
  TechnicalChoiceSchema,
  TechnicalEnvironmentSchema,
  TechnicalOperationSchema,
} from "@koklo/schema";
import {
  CHOICE_STATUSES,
  OPERATION_ACCESS,
  SALON_API_GROUPS,
  SALON_ENVIRONMENTS,
  SALON_OPERATIONS,
  SECRET_NAME,
  technicalMessages,
} from "@koklo/technical";
import { versionsMessages } from "@koklo/versions";
import { and, eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules, loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-1308: the Technical app over Postgres and the screen's door. Koklo (the simulated AI) proposes the salon's stack,
 * requirements and environments to review; an environment never takes a secret value; Marie reads `La technique` once
 * v0.1.0 holding it frozen is handed to her, and none of the team's working document.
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
    previewModules: ["framing", "functional", "data", "technical"],
    modules: loadModules(installedModules, [
      "idea",
      "framing",
      "functional",
      "review",
      "versions",
      "team",
      "data",
      "technical",
    ]),
    messages: [
      functionalMessages,
      framingMessages,
      versionsMessages,
      dataMessages,
      technicalMessages,
    ],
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

/** One group of one feature for v0.1.0, the Functional spec frozen. */
async function functional({ ok }: Api) {
  const { group } = await ok("functional.createGroup", { title: "Rappels" });
  await ok("functional.createFeature", {
    group: group.id,
    title: "Recevoir un rappel par SMS",
    criteria: ["La veille à 18 h."],
  });
  await ok("framing.freeze", { deliverable: "functional" });
}

/** The salon's three environments, written by hand (nothing to review). */
async function environments({ ok }: Api) {
  for (const { id, ...environment } of SALON_ENVIRONMENTS) {
    await ok("technical.createItem", {
      section: "environments",
      id,
      data: { ...environment, secrets: [...environment.secrets] },
    });
  }
}

const technicalRows = () =>
  db
    .select({ kind: specEntities.kind, key: specEntities.key, data: specEntities.data })
    .from(specEntities)
    .where(
      and(eq(specEntities.projectId, projectId), sql`${specEntities.kind} like 'technical.%'`),
    );

const EMPTY = { summary: null, document: { sections: [], items: [] } };

describe("the Technical app (KO-1308)", () => {
  it("lets Koklo propose the salon's stack, API, requirements and environments, all to review", async () => {
    const api = instance();
    await functional(api);
    const out = await api.ok("technical.propose");
    expect(out.run).toMatchObject({ state: "done" });
    const overview = await api.ok("technical.overview");
    expect(
      overview.sections.map((section: Json) => [section.id, section.items, section.toReview]),
    ).toEqual([
      ["stack", 8, 8],
      ["api", 8, 8],
      ["requirements", 6, 6],
      ["environments", 3, 3],
      ["summary", 0, 0],
    ]);
    const sms = await api.ok("technical.item", { section: "stack", id: "sms" });
    expect(sms.data).toMatchObject({ status: "open", options: ["Brevo", "Twilio"] });
    expect(sms.item.reason).toContain("F-020");
    const runs = await db.execute(sql`select state, written from technical_runs`);
    expect(runs.rows).toEqual([{ state: "done", written: 25 }]);
    // The Framing folder says the Technical deliverable is in progress, with Koklo's proposals to review.
    const folder = await api.ok("framing.overview");
    expect(folder.deliverables.find((line: Json) => line.id === "technical")).toMatchObject({
      state: "in_progress",
    });
  });

  it("refuses an environment with a live payment key pasted, and writes nothing", async () => {
    const api = instance();
    await environments(api);
    const prod = await api.ok("technical.item", { section: "environments", id: "prod" });
    const pasted = ["sk", "live", "4eC39HqLyjWDarjtT1zdp7dc"].join("_");
    // In the notes: the host's detector (`core/spec-format`) refuses it, naming the field, never the value.
    const inNotes = await api.call("technical.updateItem", {
      section: "environments",
      id: "prod",
      baseVersion: prod.item.version,
      data: { notes: `Clé Stripe : ${pasted}` },
    });
    expect(inNotes.status).toBe(400);
    expect(inNotes.json.data).toMatchObject({
      key: "kit.error.secretValue",
      params: { fields: "data.notes" },
    });
    expect(JSON.stringify(inNotes.json)).not.toContain(pasted);
    // Among the secrets: refused by its position.
    const inSecrets = await api.call("technical.updateItem", {
      section: "environments",
      id: "prod",
      baseVersion: prod.item.version,
      data: { secrets: ["STRIPE_KEY", pasted] },
    });
    expect(inSecrets.status).toBe(400);
    expect(inSecrets.json.data).toMatchObject({
      key: "technical.error.secretName",
      params: { index: 2 },
    });
    // A password in a connection address, in a new environment.
    const created = await api.call("technical.createItem", {
      section: "environments",
      data: { title: "Démo", address: "postgres://salon:motdepasse42@db.salon-lumiere.fr/salon" },
    });
    expect(created.json.data).toMatchObject({ key: "kit.error.secretValue" });
    const rows = await technicalRows();
    expect(rows.map((row) => row.key).sort()).toEqual(["dev", "prod", "recette"]);
    expect(JSON.stringify(rows)).not.toContain(pasted);
    expect((await api.ok("technical.item", { section: "environments", id: "prod" })).data).toEqual(
      expect.objectContaining({ secrets: ["STRIPE_KEY", "BREVO_KEY", "DATABASE_URL"] }),
    );
  });

  it("shows Marie `La technique` with its points once frozen and handed, and nothing of the team's document", async () => {
    const api = instance();
    await functional(api);
    await environments(api);
    await api.ok("framing.freeze", { deliverable: "technical" });
    const written = await api.ok("technical.writeSummary");
    expect(written.summary.points.map((point: Json) => point.title)).toEqual([
      "Un site, pas une application",
      "Son adresse",
      "Une version de test d’abord",
      "Les services utilisés",
    ]);
    expect(await api.ok("technical.clientSummary", {}, "marie")).toEqual(EMPTY);

    await api.ok("versions.submit", { note: "" });
    const hers = await api.ok("technical.clientSummary", {}, "marie");
    expect(hers.summary).toMatchObject({
      lead: "Comment votre site est construit et mis en ligne.",
      byKoklo: true,
      measures: [{ unit: "environment", count: 3 }],
    });
    expect(hers.summary.points).toHaveLength(4);
    expect(hers.document.items.map((item: Json) => item.id).sort()).toEqual([
      "dev",
      "prod",
      "recette",
    ]);
    expect(JSON.stringify(hers)).not.toContain("technical.sheet.");

    for (const [operation, input] of [
      ["technical.overview", {}],
      ["technical.items", { section: "environments" }],
      ["technical.item", { section: "environments", id: "prod" }],
      ["technical.createItem", { section: "environments", data: { title: "Démo" } }],
      ["technical.propose", {}],
      ["technical.summary", {}],
    ] as const) {
      expect((await api.call(operation, input, "marie")).status, operation).toBe(403);
    }
  });

  it("keeps the module's closed lists equal to the spec format's", () => {
    expect([...CHOICE_STATUSES]).toEqual([...TechnicalChoiceSchema.shape.status.options]);
    expect([...OPERATION_ACCESS]).toEqual([...TechnicalOperationSchema.shape.access.options]);
    for (const name of ["DATABASE_URL", "database_url", "STRIPE_KEY", "sk_live"]) {
      const format = TechnicalEnvironmentSchema.safeParse({ id: "x", title: "X", secrets: [name] });
      expect(SECRET_NAME.test(name), name).toBe(format.success);
    }
  });
});

/** The salon's twelve tables in Data, written so that every table a field names already exists. */
async function salonData({ ok }: Api) {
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
}

/** The salon's API, its 4 zones and 8 operations, written by hand. */
async function salonApi({ ok }: Api) {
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

describe("the API by zone and its contracts (KO-1309)", () => {
  it("types rdv.create's creneau_id as a uuid from Data, and every salon operation finds its fields in Data", async () => {
    const api = instance();
    await salonData(api);
    await salonApi(api);
    const groups = await api.ok("technical.groups", { section: "api" });
    expect(groups.groups.map((group: Json) => [group.id, group.count])).toEqual([
      ["creneaux", 2],
      ["rendez-vous", 2],
      ["paiement", 2],
      ["salon", 2],
    ]);
    const contract = await api.ok("technical.contract", { id: "rdv.create" });
    expect(contract).toMatchObject({ data: "read", missing: [], uncalled: false });
    expect(contract.input[0]).toEqual({
      name: "creneau_id",
      field: "rendez_vous.creneau_id",
      zod: "z.uuid()",
      required: true,
      source: "data",
    });
    expect(contract.code).toContain("// généré depuis la fiche\nexport const rdv_create = oc");
    expect(contract.code).toContain("    creneau_id: z.uuid(),");
    for (const { id } of SALON_OPERATIONS) {
      const each = await api.ok("technical.contract", { id });
      expect([id, each.missing, each.uncalled]).toEqual([id, [], false]);
    }
    const files = await technicalRows();
    expect(files.filter((row) => row.kind === "technical.operation")).toHaveLength(8);
  });

  it("warns of a field unknown to Data, naming it, and refuses the contract to Marie", async () => {
    const api = instance();
    await salonData(api);
    await api.ok("technical.createGroup", { section: "api", title: "Rendez-vous" });
    await api.ok("technical.createItem", {
      section: "api",
      group: "rendez-vous",
      data: {
        title: "Noter un rendez-vous",
        call: "POST /rendez-vous/:id/note",
        who: "Cliente",
        input: [
          { name: "id", field: "rendez_vous.id" },
          { name: "note", field: "rendez_vous.note_cliente" },
        ],
      },
    });
    const contract = await api.ok("technical.contract", { id: "rendez-vous.create" });
    expect(contract).toMatchObject({
      data: "read",
      missing: ["rendez_vous.note_cliente"],
      uncalled: true,
      path: "/rendez-vous/{id}/note",
    });
    expect(contract.code).toContain(
      "note: z.unknown(), // rendez_vous.note_cliente absent des Données",
    );
    expect(
      (await api.call("technical.contract", { id: "rendez-vous.create" }, "marie")).status,
    ).toBe(403);
    expect((await api.call("technical.contract", { id: "rdv.absent" })).status).toBe(404);
  });
});
