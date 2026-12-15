import { describe, expect, it } from "vitest";
import { resolveEffectiveRules } from "../src/index.ts";
import {
  FUTURE,
  input,
  layer,
  newRule,
  override,
  resolveOk,
  ruleIds,
  ruleOf,
  waiver,
} from "./compose-fixtures.ts";

describe("frozen output without aliasing (Green)", () => {
  it("the resolution is deeply frozen", () => {
    const r = resolveOk();
    expect(Object.isFrozen(r)).toBe(true);
    expect(Object.isFrozen(r.rules[0])).toBe(true);
    expect(Object.isFrozen(r.rules[0]?.enforcement)).toBe(true);
  });
  it("does not freeze the caller's objects", () => {
    const args = input();
    resolveEffectiveRules(args);
    expect(Object.isFrozen(args.catalog.rules[0])).toBe(false);
  });
});

describe("deactivations and waivers out of scope (Green)", () => {
  it("a deactivation targeting another role is not listed", () => {
    const layers = [layer("project", { override: [override("docs.only", { disabled: true })] })];
    expect(resolveOk({ layers }).disabled).toEqual([]);
    expect(resolveOk({ layers, role: "doc-writer" }).disabled).toHaveLength(1);
  });
  it("a deactivation keeps its expiry and the first one wins", () => {
    const layers = [
      layer("group", { override: [override("node.esm", { disabled: true, expires: FUTURE })] }),
      layer("project", { override: [override("node.esm", { disabled: true })] }),
    ];
    expect(resolveOk({ layers }).disabled).toMatchObject([{ level: "group", expires: FUTURE }]);
  });
  it("several waivers on the same rule are all recorded", () => {
    const layers = [
      layer("group", { waivers: [waiver("node.tests")] }),
      layer("project", { waivers: [waiver("node.tests", { file: "packages/**" })] }),
    ];
    const r = resolveOk({ layers });
    expect(r.waivers.map((w) => w.level)).toEqual(["group", "project"]);
    expect(ruleIds(r)).not.toContain("node.tests");
  });
});

describe("overrides without a real effect and additions (Green)", () => {
  it("an override that changes nothing adds no trace", () => {
    const layers = [
      layer("project", { override: [override("node.esm", { severity: "advisory" })] }),
    ];
    expect(ruleOf(resolveOk({ layers }), "node.esm")?.trace).toHaveLength(1);
  });
  it("an exclusion is accumulated without duplicates", () => {
    const layers = [
      layer("group", { override: [override("node.esm", { excludePaths: ["a/**"] })] }),
      layer("project", { override: [override("node.esm", { excludePaths: ["a/**", "b/**"] })] }),
    ];
    expect(ruleOf(resolveOk({ layers }), "node.esm")?.excludePaths).toEqual(["a/**", "b/**"]);
  });
  it("a rule can replace itself; the unknown target is a conflict", () => {
    const self = layer("project", { add: [newRule("node.esm", { replaces: "node.esm" })] });
    expect(ruleOf(resolveOk({ layers: [self] }), "node.esm")?.origin).toBe("project");
    const unknown = layer("project", { add: [newRule("x.y", { replaces: "nope.nothing" })] });
    expect(resolveOk({ layers: [unknown] }).conflicts).toMatchObject([
      { ruleId: "nope.nothing", attempted: "replace", reason: "unknown-rule" },
    ]);
  });
  it("a layer without an author records the addition and the lock without an author", () => {
    const anonymous = { level: "organization", add: [newRule("x.y")], lock: ["x.y"] } as never;
    const r = resolveOk({ layers: [anonymous] });
    expect(ruleOf(r, "x.y")?.trace).toEqual([
      { kind: "added", level: "organization" },
      { kind: "locked", level: "organization" },
    ]);
  });
  it("now as an invalid date-time is refused", () => {
    expect(resolveEffectiveRules(input({ now: "2026-11-01Tnoon" }))).toMatchObject({
      ok: false,
      error: { code: "resolve.invalid-now" },
    });
  });
});
