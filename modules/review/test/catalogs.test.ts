import { readFileSync } from "node:fs";
import { REVIEWABLE_DELIVERABLES } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { review } from "../koklo.module.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

describe("review catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^review\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for every key the manifest shows, and every deliverable's name", () => {
    const fr = catalog("fr");
    const keys = [
      ...review.apps.flatMap((app) => [
        app.title,
        ...("subtitle" in app ? [app.subtitle] : []),
        ...app.sidebar.map((item) => item.label),
      ]),
      ...REVIEWABLE_DELIVERABLES.map((id) => `review.deliverable.${id}`),
    ];
    expect(keys.filter((key) => !(key in fr))).toEqual([]);
  });
});
