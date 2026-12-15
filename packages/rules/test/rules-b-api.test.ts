import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import * as rules from "../src/index.ts";
import { layer, override, resolveOk } from "./compose-fixtures.ts";

describe("public API of batch B", () => {
  it("exports the entry points", () => {
    for (const name of [
      "resolveEffectiveRules",
      "renderExplanation",
      "parseLayer",
      "parseWaivers",
      "isWeaker",
      "matchesPath",
      "matchesAny",
      "isValidPattern",
      "normalizePath",
      "LEVELS",
      "CONFLICT_REASONS",
      "RULES_ERROR_CODES",
    ]) {
      expect(rules, name).toHaveProperty(name);
    }
  });
  it("frozen levels and codes", () => {
    expect(rules.LEVELS).toEqual(["catalog", "organization", "group", "project"]);
    expect(rules.CONFLICT_REASONS).toEqual([
      "locked",
      "unknown-rule",
      "unknown-profile",
      "expired",
    ]);
    expect(rules.RULES_ERROR_CODES).toHaveLength(11);
  });
});

describe("no clock: `now` is a parameter", () => {
  const layers = [
    layer("project", {
      override: [override("node.esm", { disabled: true, expires: "2026-12-01" })],
    }),
  ];
  it("the result does not depend on the system time", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2000-01-01T00:00:00Z"));
      const a = resolveOk({ layers });
      vi.setSystemTime(new Date("2099-01-01T00:00:00Z"));
      expect(resolveOk({ layers })).toEqual(a);
    } finally {
      vi.useRealTimers();
    }
  });
  it("only `now` decides expiry", () => {
    expect(resolveOk({ layers, now: "2026-12-01" }).disabled).toHaveLength(1);
    expect(resolveOk({ layers, now: "2026-12-02" }).conflicts).toMatchObject([
      { reason: "expired" },
    ]);
  });
  it("the batch B sources use no clock (on top of the global purity check)", () => {
    const srcDir = resolve(import.meta.dirname, "../src");
    for (const f of readdirSync(srcDir).filter((x) => x.endsWith(".ts"))) {
      expect(readFileSync(resolve(srcDir, f), "utf8"), f).not.toMatch(/new Date|Date\.now|Intl\./);
    }
  });
});
