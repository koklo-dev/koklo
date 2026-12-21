import { readFileSync } from "node:fs";
import type { ClientAppDefinition } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { idea } from "../koklo.module.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

/** Every message key the manifest gives the desktop: window title and sidebar, and the same for the client's shared view. */
function manifestKeys(): string[] {
  return idea.apps.flatMap((app) => {
    const view: ClientAppDefinition | undefined = app.client;
    return [
      app.title,
      ...app.sidebar.map((item) => item.label),
      ...(view
        ? [
            view.title,
            ...(view.subtitle ? [view.subtitle] : []),
            ...(view.waiting ? Object.values(view.waiting) : []),
            ...view.sidebar.flatMap((item) => [item.label, ...(item.group ? [item.group] : [])]),
          ]
        : []),
    ];
  });
}

describe("idea catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^idea\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for every key the manifest shows on the desktop", () => {
    const fr = catalog("fr");
    expect(manifestKeys().filter((key) => !(key in fr))).toEqual([]);
  });
});
