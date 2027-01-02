import { describe, expect, it } from "vitest";
import { SALON_COMPONENTS, SALON_DECISIONS, SALON_FLOWS, SALON_LAYERS } from "../src/demo/salon.ts";
import { world } from "./context.ts";

/**
 * KO-1310: the Architecture deliverable's operations over the in-memory spec: the components by layer, the decisions
 * (`ADR-nnn`), the flows, the schema and its checks (a component with no layer, a link or a step to a component that
 * does not exist).
 */

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

const plain = (value: unknown): Json => JSON.parse(JSON.stringify(value));

/** The salon's architecture written by hand: the layers, then the components, the decisions and the flows. */
async function salon(w: ReturnType<typeof world>) {
  for (const { id, title, description } of SALON_LAYERS) {
    await w.call("createGroup", { section: "components", id, title, description });
  }
  // A component links only to components that exist: the ones linked to come first.
  const written = new Set<string>();
  const pending = [...SALON_COMPONENTS];
  while (pending.length > 0) {
    const index = pending.findIndex((component) =>
      component.links.every((link) => written.has(link.to) || link.to === component.id),
    );
    const next = index === -1 ? 0 : index;
    const [{ id, group, links, ...component }] = pending.splice(next, 1) as [
      (typeof SALON_COMPONENTS)[number],
    ];
    // A cycle (Stripe confirms to the API, which calls Stripe): the link is added once both exist.
    const now = links.filter((link) => written.has(link.to) || link.to === id);
    await w.call("createItem", {
      section: "components",
      group,
      id,
      data: plain({ ...component, links: now }),
    });
    written.add(id);
  }
  for (const component of SALON_COMPONENTS) {
    const item = await w.call("item", { section: "components", id: component.id });
    if ((item.data.links ?? []).length === component.links.length) continue;
    await w.call("updateItem", {
      section: "components",
      id: component.id,
      baseVersion: item.item.version,
      data: plain({ links: component.links }),
    });
  }
  for (const { id, ...decision } of SALON_DECISIONS) {
    await w.call("createItem", { section: "decisions", id, data: plain(decision) });
  }
  for (const { id, ...flow } of SALON_FLOWS) {
    await w.call("createItem", { section: "flows", id, data: plain(flow) });
  }
}

