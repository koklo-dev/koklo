import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tickets } from "../koklo.module.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

describe("tickets catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^tickets\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for the manifest's keys", () => {
    const fr = catalog("fr");
    const keys = tickets.apps.flatMap((app) => [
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

  it("uses boards FinTickets and FinTicketsDecoupage's texts in French (KO-901)", () => {
    const fr = catalog("fr");
    expect(fr["tickets.app.title"]).toBe("Tickets");
    expect(fr["tickets.app.subtitle"]).toBe("Les tickets de la version");
    expect(fr["tickets.sidebar.breakdown"]).toBe("Découpage proposé");
    expect(fr["tickets.sidebar.sprintCount"]).toBe("{done} sur {total}");
    expect(fr["tickets.sidebar.team"]).toBe("Équipe");
    expect(fr["tickets.trail.breakdown"]).toBe("Découpage de v{version}");
    expect(fr["tickets.sprints.title"]).toBe("Tickets de v{version}");
    expect(fr["tickets.breakdown.title"]).toBe("Découper v{version} en tickets");
    expect(fr["tickets.noVersion.title"]).toBe("Aucune version signée pour l’instant.");
    expect(fr["tickets.noVersion.open"]).toBe("Ouvrir Versions");
  });
});
