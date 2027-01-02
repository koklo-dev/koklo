import {
  ADR_STATUSES,
  architectureMessages,
  LAYERS,
  SALON_COMPONENTS,
  SALON_DECISIONS,
  SALON_FLOWS,
  SALON_LAYERS,
} from "@koklo/architecture";
import { coreRoleGrants, coreShares, type Database, projects, specEntities } from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { KOKLO_PROPOSAL_ANSWERS, SimulatedLlm } from "@koklo/llm/testing";
import { ArchitectureAdrSchema } from "@koklo/schema";
import { SALON_CHOICES, SALON_STACK_GROUPS, technicalMessages } from "@koklo/technical";
import { versionsMessages } from "@koklo/versions";
import { and, asc, eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules, loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-1310: the Architecture app over Postgres and the screen's door. Given the stack, Koklo (the simulated AI) proposes
 * the components by layer and one decision per settled choice; set aside, the Framing folder and the version's
 * contents say so; a flow's step to an unknown component is refused; Marie reads `L’architecture` once v0.1.0 holding
 * it frozen is handed to her, and none of the team's working document.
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
    previewModules: ["framing", "functional", "technical", "architecture"],
    modules: loadModules(installedModules, [
      "idea",
      "framing",
      "functional",
      "review",
      "versions",
      "team",
      "technical",
      "architecture",
    ]),
    messages: [
      functionalMessages,
      framingMessages,
      versionsMessages,
      technicalMessages,
      architectureMessages,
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

const plain = (value: unknown): Json => JSON.parse(JSON.stringify(value));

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

/** The salon's stack written by hand in Technical, the SMS still to settle between Brevo and Twilio. */
async function stack({ ok }: Api) {
  for (const { id, title, description } of SALON_STACK_GROUPS) {
    await ok("technical.createGroup", { section: "stack", id, title, description });
  }
  for (const { id, group, ...choice } of SALON_CHOICES) {
    const data =
      id === "sms"
        ? { role: "SMS", status: "open", options: ["Brevo", "Twilio"], why: "À trancher" }
        : choice;
    await ok("technical.createItem", { section: "stack", group, id, data: plain(data) });
  }
}

/** The salon's architecture written by hand (nothing to review): layers, components, decisions, flows. */
async function salon({ ok }: Api) {
  for (const { id, title, description } of SALON_LAYERS) {
    await ok("architecture.createGroup", { section: "components", id, title, description });
  }
  // Written without their links first, so that every link names a component that exists.
  for (const { id, group, links: _links, ...component } of SALON_COMPONENTS) {
    await ok("architecture.createItem", {
      section: "components",
      group,
      id,
      data: plain({ ...component, links: [] }),
    });
  }
  for (const { id, links } of SALON_COMPONENTS) {
    if (links.length === 0) continue;
    const item = await ok("architecture.item", { section: "components", id });
    await ok("architecture.updateItem", {
      section: "components",
      id,
      baseVersion: item.item.version,
      data: plain({ links }),
    });
  }
  for (const { id, ...decision } of SALON_DECISIONS) {
    await ok("architecture.createItem", { section: "decisions", id, data: plain(decision) });
  }
  for (const { id, ...flow } of SALON_FLOWS) {
    await ok("architecture.createItem", { section: "flows", id, data: plain(flow) });
  }
}

const architectureRows = () =>
  db
    .select({ kind: specEntities.kind, key: specEntities.key, path: specEntities.path })
    .from(specEntities)
    .where(
      and(eq(specEntities.projectId, projectId), sql`${specEntities.kind} like 'architecture.%'`),
    )
    .orderBy(asc(specEntities.path));

describe("the Architecture app (KO-1310)", () => {
  it("lets Koklo propose, given the stack, the components by layer and one decision per settled choice", async () => {
    const api = instance();
    await functional(api);
    await stack(api);
    const out = await api.ok("architecture.propose");
    expect(out.run).toMatchObject({ state: "done" });
    const overview = await api.ok("architecture.overview");
    expect(
      overview.sections.map((section: Json) => [section.id, section.items, section.toReview]),
    ).toEqual([
      ["schema", 10, 0],
      ["components", 10, 10],
      ["decisions", 6, 6],
      ["flows", 3, 3],
      ["summary", 0, 0],
    ]);
    const groups = await api.ok("architecture.groups", { section: "components" });
    expect(groups.groups.map((group: Json) => [group.title, group.count])).toEqual([
      ["Utilisateurs", 2],
      ["Applications", 2],
      ["Services", 2],
      ["Données et services externes", 4],
    ]);
    // One decision per settled choice of the stack (the site and the salon's space share React + Vite), none for the
    // SMS still to settle, which Koklo leaves out.
    const decisions = await api.ok("architecture.items", { section: "decisions" });
    expect(decisions.items.map((item: Json) => item.title)).toEqual([
      "Une API typée dont le contrat est généré",
      "PostgreSQL range tout",
      "Hébergé sur le serveur de l’agence",
      "L’acompte est payé chez Stripe",
      "Une seule application pour les clientes et le salon",
      "Les tâches de fond vivent dans la base",
    ]);
    expect(out.run.leftOut.map((entry: Json) => entry.title)).toContain("SMS");
    const schema = await api.ok("architecture.schema");
    expect(schema.issues).toEqual({ noLayer: [], unknownLinks: [], unknownSteps: [] });
    const runs = await db.execute(sql`select state, written from architecture_runs`);
    expect(runs.rows).toEqual([{ state: "done", written: 19 }]);
    // The decisions are Markdown files, the rest YAML, at their historical paths.
    const paths = (await architectureRows()).map((row) => row.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "architecture/adr/ADR-001.md",
        "architecture/components/api.yaml",
        "architecture/flows/reserver.yaml",
        "architecture/groups.yaml",
      ]),
    );
    const adr = await api.ok("architecture.item", { section: "decisions", id: "ADR-004" });
    expect(adr.file.path).toBe("architecture/adr/ADR-004.md");
    expect(adr.file.content).toContain("## Decision\n\nLe paiement passe par Stripe");
    const folder = await api.ok("framing.overview");
    expect(folder.deliverables.find((line: Json) => line.id === "architecture")).toMatchObject({
      state: "in_progress",
    });
  });

  it("says Architecture is set aside in the Framing folder and the version's contents", async () => {
    const api = instance();
    await functional(api);
    await api.ok("framing.dismiss", {
      deliverable: "architecture",
      reason: "Un seul serveur, rien à découper",
    });
    const folder = await api.ok("framing.overview");
    expect(folder.deliverables.find((line: Json) => line.id === "architecture")).toMatchObject({
      state: "dismissed",
      changed: { by: "Awa Diallo", reason: "Un seul serveur, rien à découper" },
    });
    const version = await api.ok("versions.get", { version: "0.1.0" });
    expect(
      version.contents.find((line: Json) => line.deliverable === "architecture"),
    ).toMatchObject({ state: "dismissed" });
    // Set aside, nothing is written in it, by hand or by Koklo.
    const write = await api.call("architecture.createItem", {
      section: "flows",
      data: { title: "Réserver" },
    });
    expect(write.json.data).toMatchObject({ key: "kit.deliverable.error.dismissed" });
    expect((await api.call("architecture.propose")).status).toBe(400);
    // Brought back, once written it cannot be set aside while it holds items.
    await api.ok("framing.restore", { deliverable: "architecture" });
    await salon(api);
    const refused = await api.call("framing.dismiss", { deliverable: "architecture", reason: "x" });
    expect(refused.json.data).toMatchObject({
      key: "framing.error.deliverableNotEmpty",
      params: { count: 18 },
    });
  });

  it("refuses a flow's step or a link to a component that does not exist, and writes nothing", async () => {
    const api = instance();
    await salon(api);
    const step = await api.call("architecture.createItem", {
      section: "flows",
      data: {
        title: "Payer en boutique",
        steps: [{ from: "gerante", to: "caisse", label: "Encaisse" }],
      },
    });
    expect(step.status).toBe(400);
    expect(step.json.data).toMatchObject({
      key: "architecture.error.unknownStep",
      params: { step: 1, component: "caisse" },
    });
    const link = await api.call("architecture.createItem", {
      section: "components",
      group: "services",
      data: { title: "Cache", links: [{ to: "redis" }] },
    });
    expect(link.json.data).toMatchObject({
      key: "architecture.error.unknownLink",
      params: { component: "redis" },
    });
    const keys = (await architectureRows()).map((row) => row.key);
    expect(keys).not.toContain("payer_en_boutique");
    expect(keys).not.toContain("cache");
  });

  it("shows Marie `L’architecture` with its points once frozen and handed, and nothing of the team's document", async () => {
    const api = instance();
    await functional(api);
    await salon(api);
    await api.ok("framing.freeze", { deliverable: "architecture" });
    const written = await api.ok("architecture.writeSummary");
    expect(written.summary.points.map((point: Json) => point.title)).toEqual([
      "Deux portes, un seul site",
      "Une réservation, pas à pas",
      "Le rappel part tout seul",
      "Tout chez l’agence",
    ]);
    expect(await api.ok("architecture.clientSummary", {}, "marie")).toEqual({
      summary: null,
      document: { sections: [], items: [] },
    });
    await api.ok("versions.submit", { note: "" });
    const hers = await api.ok("architecture.clientSummary", {}, "marie");
    expect(hers.summary).toMatchObject({
      lead: "Comment votre site est découpé, et ce qui se passe quand une cliente réserve.",
      byKoklo: true,
    });
    expect(hers.summary.measures).toEqual(
      expect.arrayContaining([
        { unit: "component", count: 11 },
        { unit: "decision", count: 4 },
        { unit: "flow", count: 3 },
      ]),
    );
    expect(JSON.stringify(hers)).not.toContain("architecture.sheet.");
    for (const [operation, input] of [
      ["architecture.overview", {}],
      ["architecture.items", { section: "flows" }],
      ["architecture.item", { section: "flows", id: "reserver" }],
      ["architecture.schema", {}],
      ["architecture.createItem", { section: "flows", data: { title: "Démo" } }],
      ["architecture.propose", {}],
      ["architecture.summary", {}],
    ] as const) {
      expect((await api.call(operation, input, "marie")).status, operation).toBe(403);
    }
  });

  it("keeps the module's closed lists equal to the spec format's", () => {
    expect([...ADR_STATUSES]).toEqual([...ArchitectureAdrSchema.shape.status.options]);
    expect(LAYERS.map((layer) => layer.id)).toEqual(SALON_LAYERS.map((layer) => layer.id));
  });
});
