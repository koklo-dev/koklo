import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as rules from "../src/index.ts";

const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");

describe("public API of batch C", () => {
  it("exports profile, locking, Biome drift and evidence", () => {
    for (const name of [
      "kokloStrictProfile",
      "KOKLO_STRICT_PROFILE_ID",
      "withKokloStrict",
      "checkBiomeLimits",
      "validateEvidence",
      "VERDICTS",
      "VERDICT_REASONS",
      "EVIDENCE_ERROR_CODES",
    ]) {
      expect(rules, name).toHaveProperty(name);
    }
  });

  it("one source file per main export, in kebab-case", () => {
    for (const file of [
      "koklo-strict.ts",
      "with-koklo-strict.ts",
      "biome-drift.ts",
      "validate-evidence.ts",
      "evidence-types.ts",
    ]) {
      expect(existsSync(resolve(root, "src", file)), file).toBe(true);
    }
  });

  it("the batch C files stay pure (no fs, clock or side effect)", () => {
    for (const file of [
      "koklo-strict.ts",
      "with-koklo-strict.ts",
      "biome-drift.ts",
      "validate-evidence.ts",
    ]) {
      const text = read(`src/${file}`);
      expect(text, file).not.toMatch(/node:|from\s+"fs"|readFileSync|process\.|Date\.now|new Date/);
    }
  });

  it("no added dependency: zod only", () => {
    expect(Object.keys(JSON.parse(read("package.json")).dependencies)).toEqual(["zod"]);
  });
});

describe("batch C README", () => {
  const readme = read("README.md");
  it.each([
    "kokloStrictProfile",
    "withKokloStrict",
    "validateEvidence",
    "checkBiomeLimits",
    "UNVERIFIED",
    "koklo-strict",
    "standard",
  ])("documents %s", (term) => {
    expect(readme).toContain(term);
  });
  it("states that activation is explicit and that the D3 locks exist", () => {
    expect(readme).toMatch(/never inferred/);
    expect(readme).toMatch(/strict\.domain-purity/);
    expect(readme).toMatch(/strict\.conventional-commits/);
  });
});
