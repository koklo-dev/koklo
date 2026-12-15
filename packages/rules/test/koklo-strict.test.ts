import { describe, expect, it } from "vitest";
import {
  KOKLO_STRICT_PROFILE_ID,
  kokloStrictProfile,
  PROFILE_KINDS,
  ruleSchema,
} from "../src/index.ts";
import { LOCKED_STRICT_IDS, STRICT_IDS, strictSnapshot } from "./koklo-strict-fixtures.ts";

const byId = (id: string) => kokloStrictProfile.rules.find((r) => r.id === id);

describe("kokloStrictProfile: exact list and frozen snapshot (vision §17.1 to 17.3)", () => {
  it("identifier and profile of kind `standard` (D2)", () => {
    expect(KOKLO_STRICT_PROFILE_ID).toBe("koklo-strict");
    expect(kokloStrictProfile.id).toBe("koklo-strict");
    expect(kokloStrictProfile.profile.kind).toBe("standard");
    expect(PROFILE_KINDS).toContain("standard");
    expect(kokloStrictProfile.profile.description.length).toBeGreaterThan(0);
  });

  it("exact list of ids, sorted, all prefixed `strict.`", () => {
    expect(kokloStrictProfile.rules.map((r) => r.id)).toEqual(STRICT_IDS);
    expect(STRICT_IDS).toHaveLength(17);
    expect(STRICT_IDS).toEqual([...STRICT_IDS].sort());
    expect(new Set(STRICT_IDS).size).toBe(STRICT_IDS.length);
    for (const id of STRICT_IDS) expect(id).toMatch(/^strict\.[a-z0-9-]+$/);
  });

  it("snapshot: id, severity, lock, agents and enforcement of each rule", () => {
    const actual = kokloStrictProfile.rules.map((r) => ({
      id: r.id,
      severity: r.severity,
      protected: r.protected,
      agents: r.agents,
      enforcement: r.enforcement,
    }));
    expect(actual).toEqual(strictSnapshot);
  });

  it.each(strictSnapshot.map((s) => [s.id, s] as const))("%s: complete and valid rule", (id) => {
    const rule = byId(id);
    expect(rule, `${id} absente`).toBeDefined();
    expect(ruleSchema.safeParse(rule).success).toBe(true);
    expect(rule?.profiles).toEqual(["koklo-strict"]);
    expect(rule?.title.length).toBeGreaterThan(0);
    expect(rule?.description.length).toBeGreaterThan(0);
    expect(rule?.agents).toEqual(expect.arrayContaining(["developer", "qa-reviewer", "tech-lead"]));
  });

  it("a protected rule is blocking; blocking `strict.*` rules are the majority", () => {
    for (const rule of kokloStrictProfile.rules.filter((r) => r.protected)) {
      expect(rule.severity).toBe("blocking");
    }
    expect(kokloStrictProfile.rules.filter((r) => r.severity === "blocking").length).toBe(16);
  });

  it("the profile's locks (D3): exactly the 8 protected rules", () => {
    expect(kokloStrictProfile.lockedRuleIds).toEqual(LOCKED_STRICT_IDS);
    expect(kokloStrictProfile.rules.filter((r) => r.protected).map((r) => r.id)).toEqual(
      LOCKED_STRICT_IDS,
    );
  });

  it("the profile can be serialized to JSON without loss", () => {
    expect(JSON.parse(JSON.stringify(kokloStrictProfile))).toEqual(kokloStrictProfile);
  });
});

describe("numeric limits §17.2: typed enforcement.params", () => {
  const limit = (id: string) => {
    const enforcement = byId(id)?.enforcement;
    return enforcement?.params?.max;
  };
  it.each([
    ["strict.fn-lines", 50],
    ["strict.cognitive-complexity", 15],
    ["strict.file-size-source", 300],
    ["strict.file-size-test", 500],
    ["strict.max-params", 4],
  ])("%s: max = %d (number, not text)", (id, max) => {
    expect(limit(id)).toBe(max);
    expect(typeof limit(id)).toBe("number");
  });

  it("the Biome gates name their Biome rule as a parameter", () => {
    expect(byId("strict.fn-lines")?.enforcement).toMatchObject({
      kind: "gate",
      adapter: "biome",
      params: { rule: "complexity/noExcessiveLinesPerFunction" },
    });
    expect(byId("strict.cognitive-complexity")?.enforcement).toMatchObject({
      kind: "gate",
      adapter: "biome",
      params: { rule: "complexity/noExcessiveCognitiveComplexity" },
    });
    expect(byId("strict.no-explicit-any")?.enforcement).toMatchObject({
      kind: "gate",
      adapter: "biome",
      params: { rule: "suspicious/noExplicitAny", level: "error" },
    });
  });

  it("file sizes go through the check-size adapter; max-params is an instruction", () => {
    expect(byId("strict.file-size-source")?.enforcement).toMatchObject({
      kind: "gate",
      adapter: "check-size",
      params: { scope: "source" },
    });
    expect(byId("strict.file-size-test")?.enforcement).toMatchObject({
      adapter: "check-size",
      params: { scope: "test" },
    });
    expect(byId("strict.max-params")?.enforcement.kind).toBe("instruction");
  });

  it("domain-purity and conventional-commits are gates without a numeric limit", () => {
    expect(byId("strict.domain-purity")?.enforcement).toEqual({
      kind: "gate",
      adapter: "turbo-boundaries",
    });
    expect(byId("strict.conventional-commits")?.enforcement).toEqual({
      kind: "gate",
      adapter: "commitlint",
    });
  });

  it("all params are scalars (number, text, boolean)", () => {
    for (const rule of kokloStrictProfile.rules) {
      for (const value of Object.values(rule.enforcement.params ?? {})) {
        expect(["number", "string", "boolean"]).toContain(typeof value);
      }
    }
  });
});
