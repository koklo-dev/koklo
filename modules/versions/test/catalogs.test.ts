import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { VERSION_STATES, VERSION_STEPS, versions } from "../koklo.module.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

describe("versions catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^versions\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$|^versions\.theClient$/);
    }
  });

  it("has a text for the manifest's keys, every step and every state", () => {
    const fr = catalog("fr");
    const camel = (id: string) =>
      id.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
    const keys = [
      ...versions.apps.flatMap((app) => [app.title, ...("subtitle" in app ? [app.subtitle] : [])]),
      ...VERSION_STEPS.map((id) => `versions.step.${id}`),
      ...VERSION_STATES.map((id) => `versions.state.${camel(id)}`),
    ];
    expect(keys.filter((key) => !(key in fr))).toEqual([]);
  });

  it("puts the client's note and the link in the e-mail, in both languages", () => {
    for (const locale of ["fr", "en"]) {
      const texts = catalog(locale);
      expect(texts["versions.mail.submittedBodyNote"]).toContain("{note}");
      expect(texts["versions.mail.submittedSubject"]).toContain("{version}");
    }
  });
});
