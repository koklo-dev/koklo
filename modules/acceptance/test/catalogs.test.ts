import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { acceptance } from "../koklo.module.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

describe("acceptance catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^acceptance\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for every key the manifest shows", () => {
    const fr = catalog("fr");
    const keys = acceptance.apps.flatMap((app) => [
      app.title,
      ...(app.subtitle ? [app.subtitle] : []),
    ]);
    expect(keys.filter((key) => !(key in fr))).toEqual([]);
  });
});
