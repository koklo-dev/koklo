import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { team } from "../koklo.module.ts";
import { CAPABILITY_IDS, ROLE_IDS } from "../src/domain/team.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

/** Every message key the manifest gives the desktop: window title, subtitle, sidebar. */
function manifestKeys(): string[] {
  return team.apps.flatMap((app) => [
    app.title,
    ...(app.subtitle ? [app.subtitle] : []),
    ...app.sidebar.map((item) => item.label),
  ]);
}

describe("team catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^team\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for every key the manifest shows on the desktop", () => {
    const fr = catalog("fr");
    expect(manifestKeys().filter((key) => !(key in fr))).toEqual([]);
  });

  it("names every role and every capability the platform can give", () => {
    const fr = catalog("fr");
    const missing = [
      ...ROLE_IDS.map((id) => `team.role.${id}`),
      ...CAPABILITY_IDS.map((id) => `team.capability.${id}`),
    ].filter((key) => !(key in fr));
    expect(missing).toEqual([]);
  });
});
