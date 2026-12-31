import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { design } from "../koklo.module.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

describe("design catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^design\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for the manifest's keys", () => {
    const fr = catalog("fr");
    const keys = design.apps.flatMap((app) => [
      app.title,
      ...("subtitle" in app && app.subtitle ? [app.subtitle] : []),
      ...(app.sidebar ?? []).map((entry) => entry.label),
    ]);
    expect(keys.filter((key) => !(key in fr))).toEqual([]);
  });

  it("keeps the same placeholders in both languages", () => {
    const fr = catalog("fr");
    const en = catalog("en");
    // A placeholder is `{name}` or `{name, plural, …}`; the words opening a plural's branch (`{de la …}`) are not one.
    const names = (text: string) =>
      [...text.matchAll(/\{(\w+)(?=[,}])/g)].map((match) => match[1]).sort();
    for (const key of Object.keys(fr)) {
      expect([key, names(en[key] ?? "")]).toEqual([key, names(fr[key] ?? "")]);
    }
  });

  it("uses the board's texts in French (FinDesign)", () => {
    const fr = catalog("fr");
    expect(fr["design.app.subtitle"]).toBe("Ce que verra la cliente");
    expect(fr["design.how.title"]).toBe("Comment se fait le Design");
    expect(fr["design.agent.title"]).toBe("Ce que l’agent de code reçoit pour chaque écran");
    expect(fr["design.empty.propose"]).toBe("Demander à Koklo de proposer");
  });

  it("uses board FinDesignFiche's texts in French (KO-709)", () => {
    const fr = catalog("fr");
    expect(fr["design.sheet.receives"]).toBe("Ce que l’agent de code reçoit");
    expect(fr["design.sheet.notDrawn"]).toBe("Pas encore dessiné");
    expect(fr["design.sheet.pullBy"]).toBe("ou par le serveur MCP, avec les droits de la personne");
    expect(fr["design.sheet.drift"]).toBe(
      "À la pull request, un écart de plus de {px} px avec cet écran bloque.",
    );
  });
});
