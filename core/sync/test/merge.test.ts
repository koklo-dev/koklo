import { describe, expect, it } from "vitest";
import { merge3 } from "../src/merge.ts";

describe("merge3", () => {
  const base = { titre: "A", priorite: "must", description: "x" };
  it("takes the side that changed", () => {
    expect(merge3(base, { ...base, titre: "B" }, base)).toEqual({
      ok: true,
      data: { ...base, titre: "B" },
    });
    expect(merge3(base, base, { ...base, titre: "C" })).toEqual({
      ok: true,
      data: { ...base, titre: "C" },
    });
  });
  it("merges two different fields", () => {
    const merged = merge3(base, { ...base, titre: "B" }, { ...base, priorite: "could" });
    expect(merged).toEqual({ ok: true, data: { ...base, titre: "B", priorite: "could" } });
  });
  it("reports a conflict on the same field", () => {
    expect(merge3(base, { ...base, titre: "B" }, { ...base, titre: "C" })).toEqual({
      ok: false,
      fields: ["titre"],
    });
  });
  it("same value on both sides: no conflict", () => {
    expect(merge3(base, { ...base, titre: "B" }, { ...base, titre: "B" }).ok).toBe(true);
  });
  it("deletion against change: global conflict", () => {
    expect(merge3(base, null, { ...base, titre: "C" })).toEqual({ ok: false, fields: ["*"] });
  });
  it("the order of keys does not matter", () => {
    expect(merge3(base, { description: "x", priorite: "must", titre: "A" }, base)).toEqual({
      ok: true,
      data: base,
    });
  });
});
