import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  architectureAdrFormat,
  DELIVERABLE_ITEM_FORMATS,
  dataGroupsFormat,
  dataSummaryFormat,
  dataTableFormat,
  defineItemFormat,
  emitTableYaml,
  ITEM_ENVELOPE,
  technicalOperationFormat,
} from "../src/index.ts";

const table = {
  id: "rendez_vous",
  group: "reservations",
  title: "Rendez-vous",
  role: "Un créneau réservé par une cliente.",
  fields: [
    { name: "id", type: "uuid", primary: true, required: true, personal: false },
    {
      name: "creneau_id",
      type: "uuid",
      required: true,
      reference: "creneaux",
      personal: false,
    },
    { name: "note", type: "text", required: false, personal: true, max: 500 },
  ],
  relations: [{ target: "creneaux", cardinality: "n-1" }],
  proposedBy: "koklo",
  toReview: true,
  proposedWhy: "La fonctionnalité F-003 réserve un créneau.",
  addedIn: "0.1.0",
};

describe("defineItemFormat", () => {
  it("writes an item in English snake_case and reads it back the same", () => {
    expect(dataTableFormat.validate(table).ok).toBe(true);
    const content = dataTableFormat.emit(table as never);
    expect(content).toContain("proposed_by: koklo");
    expect(content).toContain("to_review: true");
    expect(content).toContain("added_in: v0.1.0");
    expect(content).toContain("reference: creneaux");
    expect(content.startsWith("id: rendez_vous\ngroup: reservations\ntitle: Rendez-vous\n")).toBe(
      true,
    );
    const parsed = dataTableFormat.parse("data/tables/rendez_vous.yaml", content);
    expect(parsed).toMatchObject({ ok: true, key: "rendez_vous", legacy: false });
    if (parsed.ok) expect(parsed.value).toEqual(table);
  });

  it("writes the same file whatever the data's key order", () => {
    const reversed = Object.fromEntries(Object.entries(table).reverse());
    expect(dataTableFormat.emit(reversed as never)).toBe(dataTableFormat.emit(table as never));
  });

  it("knows its paths and keys", () => {
    expect(dataTableFormat.pathOf("creneaux")).toBe("data/tables/creneaux.yaml");
    expect(dataTableFormat.owns("data/tables/creneaux.yaml")).toBe(true);
    expect(dataTableFormat.owns("data/tables/T-creneaux.yaml")).toBe(false);
    expect(dataTableFormat.owns("data/tables/a/b.yaml")).toBe(false);
    expect(technicalOperationFormat.keyOfPath("api/endpoints/rdv.create.yaml")).toBe("rdv.create");
    expect(technicalOperationFormat.owns("api/endpoints/E-rdv.yaml")).toBe(false);
    expect(dataGroupsFormat.keyOfPath("data/groups.yaml")).toBe("groups");
    expect(dataTableFormat.plannable).toBe(true);
    expect(dataGroupsFormat.plannable).toBe(false);
    expect(dataTableFormat.format).toBe(6);
  });

  it("refuses a file whose name is not its key, and reads past planned_for", () => {
    const content = dataTableFormat.emit(table as never);
    expect(dataTableFormat.parse("data/tables/creneaux.yaml", content).ok).toBe(false);
    const planned = `${content}planned_for: v0.2.0\n`;
    expect(dataTableFormat.parse("data/tables/rendez_vous.yaml", planned).ok).toBe(true);
  });

  it("gives readable issues for a value its schema refuses", () => {
    const refused = dataTableFormat.validate({ ...table, fields: [{ name: "x", type: "money" }] });
    expect(refused.ok).toBe(false);
    const twice = dataTableFormat.validate({
      ...table,
      fields: [table.fields[0], table.fields[0]],
    });
    expect(twice.ok).toBe(false);
  });

  it("needs the key of a single element when the path has none", () => {
    expect(() =>
      defineItemFormat({ kind: "x.y", path: "x/y.yaml", schema: z.strictObject({}) }),
    ).toThrow(/single/);
  });

  it("writes a Markdown item with its sections as the body", () => {
    const adr = {
      id: "ADR-001",
      group: "donnees",
      title: "Postgres pour tout",
      status: "accepted",
      context: "Une seule base.\n\nSimple à tenir.",
      decision: "Postgres.",
      consequences: "",
      ...{ toReview: true },
    };
    const content = architectureAdrFormat.emit(adr as never);
    expect(content).toContain("# ADR-001 · Postgres pour tout");
    expect(content).toContain("## Context\n\nUne seule base.\n\nSimple à tenir.\n");
    expect(content).not.toContain("context:");
    const parsed = architectureAdrFormat.parse("architecture/adr/ADR-001.md", content);
    expect(parsed).toMatchObject({ ok: true, key: "ADR-001" });
    if (parsed.ok) expect(parsed.value).toEqual(adr);
    expect(architectureAdrFormat.owns("architecture/adr/ADR-001-postgres.md")).toBe(false);
  });

  it("keeps the groups of each section in their order, a group once", () => {
    const groups = {
      tables: [
        { id: "reservations", title: "Réservations", description: "" },
        { id: "clientes", title: "Clientes", description: "Qui réserve." },
      ],
    };
    const content = dataGroupsFormat.emit(groups);
    const parsed = dataGroupsFormat.parse("data/groups.yaml", content);
    expect(parsed).toMatchObject({ ok: true, key: "groups", value: groups });
    const twice = { tables: [groups.tables[0], groups.tables[0]] };
    expect(dataGroupsFormat.validate(twice).ok).toBe(false);
  });

  it("reads and writes the summary a client reads", () => {
    const summary = {
      lead: "Ce que le site enregistre sur vos clientes.",
      points: [{ title: "Vos clientes", text: "Leur nom et leur téléphone." }],
      writtenBy: "koklo",
      at: "2027-01-01T10:00:00Z",
    };
    const content = dataSummaryFormat.emit(summary);
    expect(content).toContain("written_by: koklo");
    expect(dataSummaryFormat.parse("data/summary.yaml", content)).toMatchObject({
      ok: true,
      value: summary,
    });
    expect(dataSummaryFormat.validate({ ...summary, points: [] }).ok).toBe(false);
  });

  it("puts the review envelope on every item kind", () => {
    for (const formats of Object.values(DELIVERABLE_ITEM_FORMATS)) {
      for (const format of formats.filter((item) => item.plannable)) {
        const shape = Object.keys(ITEM_ENVELOPE);
        const refused = format.validate({ toReview: false });
        expect(refused.ok, format.kind).toBe(false);
        expect(shape).toContain("proposedWhy");
      }
    }
    const kinds = Object.entries(DELIVERABLE_ITEM_FORMATS).flatMap(([module, formats]) =>
      formats.map((format) => [module, format.kind]),
    );
    for (const [module, kind] of kinds) expect(kind?.startsWith(`${module}.`)).toBe(true);
  });
});

