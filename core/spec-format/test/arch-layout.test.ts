import { describe, expect, it } from "vitest";
import {
  ARCH_LAYOUT_PATH,
  EmitArchLayoutError,
  emitArchLayoutYaml,
  kindOf,
  LAYOUT_COORD_MAX,
  LAYOUT_MAX_ENTRIES,
  parseArchLayout,
} from "../src/index.ts";

/** TK-112 batch A (B542): `architecture/_layout.yaml`, positions of the diagram's components and actors. */
describe("architecture/_layout.yaml", () => {
  it("path; same caps as data/_layout.yaml", () => {
    expect(ARCH_LAYOUT_PATH).toBe("architecture/_layout.yaml");
    expect(LAYOUT_MAX_ENTRIES).toBe(500);
    expect(LAYOUT_COORD_MAX).toBe(20000);
  });

  it("is not a model entity: kindOf ignores it", () => {
    expect(kindOf(ARCH_LAYOUT_PATH)).toBeUndefined();
  });

  it("emits a YAML sorted by identifier (components C-, actors RL-)", () => {
    const text = emitArchLayoutYaml({
      "RL-client": { x: 0, y: 8 },
      "C-api": { x: 300, y: 40 },
    });
    expect(text).toBe(
      "positions:\n  C-api:\n    x: 300\n    y: 40\n  RL-client:\n    x: 0\n    y: 8\n",
    );
    expect(emitArchLayoutYaml({ "C-api": { x: 300, y: 40 }, "RL-client": { x: 0, y: 8 } })).toBe(
      text,
    );
  });

  it("reads back what it emitted; no position: valid file", () => {
    const positions = { "C-a": { x: 1, y: 2 }, "RL-b": { x: 20000, y: 0 } };
    expect(parseArchLayout(emitArchLayoutYaml(positions))).toEqual({ ok: true, positions });
    expect(parseArchLayout(emitArchLayoutYaml({}))).toEqual({ ok: true, positions: {} });
  });

  it.each([
    ["x négatif", { "C-a": { x: -1, y: 0 } }],
    ["y au-delà de 20000", { "C-a": { x: 0, y: 20001 } }],
    ["coordonnée décimale", { "C-a": { x: 0.5, y: 0 } }],
    ["identifiant de table", { "T-a": { x: 0, y: 0 } }],
    ["identifiant mal formé", { api: { x: 0, y: 0 } }],
    ["clé en trop", { "C-a": { x: 0, y: 0, z: 1 } }],
  ])("refuses on emission: %s", (_label, positions) => {
    expect(() => emitArchLayoutYaml(positions as never)).toThrow(EmitArchLayoutError);
  });

  it("refuses 501 entries, accepts 500", () => {
    const many = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, i) => [`C-c${i}`, { x: i, y: i }]));
    expect(() => emitArchLayoutYaml(many(501))).toThrow(EmitArchLayoutError);
    expect(emitArchLayoutYaml(many(500))).toContain("C-c499");
  });

  it("parseArchLayout: invalid or off-schema YAML: refused, without an exception", () => {
    expect(parseArchLayout("positions: [").ok).toBe(false);
    expect(parseArchLayout("positions:\n  C-a:\n    x: -3\n    y: 0\n").ok).toBe(false);
    expect(parseArchLayout("autre: 1\n").ok).toBe(false);
    expect(parseArchLayout("").ok).toBe(false);
  });
});
