import { describe, expect, it } from "vitest";
import { kindOf, parseZones, ZONE_ICON_DEFAULT, ZONES_PATH } from "../src/index.ts";

/** TK-110 batch A (B484): `data/_zones.yaml`, label and icon of the zones, read like `_layout.yaml`, never indexed. */
describe("data/_zones.yaml", () => {
  it("path and default icon", () => {
    expect(ZONES_PATH).toBe("data/_zones.yaml");
    expect(ZONE_ICON_DEFAULT).toBe("folder_open");
  });

  it("is not a model entity: kindOf ignores it", () => {
    expect(kindOf(ZONES_PATH)).toBeUndefined();
  });

  it("reads the zones back; missing icon: folder_open", () => {
    const parsed = parseZones(
      "zones:\n  - { nom: Clients, icone: group }\n  - { nom: Paiements }\n",
    );
    expect(parsed).toEqual({
      ok: true,
      zones: [
        { nom: "Clients", icone: "group" },
        { nom: "Paiements", icone: "folder_open" },
      ],
    });
  });

  it("tolerant: an unreadable entry is dropped, the others stay", () => {
    const parsed = parseZones(
      "zones:\n  - { nom: Clients }\n  - { icone: x }\n  - 3\n  - { nom: '' }\n",
    );
    expect(parsed).toEqual({ ok: true, zones: [{ nom: "Clients", icone: "folder_open" }] });
  });

  it("label capped at 80 characters: entry dropped beyond", () => {
    const parsed = parseZones(
      `zones:\n  - { nom: "${"a".repeat(81)}" }\n  - { nom: "${"b".repeat(80)}" }\n`,
    );
    expect(parsed.ok && parsed.zones.map((zone) => zone.nom.length)).toEqual([80]);
  });

  it("empty file or without a zones key: no zone; unreadable YAML: refused without an exception", () => {
    expect(parseZones("")).toEqual({ ok: true, zones: [] });
    expect(parseZones("autre: 1\n")).toEqual({ ok: true, zones: [] });
    expect(parseZones("zones: [").ok).toBe(false);
  });
});
