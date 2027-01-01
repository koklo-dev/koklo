import { readFileSync } from "node:fs";
import type { DeliverableSectionView } from "@koklo/shell";
import { describe, expect, it } from "vitest";
import { DATA_CARDINALITIES, DATA_FIELD_TYPES, data } from "../koklo.module.ts";
import { dataView } from "../src/ui/app/view.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

/** Every message key the manifest, the engine's definition and the window's view name. */
function shownKeys(): string[] {
  const apps = data.apps.flatMap((app) => [app.title, ...(app.subtitle ? [app.subtitle] : [])]);
  const view = [
    dataView.title,
    ...(dataView.sections as readonly DeliverableSectionView[]).flatMap((section) => [
      section.title,
      ...[section.lead, section.tableTitle, section.create].filter(
        (key): key is string => key !== undefined,
      ),
      ...(section.columns ?? []).flatMap((column) => [
        column.label,
        ...(column.count === undefined ? [] : [column.count]),
      ]),
    ]),
  ];
  const types = DATA_FIELD_TYPES.map((type) => `data.type.${type}`);
  return [...apps, ...view, ...types];
}

describe("data catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^data\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for every key the app shows, each type and each cardinality", () => {
    const fr = catalog("fr");
    expect(shownKeys().filter((key) => !(key in fr))).toEqual([]);
    expect(Object.keys(fr).filter((key) => key.startsWith("data.cardinality."))).toHaveLength(
      DATA_CARDINALITIES.length,
    );
  });
});
