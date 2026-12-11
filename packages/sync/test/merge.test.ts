import { describe, expect, it } from "vitest";
import { merge3 } from "../src/merge.ts";

describe("merge3", () => {
  const base = { titre: "A", priorite: "must", description: "x" };
  it("prend le côté qui a changé", () => {
    expect(merge3(base, { ...base, titre: "B" }, base)).toEqual({
      ok: true,
      data: { ...base, titre: "B" },
    });
    expect(merge3(base, base, { ...base, titre: "C" })).toEqual({
      ok: true,
      data: { ...base, titre: "C" },
    });
  });
  it("fusionne deux champs différents", () => {
    const merged = merge3(base, { ...base, titre: "B" }, { ...base, priorite: "could" });
    expect(merged).toEqual({ ok: true, data: { ...base, titre: "B", priorite: "could" } });
  });
  it("signale un conflit sur le même champ", () => {
    expect(merge3(base, { ...base, titre: "B" }, { ...base, titre: "C" })).toEqual({
      ok: false,
      fields: ["titre"],
    });
  });
  it("même valeur des deux côtés : pas de conflit", () => {
    expect(merge3(base, { ...base, titre: "B" }, { ...base, titre: "B" }).ok).toBe(true);
  });
  it("suppression face à modification : conflit global", () => {
    expect(merge3(base, null, { ...base, titre: "C" })).toEqual({ ok: false, fields: ["*"] });
  });
  it("l'ordre des clés ne compte pas", () => {
    expect(merge3(base, { description: "x", priorite: "must", titre: "A" }, base)).toEqual({
      ok: true,
      data: base,
    });
  });
});
