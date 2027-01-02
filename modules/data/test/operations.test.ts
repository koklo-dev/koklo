import { describe, expect, it } from "vitest";
import { SALON_DOMAINS, SALON_SAMPLES, SALON_TABLES } from "../src/demo/salon.ts";
import { world } from "./context.ts";

/** The salon's model in the in-memory spec: the groups file, the 6 tables and the 3 sample sets. */
function salon(permissions?: readonly string[]) {
  const w = world(permissions);
  w.add("data.group", { tables: SALON_DOMAINS.map((domain) => ({ ...domain })) });
  for (const table of SALON_TABLES) w.add("data.table", { ...table });
  for (const sample of SALON_SAMPLES) w.add("data.sample", { ...sample });
  return w;
}

describe("the Data deliverable's operations (KO-1304)", () => {
  it("counts the diagram's tables and domains, and 12 tables · 63 fields · 3 samples", async () => {
    const overview = await salon().call("overview");
    expect(
      overview.sections.map((section: { id: string; items: number; groups: number }) => [
        section.id,
        section.items,
        section.groups,
      ]),
    ).toEqual([
      ["diagram", 12, 5],
      ["tables", 12, 5],
      ["samples", 3, 0],
      ["summary", 0, 0],
    ]);
    expect(overview.measures).toEqual([
      { unit: "table", count: 12 },
      { unit: "field", count: 63 },
      { unit: "sample", count: 3 },
    ]);
  });

  it("draws the domains with their tables and fields, and the links from the fields that hold them", async () => {
    const w = salon();
    w.add("data.table", { id: "brouillon", title: "Brouillon", fields: [] }, null);
    const diagram = await w.call("diagram", { version: "v0.1.0" });
    expect(
      diagram.domains.map((domain: { id: string; tables: { id: string }[] }) => [
        domain.id,
        domain.tables.map((table) => table.id),
      ]),
    ).toEqual([
      ["clientes", ["clientes", "consentements"]],
      ["reservations", ["creneaux", "fermetures", "rendez_vous"]],
      ["salon", ["categories", "employees", "horaires", "prestations"]],
      ["messages", ["rappels_sms"]],
      ["paiements", ["acomptes", "remboursements"]],
    ]);
    expect(diagram.ungrouped).toEqual([]);
    expect(diagram.links).toHaveLength(13);
    expect(diagram.links).toContainEqual({
      from: "rendez_vous",
      field: "employee_id",
      to: "employees",
      cardinality: "n-1",
      optional: true,
    });
    const rendezVous = diagram.domains[1].tables[2];
    expect(rendezVous).toMatchObject({ id: "rendez_vous", title: "Rendez-vous" });
    expect(rendezVous.sources).toEqual(["F-004", "F-007", "F-015", "R-002"]);
    expect(rendezVous.fields[0]).toEqual({
      name: "id",
      type: "uuid",
      primary: true,
      required: true,
      reference: null,
      personal: false,
      note: "",
    });
    expect(rendezVous.fields[4]).toMatchObject({
      name: "employee_id",
      reference: "employees",
      required: false,
    });
    // Without a version, every table: the one planned for later is in no domain.
    expect((await w.call("diagram")).ungrouped).toEqual([
      { id: "brouillon", title: "Brouillon", role: "", fields: [], sources: [] },
    ]);
  });

  it("reads a table's row, sheet and fields as the boards show them", async () => {
    const w = salon();
    const page = await w.call("items", { section: "tables", group: "reservations" });
    expect(
      page.items.map((item: { id: string; cells: string[] }) => [item.id, ...item.cells]),
    ).toEqual([
      ["creneaux", "4", "employees"],
      ["fermetures", "5", "employees"],
      ["rendez_vous", "9", "clientes, creneaux, prestations, employees"],
    ]);
    const clientes = await w.call("item", { section: "tables", id: "clientes" });
    expect(clientes.sheet.rows).toEqual([
      { label: "data.sheet.domain", value: "Clientes" },
      { label: "data.sheet.role", value: "Une cliente du salon." },
      { label: "data.sheet.linked", value: "data.sheet.noLink" },
    ]);
    expect(clientes.sheet.table.columns).toEqual([
      "data.column.field",
      "data.column.type",
      "data.column.required",
      "data.column.note",
    ]);
    expect(clientes.sheet.table.rows[4]).toEqual([
      "email",
      "data.type.text",
      "data.value.no",
      "Facultatif",
    ]);
    const samples = await w.call("items", { section: "samples" });
    expect(
      samples.items.map((item: { title: string; summary: string; cells: string[] }) => [
        item.title,
        item.summary,
        ...item.cells,
      ]),
    ).toContainEqual([
      "Salon de démo",
      "12 prestations, 3 employées, 40 rendez-vous sur 2 semaines",
      "Recette et essais de Marie",
    ]);
    const demo = await w.call("item", { section: "samples", id: "demo" });
    expect(demo.sheet.rows.map((row: { label: string }) => row.label)).toEqual([
      "data.sheet.content",
      "data.sheet.purpose",
      "data.sheet.tables",
    ]);
  });

  it("refuses a table whose field names a missing table, with the field, and a sample set naming one", async () => {
    const w = salon();
    await expect(
      w.call("createItem", {
        section: "tables",
        group: "clientes",
        data: { title: "Avis", fields: [{ name: "salon_id", type: "uuid", reference: "salons" }] },
      }),
    ).rejects.toMatchObject({
      messageKey: "data.error.unknownReference",
      params: { field: "salon_id", table: "salons" },
    });
    await expect(
      w.call("createItem", {
        section: "tables",
        data: { title: "Avis", relations: [{ target: "salons", cardinality: "n-1" }] },
      }),
    ).rejects.toMatchObject({
      messageKey: "data.error.unknownRelation",
      params: { table: "salons" },
    });
    await expect(
      w.call("createItem", { section: "samples", data: { title: "Vide", tables: ["salons"] } }),
    ).rejects.toMatchObject({ messageKey: "data.error.unknownSampleTable" });
    expect(w.writes).toEqual([]);

    const made = await w.call("createItem", {
      section: "tables",
      group: "clientes",
      data: {
        title: "Avis",
        fields: [{ name: "cliente_id", type: "uuid", reference: "clientes", required: true }],
      },
    });
    expect(made.item).toMatchObject({ id: "avis", group: "clientes", title: "Avis" });
    expect(w.writes[0]).toMatchObject({
      op: "create",
      kind: "data.table",
      data: {
        id: "avis",
        group: "clientes",
        fields: [
          {
            name: "cliente_id",
            type: "uuid",
            reference: "clientes",
            required: true,
            personal: false,
          },
        ],
        relations: [],
        addedIn: "0.1.0",
      },
    });
  });

  it("reads the fields a list of names speaks of", async () => {
    const picked = await salon().call("fieldsFor", { names: ["acomptes.montant_cents"] });
    expect(picked).toEqual({
      tables: [
        {
          id: "acomptes",
          title: "Acomptes",
          role: "L’acompte payé à la réservation.",
          fields: [
            {
              name: "montant_cents",
              type: "integer",
              required: true,
              note: null,
              reference: null,
              personal: false,
            },
          ],
        },
      ],
      matched: [{ name: "acomptes.montant_cents", table: "acomptes", fields: ["montant_cents"] }],
      unknown: [],
    });
  });
});
