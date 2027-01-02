import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agents } from "../koklo.module.ts";
import { AGENT_RIGHTS, HUMAN_ONLY, ROLES } from "../src/domain/agents.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"));

describe("agents catalogs: parity between languages", () => {
  it("has the same keys in en.json as in fr.json, the reference", () => {
    expect(Object.keys(catalog("en")).sort()).toEqual(Object.keys(catalog("fr")).sort());
  });

  it("names every key module.area.meaning, after the module", () => {
    for (const key of Object.keys(catalog("fr"))) {
      expect(key).toMatch(/^agents\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/);
    }
  });

  it("has a text for every key the manifest shows, every right and every human-only gesture", () => {
    const fr = catalog("fr");
    const keys = [
      ...agents.apps.flatMap((app) => [app.title, ...(app.subtitle ? [app.subtitle] : [])]),
      ...AGENT_RIGHTS.map((right) => `agents.right.${right}`),
      ...HUMAN_ONLY.map((item) => `agents.humanOnly.${item}`),
      // The paused refusal the MCP door sends (KO-909), and the platform's refusals.
      "agents.error.paused",
      "agents.error.notYours",
      "agents.error.notFound",
    ];
    expect(keys.filter((key) => !(key in fr))).toEqual([]);
    for (const role of ROLES) expect(fr["agents.word.role"]).toContain(`${role} {`);
  });
});
