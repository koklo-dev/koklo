import { describe, expect, it } from "vitest";
import {
  EmitLayoutError,
  emitLayoutYaml,
  kindOf,
  LAYOUT_COORD_MAX,
  LAYOUT_MAX_ENTRIES,
  LAYOUT_PATH,
  parseLayout,
} from "../src/index.ts";

/** TK-108 batch B (B418): `data/_layout.yaml`, positions of the diagram's tables, sorted by identifier, integers. */
describe("data/_layout.yaml", () => {
  it("path and caps", () => {
    expect(LAYOUT_PATH).toBe("data/_layout.yaml");
    expect(LAYOUT_MAX_ENTRIES).toBe(500);
    expect(LAYOUT_COORD_MAX).toBe(20000);
  });

  it("is not a model entity: kindOf ignores it", () => {
    expect(kindOf(LAYOUT_PATH)).toBeUndefined();
  });

  it("emits a YAML sorted by identifier, whatever the input order", () => {
    const text = emitLayoutYaml({ "T-reservation": { x: 300, y: 40 }, "T-client": { x: 0, y: 8 } });
    expect(text).toBe(
      "positions:\n  T-client:\n    x: 0\n    y: 8\n  T-reservation:\n    x: 300\n    y: 40\n",
    );
    expect(emitLayoutYaml({ "T-client": { x: 0, y: 8 }, "T-reservation": { x: 300, y: 40 } })).toBe(
      text,
    );
  });

  it("reads back what it emitted; no position: valid file, empty list", () => {
    const positions = { "T-a": { x: 1, y: 2 }, "T-b": { x: 20000, y: 0 } };
    expect(parseLayout(emitLayoutYaml(positions))).toEqual({ ok: true, positions });
    expect(parseLayout(emitLayoutYaml({}))).toEqual({ ok: true, positions: {} });
  });

  it.each([
    ["x négatif", { "T-a": { x: -1, y: 0 } }],
    ["y au-delà de 20000", { "T-a": { x: 0, y: 20001 } }],
    ["coordonnée décimale", { "T-a": { x: 0.5, y: 0 } }],
    ["identifiant mal formé", { client: { x: 0, y: 0 } }],
    ["clé en trop", { "T-a": { x: 0, y: 0, z: 1 } }],
  ])("refuses on emission: %s", (_label, positions) => {
    expect(() => emitLayoutYaml(positions as never)).toThrow(EmitLayoutError);
  });

  it("refuses 501 entries, accepts 500", () => {
    const many = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, i) => [`T-t${i}`, { x: i, y: i }]));
    expect(() => emitLayoutYaml(many(501))).toThrow(EmitLayoutError);
    expect(emitLayoutYaml(many(500))).toContain("T-t499");
  });

  it("parseLayout: invalid or off-schema YAML: refused, without an exception", () => {
    expect(parseLayout("positions: [").ok).toBe(false);
    expect(parseLayout("positions:\n  T-a:\n    x: -3\n    y: 0\n").ok).toBe(false);
    expect(parseLayout("autre: 1\n").ok).toBe(false);
    expect(parseLayout("").ok).toBe(false);
  });
});
