import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mockups } from "../koklo.module.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

describe("mockups catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^mockups\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for the manifest's keys", () => {
    const fr = catalog("fr");
    const keys = mockups.apps.flatMap((app) => [
      app.title,
      ...("subtitle" in app && app.subtitle ? [app.subtitle] : []),
    ]);
    expect(keys.filter((key) => !(key in fr))).toEqual([]);
  });

  it("keeps the same placeholders in both languages", () => {
    const fr = catalog("fr");
    const en = catalog("en");
    const names = (text: string) =>
      [...text.matchAll(/\{(\w+)(?=[,}])/g)].map((match) => match[1]).sort();
    for (const key of Object.keys(fr)) {
      expect([key, names(en[key] ?? "")]).toEqual([key, names(fr[key] ?? "")]);
    }
  });

  it("uses board FinMaquettesADessiner's texts in French (KO-801)", () => {
    const fr = catalog("fr");
    expect(fr["mockups.app.title"]).toBe("Maquettes");
    expect(fr["mockups.app.subtitle"]).toBe("Écran par écran");
    expect(fr["mockups.canvas.notDrawn"]).toBe("Pas encore dessiné");
    expect(fr["mockups.canvas.notDrawnHint"]).toBe("Lancez un agent local, ou demandez à Koklo.");
    expect(fr["mockups.noList.title"]).toBe("La liste des écrans n’est pas encore validée.");
    expect(fr["mockups.noList.open"]).toBe("Ouvrir le Design");
    expect(
      ["toDraw", "drawing", "toReview", "withClient", "validated"].map(
        (state) => fr[`mockups.state.${state}`],
      ),
    ).toEqual(["à dessiner", "en cours", "à relire", "chez {client}", "validé"]);
    expect(
      ["toDraw", "drawing", "toReview", "withClient", "validated"].map(
        (state) => fr[`mockups.chip.${state}`],
      ),
    ).toEqual(["À dessiner", "L’agent dessine", "À relire", "Chez {client}", "Validé"]);
    expect([
      fr["mockups.tab.agent"],
      fr["mockups.tab.retouch"],
      fr["mockups.tab.comments"],
    ]).toEqual(["Agent", "Retouche", "Avis"]);
  });
});
