import { readFileSync } from "node:fs";
import { PLANNABLE_KINDS } from "@koklo/contract";
import { dataTableFormat } from "@koklo/schema";
import { describe, expect, it } from "vitest";
import { defaultCodecs, deliverableCodec } from "../src/codecs.ts";

/** KO-1301: the engine's deliverables have codecs made from their formats, under their module, in format 6. */
const codecs = defaultCodecs();

const table = {
  id: "creneaux",
  group: "reservations",
  title: "Créneaux",
  role: "Les plages ouvertes à la réservation.",
  fields: [{ name: "id", type: "uuid", primary: true, required: true, personal: false }],
  relations: [],
};

describe("the deliverables' codecs (KO-1301)", () => {
  it("lists each module's kinds, synced only while the module is on", () => {
    expect(codecs.kindsOf("data")).toEqual([
      "data.group",
      "data.table",
      "data.sample",
      "data.summary",
    ]);
    expect(codecs.kindsOf("technical")).toContain("technical.operation");
    expect(codecs.kindsOf("architecture")).toContain("architecture.adr");
    expect(codecs.kindsOf("functional")).toEqual(["functional.group", "functional.feature"]);
    expect(codecs.modules().sort()).toEqual([
      "architecture",
      "data",
      "design",
      "functional",
      "technical",
    ]);
  });

  it("moves the manifest format by format, each move taking the kinds of its format and above", () => {
    const moves = codecs.formatMoves();
    expect(moves.map((move) => [move.from, move.to])).toEqual([
      [3, 4],
      [4, 5],
      [5, 6],
    ]);
    expect(moves[0]?.kinds).toEqual(expect.arrayContaining(["design.screen", "data.table"]));
    expect(moves[1]?.kinds).not.toContain("design.screen");
    expect(moves[2]?.kinds).toEqual(expect.arrayContaining(codecs.kindsOf("data")));
    expect(moves[2]?.kinds).not.toContain("mockups.mockup");
  });

  it("plans the kinds PLANNABLE_KINDS lists, and those only", () => {
    expect(codecs.plannableKinds().sort()).toEqual([...PLANNABLE_KINDS].sort());
    expect(codecs.get("data.group").plannable).toBeUndefined();
  });

  it("plans the same kinds in the database's default plan (migration plannable-deliverable-items)", () => {
    const sql = readFileSync(
      new URL("../../db/migrations/0034_plannable-deliverable-items.sql", import.meta.url),
      "utf8",
    );
    const listed = [...(/IN \(([^)]*)\)/.exec(sql)?.[1] ?? "").matchAll(/'([^']+)'/g)].map(
      (found) => found[1],
    );
    expect(listed.sort()).toEqual([...PLANNABLE_KINDS].sort());
  });

  it("writes a table with its planned_for and reads both back", () => {
    const codec = codecs.get("data.table");
    expect(codec.validate(table)).toEqual({ ok: true, data: table });
    expect(codec.pathOf("creneaux", table)).toBe("data/tables/creneaux.yaml");
    expect(codecs.forPath("data/tables/creneaux.yaml")?.kind).toBe("data.table");
    const file = codec.emit(table, "0.2.0");
    expect(file.endsWith("planned_for: v0.2.0\n")).toBe(true);
    expect(codec.parse("data/tables/creneaux.yaml", file)).toEqual({
      ok: true,
      key: "creneaux",
      data: table,
      plannedFor: "0.2.0",
    });
    expect(codec.validate({ ...table, fields: "x" }).ok).toBe(false);
  });

  it("marks a legacy French table to rewrite", () => {
    const codec = codecs.get("data.table");
    const legacy = "id: T-creneaux\nnom: Créneaux\nchamps:\n  - nom: id\n    type: uuid\n";
    expect(codec.parse("data/tables/creneaux.yaml", legacy)).toMatchObject({
      ok: true,
      key: "creneaux",
      legacy: true,
    });
  });

  it("takes a module other than the kind's prefix when asked", () => {
    expect(deliverableCodec(dataTableFormat).module).toBe("data");
    expect(deliverableCodec(dataTableFormat, { module: "security" }).module).toBe("security");
  });
});
