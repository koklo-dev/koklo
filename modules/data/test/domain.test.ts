import { describe, expect, it } from "vitest";
import { SALON_DOMAINS, SALON_SAMPLES, SALON_TABLES } from "../src/demo/salon.ts";
import { fieldsFor } from "../src/domain/fields-for.ts";
import {
  cardinalityEnds,
  linkedTables,
  linksOf,
  missingSampleTables,
  referenceIssues,
  SampleInput,
  TableInput,
} from "../src/domain/tables.ts";

const ids = SALON_TABLES.map((table) => table.id);
const rendezVous = SALON_TABLES.find((table) => table.id === "rendez_vous")!;

describe("the salon's data model (boards DaDonnees*)", () => {
  it("holds 12 tables and 63 fields in 5 domains, and 3 sample sets", () => {
    expect(SALON_TABLES).toHaveLength(12);
    expect(SALON_TABLES.reduce((sum, table) => sum + table.fields.length, 0)).toBe(63);
    expect(new Set(SALON_TABLES.map((table) => table.group))).toEqual(
      new Set(SALON_DOMAINS.map((domain) => domain.id)),
    );
    expect(SALON_SAMPLES.map((sample) => sample.title)).toEqual([
      "Salon de démo",
      "Semaine chargée",
      "Cas limites",
    ]);
    // Every table a field or a sample set names exists, and every table parses as a person writes it.
    for (const table of SALON_TABLES) {
      expect(referenceIssues(table, ids, table.id)).toEqual([]);
      expect(TableInput.safeParse(table).success).toBe(true);
    }
    for (const sample of SALON_SAMPLES) expect(missingSampleTables(sample, ids)).toEqual([]);
  });
});

describe("referenceIssues (the old rule 4 of the spec format)", () => {
  it("names each field whose reference is missing, then each relation, and lets a table name itself", () => {
    const without = ids.filter((id) => id !== "clientes" && id !== "employees");
    expect(referenceIssues(rendezVous, without, "rendez_vous")).toEqual([
      { kind: "field", field: "cliente_id", table: "clientes" },
      { kind: "field", field: "employee_id", table: "employees" },
      { kind: "relation", table: "clientes" },
      { kind: "relation", table: "employees" },
    ]);
    const parent = { fields: [{ name: "parent_id", type: "uuid" as const, reference: "zones" }] };
    expect(referenceIssues(parent, [], "zones")).toEqual([]);
    expect(missingSampleTables({ tables: ["clientes", "avis"] }, ids)).toEqual(["avis"]);
  });
});

describe("linksOf and linkedTables", () => {
  it("gives each relation with its cardinality, optional when its field may stay empty", () => {
    const links = linksOf(SALON_TABLES);
    expect(links).toHaveLength(13);
    expect(links.filter((link) => link.from === "rendez_vous")).toEqual([
      {
        from: "rendez_vous",
        field: "cliente_id",
        to: "clientes",
        cardinality: "n-1",
        optional: false,
      },
      {
        from: "rendez_vous",
        field: "creneau_id",
        to: "creneaux",
        cardinality: "1-1",
        optional: false,
      },
      {
        from: "rendez_vous",
        field: "prestation_id",
        to: "prestations",
        cardinality: "n-1",
        optional: false,
      },
      {
        from: "rendez_vous",
        field: "employee_id",
        to: "employees",
        cardinality: "n-1",
        optional: true,
      },
    ]);
    expect(links).toContainEqual({
      from: "acomptes",
      field: "rendez_vous_id",
      to: "rendez_vous",
      cardinality: "1-1",
      optional: false,
    });
    // A many to many no field holds: who does which service.
    expect(links).toContainEqual({
      from: "employees",
      field: null,
      to: "prestations",
      cardinality: "n-n",
      optional: false,
    });
    expect(cardinalityEnds({ cardinality: "n-1", optional: true })).toEqual(["n", "0..1"]);
    expect(cardinalityEnds({ cardinality: "1-0..1", optional: false })).toEqual(["1", "0..1"]);
    expect(cardinalityEnds({ cardinality: "n-n", optional: false })).toEqual(["n", "n"]);
    expect(linkedTables(rendezVous)).toEqual(["clientes", "creneaux", "prestations", "employees"]);
  });

  it("draws a reference no relation declares as many to one, and leaves out a table that is gone", () => {
    const tables = [
      {
        id: "avis",
        fields: [{ name: "cliente_id", type: "uuid" as const, reference: "clientes" }],
      },
      { id: "clientes", relations: [{ target: "gone", cardinality: "n-1" }] },
    ];
    expect(linksOf(tables)).toEqual([
      { from: "avis", field: "cliente_id", to: "clientes", cardinality: "n-1", optional: true },
    ]);
  });
});

