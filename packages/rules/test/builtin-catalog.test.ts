import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadBuiltInCatalog, parseCatalog } from "../src/index.ts";

const root = resolve(import.meta.dirname, "..");

/** D4 (decided in batch A): `tsc` 7 accepts `import x from "./catalog.json" with { type: "json" }`
 *  with rootDir=src and copies the JSON into dist: the catalog is src/catalog.json. */
describe("catalog shipped with the package (D4)", () => {
  it("src/catalog.json exists and is a valid catalog", () => {
    const file = resolve(root, "src/catalog.json");
    expect(existsSync(file)).toBe(true);
    expect(parseCatalog(readFileSync(file, "utf8")).ok).toBe(true);
  });
  it("loadBuiltInCatalog returns the parsed catalog of src/catalog.json", () => {
    const expected = parseCatalog(readFileSync(resolve(root, "src/catalog.json"), "utf8"));
    expect(expected.ok).toBe(true);
    if (expected.ok) expect(loadBuiltInCatalog()).toEqual(expected.value);
  });
  it("in batch A it takes the 34 rules of the Shipyard catalog", () => {
    const c = loadBuiltInCatalog();
    expect(c.rules.length).toBeGreaterThanOrEqual(34);
    expect(c.protectedRuleIds).toHaveLength(4);
  });
  it("returns an identical result on each call", () => {
    expect(loadBuiltInCatalog()).toEqual(loadBuiltInCatalog());
  });
  it("the source module imports the JSON with the type attribute", () => {
    const src = readFileSync(resolve(root, "src/builtin-catalog.ts"), "utf8");
    expect(src).toMatch(/from\s+"\.\/catalog\.json"\s+with\s*\{\s*type:\s*"json"\s*\}/);
  });
});
