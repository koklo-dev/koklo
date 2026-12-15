import { describe, expect, it, vi } from "vitest";
import { parseCatalog } from "../src/index.ts";
import { catalogJson } from "./helpers.ts";

type Rules = Record<string, unknown>[];

describe("parseCatalog: edge cases (Green)", () => {
  it("non-object root: invalid-shape without path", () => {
    const result = parseCatalog("[]");
    expect(result).toMatchObject({ ok: false, error: { code: "catalog.invalid-shape" } });
  });
  it("non-object rule: invalid-shape", () => {
    const json = catalogJson((c) => {
      (c.rules as unknown[])[1] = 42;
    });
    expect(parseCatalog(json)).toMatchObject({
      ok: false,
      error: { code: "catalog.invalid-shape" },
    });
  });
  it("non-object enforcement: invalid-shape", () => {
    const json = catalogJson((c) => {
      (c.rules as Rules)[1] = { ...(c.rules as Rules)[1], enforcement: "gate" };
    });
    expect(parseCatalog(json)).toMatchObject({
      ok: false,
      error: { code: "catalog.invalid-shape" },
    });
  });
  it("protected_rule_ids absent and protected rule: protected-mismatch", () => {
    const json = catalogJson((c) => {
      delete (c as Record<string, unknown>).protected_rule_ids;
    });
    expect(parseCatalog(json)).toMatchObject({
      ok: false,
      error: { code: "catalog.protected-mismatch", path: "rules.0.protected" },
    });
  });
  it("rule listed but not protected: protected-mismatch", () => {
    const json = catalogJson((c) => {
      c.protected_rule_ids = ["global.secrets", "node.esm"];
    });
    expect(parseCatalog(json)).toMatchObject({
      ok: false,
      error: { code: "catalog.protected-mismatch", path: "rules.1.protected" },
    });
  });
  it("advisory protected rule: invalid-shape on severity", () => {
    const json = catalogJson((c) => {
      (c.rules as Rules)[0] = { ...(c.rules as Rules)[0], severity: "advisory" };
    });
    expect(parseCatalog(json)).toMatchObject({
      ok: false,
      error: { code: "catalog.invalid-shape", path: "rules.0.severity" },
    });
  });
});

describe("loadBuiltInCatalog: invalid embedded catalog", () => {
  it("throws an explicit error", async () => {
    vi.resetModules();
    vi.doMock("../src/catalog.json", () => ({ default: { schema_version: 2 } }));
    const { loadBuiltInCatalog } = await import("../src/builtin-catalog.ts");
    expect(() => loadBuiltInCatalog()).toThrow(/catalog\.unknown-version/);
    vi.doUnmock("../src/catalog.json");
  });
});
