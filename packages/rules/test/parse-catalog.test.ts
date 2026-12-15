import { describe, expect, it } from "vitest";
import { CATALOG_ERROR_CODES, MAX_CATALOG_BYTES, parseCatalog } from "../src/index.ts";
import { catalogJson, INVALID_FIXTURES } from "./helpers.ts";

describe("parseCatalog : fixture valide minimale", () => {
  it("returns ok with the typed catalog in camelCase", () => {
    const result = parseCatalog(catalogJson());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.schemaVersion).toBe(1);
    expect(result.value.rules).toHaveLength(3);
    expect(result.value.rules[0]?.enforcement).toEqual({ kind: "gate", adapter: "secret-scan" });
  });
  it("never throws: every input gives a Result", () => {
    for (const input of ["", "null", "42", '"x"', "{}", "[]"]) {
      expect(() => parseCatalog(input)).not.toThrow();
      expect(parseCatalog(input).ok).toBe(false);
    }
  });
  it("is deterministic and has no side effect on the input", () => {
    const json = catalogJson();
    expect(parseCatalog(json)).toEqual(parseCatalog(json));
  });
});

describe("parseCatalog: one invalid fixture per error code", () => {
  it.each(INVALID_FIXTURES)("$code : $name", ({ code, json, path }) => {
    const result = parseCatalog(json());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe(code);
    expect(result.error.message.length).toBeGreaterThan(0);
    if (path !== undefined) expect(result.error.path).toBe(path);
  });

  it("covers all codes except catalog.too-large (dedicated test)", () => {
    const covered = new Set(INVALID_FIXTURES.map((f) => f.code));
    const missing = CATALOG_ERROR_CODES.filter((c) => c !== "catalog.too-large" && !covered.has(c));
    expect(missing).toEqual([]);
  });
});

describe("parseCatalog: file too large", () => {
  it("sets the limit at 1 MiB", () => {
    expect(MAX_CATALOG_BYTES).toBe(1_048_576);
  });
  it("rejects before any parsing a document of more than MAX_CATALOG_BYTES bytes", () => {
    const result = parseCatalog(" ".repeat(MAX_CATALOG_BYTES + 1));
    expect(result).toMatchObject({ ok: false, error: { code: "catalog.too-large" } });
  });
  it("counts UTF-8 bytes, not characters", () => {
    const big = `"${"é".repeat(MAX_CATALOG_BYTES / 2)}"`;
    expect(parseCatalog(big)).toMatchObject({ ok: false, error: { code: "catalog.too-large" } });
  });
  it("accepts a document of exactly MAX_CATALOG_BYTES bytes (another error code)", () => {
    const json = ` ${" ".repeat(MAX_CATALOG_BYTES - 3)}{}`;
    expect(Buffer.byteLength(json)).toBe(MAX_CATALOG_BYTES);
    const result = parseCatalog(json);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).not.toBe("catalog.too-large");
  });
});
