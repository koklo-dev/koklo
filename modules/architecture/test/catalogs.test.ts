import { readFileSync } from "node:fs";
import type { DeliverableSectionView } from "@koklo/shell";
import { describe, expect, it } from "vitest";
import { architecture } from "../koklo.module.ts";
import { architectureView } from "../src/ui/app/view.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

/** Every message key the manifest and the window's view name. */
function shownKeys(): string[] {
  const apps = architecture.apps.flatMap((app) => [
    app.title,
    ...(app.subtitle ? [app.subtitle] : []),
    ...(app.clientGroup ? [app.clientGroup.label] : []),
  ]);
  const view = [
    architectureView.title,
    ...Object.values(architectureView.propose),
    architectureView.client.title,
    architectureView.client.group,
    ...(architectureView.sections as readonly DeliverableSectionView[]).flatMap((section) => [
      section.title,
      ...[section.lead, section.tableTitle, section.create].filter(
        (key): key is string => key !== undefined,
      ),
      ...(section.columns ?? []).map((column) => column.label),
    ]),
  ];
  return [...apps, ...view];
}

describe("architecture catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^architecture\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for every key the app shows", () => {
    const fr = catalog("fr");
    expect(shownKeys().filter((key) => !(key in fr))).toEqual([]);
    expect(fr["architecture.app.subtitle"]).toBe("Comment le site est découpé");
    expect(fr["architecture.section.schema"]).toBe("Schéma");
  });
});