describe("legacy files", () => {
  it("reads a French table (v2) into a data.table, marked to rewrite", () => {
    const legacy = emitTableYaml({
      id: "T-rendez-vous",
      nom: "Rendez-vous",
      description: "Un créneau réservé.",
      zone: "Réservations",
      source: ["F-003"],
      champs: [
        { nom: "id", type: "uuid", cle: "primaire" },
        { nom: "creneau_id", type: "ref(T-creneaux)", contraintes: "Obligatoire" },
        { nom: "note", type: "texte(500)", contraintes: "Obligatoire, unique" },
        { nom: "etat", type: "enum", valeurs: ["pris", "annule"], donnees_personnelles: false },
        { nom: "telephone", type: "texte(20)", donnees_personnelles: true },
      ],
      relations: [{ vers: "T-creneaux", cardinalite: "n → 1" }],
    } as never);
    const parsed = dataTableFormat.parse("data/tables/rendez-vous.yaml", legacy);
    expect(parsed).toMatchObject({ ok: true, key: "rendez-vous", legacy: true });
    if (!parsed.ok) return;
    expect(parsed.value).toMatchObject({
      id: "rendez-vous",
      group: "reservations",
      title: "Rendez-vous",
      role: "Un créneau réservé.",
      sources: ["F-003"],
      relations: [{ target: "creneaux", cardinality: "n-1" }],
    });
    expect(parsed.value.fields).toEqual([
      { name: "id", type: "uuid", primary: true, required: true, personal: false },
      { name: "creneau_id", type: "uuid", required: true, reference: "creneaux", personal: false },
      { name: "note", type: "text", required: true, note: "unique", personal: false, max: 500 },
      { name: "etat", type: "enum", required: false, personal: false, values: ["pris", "annule"] },
      { name: "telephone", type: "text", required: false, personal: true, max: 20 },
    ]);
    // Written back in English at the same path.
    const rewritten = dataTableFormat.emit(parsed.value);
    expect(rewritten).not.toContain("champs");
    expect(dataTableFormat.parse("data/tables/rendez-vous.yaml", rewritten)).toMatchObject({
      ok: true,
      legacy: false,
    });
  });

  it("leaves a file that parses in neither format", () => {
    const parsed = dataTableFormat.parse("data/tables/x.yaml", "nom: X\nchamps: 3\n");
    expect(parsed.ok).toBe(false);
  });

  it("reads a French operation into a technical.operation", () => {
    const legacy = [
      "id: rdv.create",
      "type: ecriture",
      "zone: Rendez-vous",
      "composant: C-api",
      "permission: public",
      "resume: Réserver un créneau",
      "entree:",
      "  creneau_id:",
      "    type: uuid",
      "    contrainte: existe",
      "sortie:",
      "  id:",
      "    type: uuid",
      "erreurs:",
      "  - code: PRIS",
      "    quand: le créneau est déjà pris",
      "sert: [F-003]",
      "",
    ].join("\n");
    const parsed = technicalOperationFormat.parse("api/endpoints/rdv.create.yaml", legacy);
    expect(parsed).toMatchObject({
      ok: true,
      legacy: true,
      value: {
        id: "rdv.create",
        group: "rendez-vous",
        title: "Réserver un créneau",
        who: "public",
        access: "write",
        component: "C-api",
        input: [{ name: "creneau_id", type: "uuid", note: "existe" }],
        output: [{ name: "id", type: "uuid" }],
        errors: [{ code: "PRIS", when: "le créneau est déjà pris" }],
        features: ["F-003"],
      },
    });
  });
});