describe("what a person writes of a table", () => {
  it("takes a type from the closed list only, and a reference only on a uuid", () => {
    const table = (field: Record<string, unknown>) =>
      TableInput.safeParse({ title: "Avis", fields: [field] });
    expect(table({ name: "note", type: "stars" }).success).toBe(false);
    expect(table({ name: "Note", type: "text" }).success).toBe(false);
    expect(table({ name: "cliente_id", type: "text", reference: "clientes" }).success).toBe(false);
    expect(table({ name: "statut", type: "enum" }).success).toBe(false);
    const parsed = TableInput.parse({
      title: " Avis ",
      fields: [{ name: "cliente_id", type: "uuid", reference: "clientes", note: " " }],
    });
    expect(parsed).toEqual({
      title: "Avis",
      role: "",
      fields: [
        {
          name: "cliente_id",
          type: "uuid",
          reference: "clientes",
          required: false,
          personal: false,
        },
      ],
      relations: [],
    });
    expect(
      TableInput.safeParse({
        title: "Avis",
        fields: [
          { name: "a", type: "text" },
          { name: "a", type: "text" },
        ],
      }).success,
    ).toBe(false);
    expect(SampleInput.parse({ title: "Démo" })).toEqual({
      title: "Démo",
      content: "",
      purpose: "",
      tables: [],
    });
  });
});

describe("fieldsFor", () => {
  it("gives a table by id or title, one field of a table, a field alone wherever it is, and what is unknown", () => {
    const picked = fieldsFor(SALON_TABLES, [
      "Rendez vous",
      "clientes.email",
      "actif",
      "x.y",
      "nope",
    ]);
    expect(
      picked.tables.map((table) => [table.id, table.fields.map((field) => field.name)]),
    ).toEqual([
      ["clientes", ["email"]],
      [
        "rendez_vous",
        [
          "id",
          "cliente_id",
          "creneau_id",
          "prestation_id",
          "employee_id",
          "statut",
          "lien_annulation",
          "rappel_envoye_le",
          "cree_le",
        ],
      ],
      ["employees", ["actif"]],
    ]);
    expect(picked.tables[0]?.fields[0]).toEqual({
      name: "email",
      type: "text",
      required: false,
      note: "Facultatif",
      reference: null,
      personal: true,
    });
    expect(picked.unknown).toEqual(["x.y", "nope"]);
    expect(fieldsFor(SALON_TABLES, ["clientes.nope"]).unknown).toEqual(["clientes.nope"]);
    expect(picked.matched).toEqual([
      {
        name: "Rendez vous",
        table: "rendez_vous",
        fields: picked.tables[1]?.fields.map((field) => field.name),
      },
      { name: "clientes.email", table: "clientes", fields: ["email"] },
      { name: "actif", table: "employees", fields: ["actif"] },
    ]);
  });

  it("reads a screen's entities in the singular and with accents: Créneau.début is creneaux.debut (KO-1311)", () => {
    const picked = fieldsFor(SALON_TABLES, [
      "Créneau.début",
      "Créneau.libre",
      "Employée.prénom",
      "Prestation.durée",
    ]);
    expect(picked.matched).toEqual([
      { name: "Créneau.début", table: "creneaux", fields: ["debut"] },
      { name: "Employée.prénom", table: "employees", fields: ["prenom"] },
    ]);
    expect(picked.tables.find((table) => table.id === "creneaux")?.fields).toEqual([
      {
        name: "debut",
        type: "timestamp",
        required: true,
        note: null,
        reference: null,
        personal: false,
      },
    ]);
    expect(picked.unknown).toEqual(["Créneau.libre", "Prestation.durée"]);
  });
});