describe("the Architecture deliverable's operations (KO-1310)", () => {
  it("holds the salon's components by layer, its decisions and its flows, counted", async () => {
    const w = world();
    await salon(w);
    const overview = await w.call("overview");
    expect(
      overview.sections.map((section: Json) => [section.id, section.kind, section.items]),
    ).toEqual([
      ["schema", "diagram", 11],
      ["components", "list", 11],
      ["decisions", "list", 4],
      ["flows", "list", 3],
      ["summary", "summary", 0],
    ]);
    expect(overview.measures).toEqual(
      expect.arrayContaining([
        { unit: "component", count: 11 },
        { unit: "decision", count: 4 },
        { unit: "flow", count: 3 },
      ]),
    );
    const groups = await w.call("groups", { section: "components" });
    expect(groups.groups.map((group: Json) => [group.id, group.title, group.count])).toEqual([
      ["utilisateurs", "Utilisateurs", 3],
      ["applications", "Applications", 2],
      ["services", "Services", 2],
      ["donnees", "Données et services externes", 4],
    ]);
  });

  it("shows a component's layer, role, technology and links, asynchronous ones said", async () => {
    const w = world();
    await salon(w);
    const api = await w.call("item", { section: "components", id: "api" });
    expect(api.sheet.rows).toEqual([
      { label: "architecture.sheet.layer", value: "Services" },
      {
        label: "architecture.sheet.role",
        value: SALON_COMPONENTS.find((component) => component.id === "api")?.role,
      },
      { label: "architecture.sheet.technology", value: "Hono + oRPC" },
    ]);
    expect(api.sheet.table).toMatchObject({
      title: "architecture.sheet.links",
      rows: [
        ["→ stripe", "crée, rembourse", "architecture.mode.sync"],
        ["→ base", "SQL", "architecture.mode.sync"],
        ["→ taches", "planifie", "architecture.mode.async"],
      ],
    });
    const listed = await w.call("items", { section: "components", group: "services" });
    expect(listed.items.map((row: Json) => [row.id, row.cells])).toEqual([
      ["api", ["Hono + oRPC"]],
      ["taches", ["pg-boss"]],
    ]);
  });

  it("numbers a decision after the highest ADR, and shows its status, context, decision and consequences", async () => {
    const w = world();
    await salon(w);
    const created = await w.call("createItem", {
      section: "decisions",
      data: {
        title: "Une sauvegarde chaque nuit",
        context: "Les rendez-vous ne doivent jamais se perdre.\n\nLe salon n’a pas d’autre copie.",
        decision: "Une sauvegarde de la base chaque nuit, gardée 30 jours.",
      },
    });
    expect(created.item.id).toBe("ADR-005");
    const adr = await w.call("item", { section: "decisions", id: "ADR-005" });
    expect(adr.sheet.rows).toEqual([
      { label: "architecture.sheet.status", value: "architecture.status.proposed" },
      {
        label: "architecture.sheet.context",
        value: "Les rendez-vous ne doivent jamais se perdre.\n\nLe salon n’a pas d’autre copie.",
      },
      {
        label: "architecture.sheet.decision",
        value: "Une sauvegarde de la base chaque nuit, gardée 30 jours.",
      },
    ]);
    const listed = await w.call("items", { section: "decisions" });
    expect(listed.items[0]).toMatchObject({
      id: "ADR-001",
      title: "Une seule API typée pour le site et l’espace du salon",
      cells: ["architecture.status.accepted"],
    });
  });

  it("lists a flow's steps in order, from → to, and its components", async () => {
    const w = world();
    await salon(w);
    const flow = await w.call("item", { section: "flows", id: "rappel" });
    expect(flow.sheet.rows).toEqual([
      {
        label: "architecture.sheet.description",
        value: "La veille à 18 h, chaque cliente reçoit son rappel avec le lien d’annulation.",
      },
      { label: "architecture.sheet.participants", value: "taches, base, brevo, cliente" },
    ]);
    expect(flow.sheet.table.rows).toEqual([
      ["1", "taches", "→ base", "Rendez-vous de demain, non annulés", "architecture.mode.sync"],
      ["2", "taches", "→ brevo", "Envoie le SMS", "architecture.mode.async"],
      ["3", "brevo", "→ cliente", "SMS avec le lien d’annulation", "architecture.mode.async"],
      ["4", "taches", "→ base", "Note le rappel envoyé", "architecture.mode.sync"],
    ]);
    const listed = await w.call("items", { section: "flows" });
    expect(listed.items.map((row: Json) => [row.id, row.cells])).toEqual([
      ["annuler", ["5"]],
      ["rappel", ["4"]],
      ["reserver", ["13"]],
    ]);
  });

  it("refuses a link or a flow's step to a component that does not exist, naming it", async () => {
    const w = world();
    await salon(w);
    await expect(
      w.call("createItem", {
        section: "components",
        group: "services",
        data: { title: "Cache", links: [{ to: "redis", label: "Lit" }] },
      }),
    ).rejects.toMatchObject({
      messageKey: "architecture.error.unknownLink",
      params: { component: "redis" },
    });
    await expect(
      w.call("createItem", {
        section: "flows",
        data: {
          title: "Payer en boutique",
          steps: [
            { from: "gerante", to: "espace", label: "Encaisse" },
            { from: "espace", to: "caisse", label: "Imprime le ticket" },
          ],
        },
      }),
    ).rejects.toMatchObject({
      messageKey: "architecture.error.unknownStep",
      params: { step: 2, component: "caisse" },
    });
    expect(w.rows.some((row) => row.key === "cache" || row.key === "payer_en_boutique")).toBe(
      false,
    );
  });

  it("draws the schema by layer, flags a component with no layer and a step whose component was removed", async () => {
    const w = world();
    await salon(w);
    await w.call("createItem", {
      section: "components",
      data: { title: "Surveillance", technology: "Uptime Kuma" },
    });
    const schema = await w.call("schema");
    expect(
      schema.layers.map((layer: Json) => [layer.title, layer.components.map((c: Json) => c.id)]),
    ).toEqual([
      ["Utilisateurs", ["cliente", "employee", "gerante"]],
      ["Applications", ["espace", "site"]],
      ["Services", ["api", "taches"]],
      ["Données et services externes", ["base", "brevo", "sauvegardes", "stripe"]],
    ]);
    expect(schema.ungrouped).toEqual([
      {
        id: "surveillance",
        title: "Surveillance",
        kind: "service",
        role: "",
        technology: "Uptime Kuma",
        owns: [],
        serves: [],
        decisions: [],
      },
    ]);
    expect(schema.links).toContainEqual({
      from: "taches",
      to: "brevo",
      label: "SMS la veille",
      async: false,
      known: true,
    });
    expect(schema.issues).toEqual({
      noLayer: ["surveillance"],
      unknownLinks: [],
      unknownSteps: [],
    });
    const surveillance = await w.call("item", { section: "components", id: "surveillance" });
    expect(surveillance.sheet.rows[0]).toEqual({
      label: "architecture.sheet.layer",
      value: "architecture.sheet.noLayer",
    });

    // The SMS service removed: the flows and the link that name it are flagged, never broken.
    const sms = await w.call("item", { section: "components", id: "brevo" });
    await w.call("deleteItem", {
      section: "components",
      id: "brevo",
      baseVersion: sms.item.version,
    });
    const after = await w.call("schema");
    expect(after.issues.unknownLinks).toEqual([{ from: "taches", to: "brevo" }]);
    expect(after.issues.unknownSteps).toEqual([
      { flow: "rappel", step: 2, component: "brevo" },
      { flow: "rappel", step: 3, component: "brevo" },
    ]);
  });

  it("reads the schema of one version only when asked", async () => {
    const w = world();
    w.add("architecture.component", { id: "api", title: "API", group: "services" }, "0.1.0");
    w.add("architecture.component", { id: "cache", title: "Cache", group: "services" }, "0.2.0");
    expect((await w.call("schema", { version: "0.1.0" })).components).toBe(1);
    expect((await w.call("schema")).components).toBe(2);
  });
});
