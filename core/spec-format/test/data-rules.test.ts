import { describe, expect, it } from "vitest";
import { checkSpec, type SpecFile } from "../src/index.ts";
import { codes, v2Files } from "./helpers.ts";

/**
 * TK-107 batch A (B386): R4 references of tables and example sets, and rule 7 of a table used by a set.
 * Base: the test v2 spec (F-001, F-004, R-003, T-user, T-session).
 */
const withV2 = (changes: Record<string, string | null>): SpecFile[] => {
  const byPath = new Map(v2Files().map((f) => [f.path, f.content]));
  for (const [path, content] of Object.entries(changes)) {
    if (content === null) byPath.delete(path);
    else byPath.set(path, content);
  }
  return [...byPath].map(([path, content]) => ({ path, content }));
};

const table = (extra: string, champs = "  - { nom: id, type: uuid, cle: primaire }\n") =>
  `id: T-client\nnom: Client\n${extra}champs:\n${champs}`;
const TABLE_PATH = "data/tables/client.yaml";
const FIXTURE_PATH = "data/fixtures/FX-clients.yaml";
const fixture = (lignes: string, tableId = "T-client") =>
  `id: FX-clients\ntitre: Clients\ntable: ${tableId}\nlignes:\n${lignes}`;

const errors = (files: SpecFile[]) =>
  checkSpec(files).issues.filter((issue) => issue.severity === "error");
const used = { "data/tables/session.yaml": null };

describe("R4: references of a table", () => {
  it("source to F-999: R4_UNKNOWN_FEATURE with message", () => {
    const issues = errors(withV2({ [TABLE_PATH]: table("source: [F-999]\n") }));
    expect(codes(issues)).toEqual(["R4_UNKNOWN_FEATURE"]);
    expect(issues[0]?.message).toContain("F-999");
    expect(issues[0]?.pointer).toBe("/source/0");
  });

  it("source to R-999: R4_UNKNOWN_RULE", () => {
    const issues = errors(withV2({ [TABLE_PATH]: table("source: [R-999]\n") }));
    expect(codes(issues)).toEqual(["R4_UNKNOWN_RULE"]);
    expect(issues[0]?.pointer).toBe("/source/0");
  });

  it("source to existing F-001 and R-003: accepted", () => {
    expect(errors(withV2({ [TABLE_PATH]: table("source: [F-001, R-003]\n") }))).toEqual([]);
  });

  it("rule of a field to R-999: R4_UNKNOWN_RULE", () => {
    const champs = "  - { nom: id, type: uuid, cle: primaire, regle: R-999 }\n";
    const issues = errors(withV2({ [TABLE_PATH]: table("", champs) }));
    expect(codes(issues)).toEqual(["R4_UNKNOWN_RULE"]);
    expect(issues[0]?.pointer).toBe("/champs/0/regle");
  });

  it("ref(T-absente) : R4_UNKNOWN_TABLE", () => {
    const champs = "  - { nom: ville_id, type: ref(T-absente) }\n";
    const issues = errors(withV2({ [TABLE_PATH]: table("", champs) }));
    expect(codes(issues)).toEqual(["R4_UNKNOWN_TABLE"]);
    expect(issues[0]?.pointer).toBe("/champs/0/type");
  });

  it("ref to a table of the same batch: accepted", () => {
    const champs = "  - { nom: user_id, type: ref(T-user) }\n";
    expect(errors(withV2({ [TABLE_PATH]: table("", champs) }))).toEqual([]);
  });

  it("unknown vers: R4_UNKNOWN_TABLE; table of the same batch: accepted", () => {
    const rel = (vers: string) => `relations:\n  - { vers: ${vers}, cardinalite: "n → 1" }\n`;
    const bad = errors(withV2({ [TABLE_PATH]: table(rel("T-absente")) }));
    expect(codes(bad)).toEqual(["R4_UNKNOWN_TABLE"]);
    expect(bad[0]?.pointer).toBe("/relations/0/vers");
    expect(errors(withV2({ [TABLE_PATH]: table(rel("T-user")) }))).toEqual([]);
  });

  it("deleting a table targeted by a relation or a ref field is refused", () => {
    const issues = errors(withV2({ "data/tables/user.yaml": null }));
    expect(codes(issues)).toEqual(expect.arrayContaining(["R4_UNKNOWN_TABLE"]));
  });
});

describe("R4 : jeux d'exemple", () => {
  const files = (lignes: string, tableId?: string) =>
    withV2({
      [TABLE_PATH]: table("", "  - { nom: nom, type: texte(80) }\n"),
      [FIXTURE_PATH]: fixture(lignes, tableId),
      ...used,
    });

  it("unknown table: R4_UNKNOWN_TABLE", () => {
    const issues = errors(files("  - { nom: Léa }\n", "T-absente"));
    expect(codes(issues)).toEqual(["R4_UNKNOWN_TABLE"]);
    expect(issues[0]?.pointer).toBe("/table");
  });

  it("row key outside the table's fields: R4_UNKNOWN_FIELD", () => {
    const issues = errors(files("  - { nom: Léa, ville: Lyon }\n"));
    expect(codes(issues)).toEqual(["R4_UNKNOWN_FIELD"]);
    expect(issues[0]?.pointer).toBe("/lignes/0/ville");
  });

  it("valid set: no error, and the table is not orphaned (rule 7)", () => {
    const report = checkSpec(files("  - { nom: Léa }\n"));
    expect(report.counts.error).toBe(0);
    expect(codes(report.issues)).not.toContain("R7_ORPHAN_TABLE");
  });

  it("without a set or a reference, the same table is orphaned (R7_ORPHAN_TABLE)", () => {
    const report = checkSpec(
      withV2({ [TABLE_PATH]: table("", "  - { nom: nom, type: texte(80) }\n"), ...used }),
    );
    expect(report.issues.filter((i) => i.entityId === "T-client").map((i) => i.code)).toEqual([
      "R7_ORPHAN_TABLE",
    ]);
  });
});
