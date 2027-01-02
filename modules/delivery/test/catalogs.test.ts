import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { delivery } from "../koklo.module.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

/** Every message key the manifest gives the desktop: window title, sidebar, widget. */
function manifestKeys(): string[] {
  const apps = delivery.apps.flatMap((app) => [
    app.title,
    ...(app.subtitle ? [app.subtitle] : []),
    ...(app.client
      ? [app.client.title, ...(app.client.sidebar ?? []).map((item) => item.label)]
      : []),
  ]);
  const widgets = delivery.widgets.flatMap((widget) => [
    widget.title,
    widget.emptyState.message,
    widget.emptyState.action.label,
  ]);
  return [...apps, ...widgets];
}

describe("delivery catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^delivery\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for every key the manifest shows on the desktop", () => {
    const fr = catalog("fr");
    expect(manifestKeys().filter((key) => !(key in fr))).toEqual([]);
  });
});
