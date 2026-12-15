import { describe, expect, it } from "vitest";
import {
  type Fixture,
  FixtureSchema,
  fixtureRowCount,
  generateFixturePage,
  generateFixtureRow,
} from "../src/index.ts";

/** TK-110 batch A (B485): deterministic generated rows by (seed, rank), direct access, page in O(size). */
const fixture = (generation: Record<string, unknown> = {}, lignes: unknown[] = []): Fixture =>
  FixtureSchema.parse({
    id: "FX-rdv",
    titre: "Rendez-vous",
    table: "T-rdv",
    lignes,
    generation: {
      graine: 1240,
      total: 1240,
      regles: {
        id: { type: "sequence", prefixe: "RDV-", debut: 1 },
        statut: { type: "choix", valeurs: ["prévu", "fait", "annulé"] },
        age: { type: "entier", min: 18, max: 90 },
        jour: { type: "date", debut: "2026-01-01", jours: 300 },
        nom: { type: "nom" },
        email: { type: "email" },
      },
      ...generation,
    },
  });

describe("generateFixtureRow", () => {
  it("same (seed, rank): same row, whatever the call order", () => {
    const f = fixture();
    const first = generateFixtureRow(f, 777);
    generateFixtureRow(f, 1);
    expect(generateFixtureRow(f, 777)).toEqual(first);
  });

  it("another seed changes the rows", () => {
    expect(generateFixtureRow(fixture({ graine: 7 }), 10)).not.toEqual(
      generateFixtureRow(fixture(), 10),
    );
  });

  it("applies each rule: sequence, choice, bounded integer, date, name, exemple.fr email", () => {
    const f = fixture();
    for (let k = 1; k <= 200; k++) {
      const row = generateFixtureRow(f, k);
      expect(row?.id).toBe(`RDV-${k}`);
      expect(["prévu", "fait", "annulé"]).toContain(row?.statut);
      expect(row?.age).toBeGreaterThanOrEqual(18);
      expect(row?.age).toBeLessThanOrEqual(90);
      expect(String(row?.jour)).toMatch(/^2026-\d{2}-\d{2}$/);
      expect(String(row?.nom).length).toBeGreaterThan(2);
      expect(String(row?.email)).toMatch(/^[a-z0-9.-]+@exemple\.fr$/);
    }
  });

  it("sequence without a prefix: number; custom start", () => {
    const f = fixture({ regles: { n: { type: "sequence", debut: 100 } } });
    expect(generateFixtureRow(f, 3)).toEqual({ n: 102 });
  });

  it("date: up to start + days, at most", () => {
    const f = fixture({ regles: { d: { type: "date", debut: "2026-12-30", jours: 2 } } });
    const days = new Set(Array.from({ length: 60 }, (_, i) => generateFixtureRow(f, i + 1)?.d));
    expect([...days].sort()).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });

  it("the stored rows come first, generation resumes at the next rank", () => {
    const f = fixture({ total: 5 }, [{ id: "A" }, { id: "B" }]);
    expect(generateFixtureRow(f, 2)).toEqual({ id: "B" });
    expect(generateFixtureRow(f, 3)?.id).toBe("RDV-3");
  });

  it("outside the set (0, total + 1, without generation): undefined", () => {
    const f = fixture();
    expect(generateFixtureRow(f, 0)).toBeUndefined();
    expect(generateFixtureRow(f, 1241)).toBeUndefined();
    const stored = FixtureSchema.parse({
      id: "FX-a",
      titre: "A",
      table: "T-a",
      lignes: [{ a: 1 }],
    });
    expect(generateFixtureRow(stored, 1)).toEqual({ a: 1 });
    expect(generateFixtureRow(stored, 2)).toBeUndefined();
  });
});

describe("fixtureRowCount and generateFixturePage", () => {
  it("total of the generation block, otherwise number of stored rows", () => {
    expect(fixtureRowCount(fixture())).toBe(1240);
    expect(
      fixtureRowCount(
        FixtureSchema.parse({ id: "FX-a", titre: "A", table: "T-a", lignes: [{}, {}] }),
      ),
    ).toBe(2);
  });

  it.each([25, 50, 100])("pages of %i rows consistent with each other", (size) => {
    const f = fixture();
    const all = Array.from({ length: 1240 }, (_, i) => generateFixtureRow(f, i + 1));
    const pages = Math.ceil(1240 / size);
    const joined = Array.from({ length: pages }, (_, i) =>
      generateFixturePage(f, i + 1, size),
    ).flat();
    expect(joined).toEqual(all);
  });

  it("page 25 of 50: rows 1,201 to 1,240; beyond the end: empty", () => {
    const f = fixture();
    const page = generateFixturePage(f, 25, 50);
    expect(page).toHaveLength(40);
    expect(page[0]?.id).toBe("RDV-1201");
    expect(page.at(-1)?.id).toBe("RDV-1240");
    expect(generateFixturePage(f, 26, 50)).toEqual([]);
  });
});
