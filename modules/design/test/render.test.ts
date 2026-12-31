import { hasWebFont, WEB_FONT_NAMES } from "@koklo/ui";
import { describe, expect, it } from "vitest";
import { finCharteSystem } from "../src/demo/fin-design.ts";
import { FREE_FONTS } from "../src/domain/fonts.ts";
import {
  colorsOf,
  contrastOf,
  galleryRows,
  genericOf,
  kindOf,
  luminanceOf,
  mix,
  paletteOf,
  pressed,
  sizeOf,
  textOn,
} from "../src/ui/render/tokens.ts";

const SYSTEM = finCharteSystem("marie", "lea", "awa");

describe("the design system's tokens as the renderer reads them (KO-704)", () => {
  it("computes luminance, contrast and mixes as WCAG does", () => {
    expect(luminanceOf("#FFFFFF")).toBeCloseTo(1);
    expect(luminanceOf("#000000")).toBe(0);
    expect(contrastOf("#000000", "#FFFFFF")).toBeCloseTo(21);
    expect(contrastOf("#FBF6F1", "#4A2545")).toBeGreaterThan(11);
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    expect(pressed("#FFFFFF")).toBe("#EBEBEB");
    // Anything that is not `#rrggbb` reads as black.
    expect(luminanceOf("prune")).toBe(0);
  });

  it("takes the page, the ink and a readable muted ink from the system's own colours", () => {
    const palette = paletteOf(SYSTEM);
    expect(palette).toMatchObject({ page: "#FBF6F1", ink: "#1D1B1F", action: "#4A2545" });
    expect(contrastOf(palette.muted, palette.page)).toBeGreaterThanOrEqual(4.6);
    expect(palette.muted).not.toBe(palette.ink);
    expect(textOn("#4A2545", palette)).toBe("#FBF6F1");
    expect(textOn("#F3D9D6", palette)).toBe("#1D1B1F");
    expect(paletteOf({ colors: [] })).toMatchObject({ page: "#FFFFFF", ink: "#000000" });
  });

  it("gives each component the darkest of its colours, the lightest other one, and what reads on it", () => {
    const by = (name: string) =>
      SYSTEM.components.find((item) => item.name === name) ?? { tokens: [] };
    expect(colorsOf(by("Bouton principal"), SYSTEM)).toEqual({
      strong: "#4A2545",
      soft: mix("#4A2545", "#FBF6F1", 0.82),
      onStrong: "#FBF6F1",
    });
    expect(colorsOf(by("Puce de jour"), SYSTEM)).toMatchObject({
      strong: "#4A2545",
      soft: "#F3D9D6",
    });
    expect(colorsOf(by("Champ de saisie"), SYSTEM).strong).toBe("#1D1B1F");
    // A component naming no colour of the system takes its action colour.
    expect(colorsOf({ tokens: ["Fraunces", "Bleu"] }, SYSTEM).strong).toBe("#4A2545");
  });

  it("tells what each component is drawn as, from its name or its role, in French or English", () => {
    const kinds = SYSTEM.components.map((component) => kindOf(component));
    expect(kinds).toEqual([
      "primary",
      "secondary",
      "field",
      "checkbox",
      "day",
      "hour",
      "steps",
      "card",
    ]);
    expect(kindOf({ name: "Time slot", role: "" })).toBe("hour");
    expect(kindOf({ name: "Main button", role: "" })).toBe("primary");
    expect(kindOf({ name: "Sélecteur", role: "Choisir un créneau" })).toBe("hour");
    expect(kindOf({ name: "Avatar", role: "La photo de l’employée" })).toBe("other");
    // "bonjour" is not a day: whole words only, accents included.
    expect(kindOf({ name: "Bandeau bonjour", role: "" })).toBe("other");
  });

  it("puts the buttons side by side, then one row per component, in the board's order", () => {
    const rows = galleryRows(SYSTEM.components).map((row) =>
      row.map((item) => item.component.name),
    );
    expect(rows).toEqual([
      ["Bouton principal", "Bouton secondaire"],
      ["Bouton d’heure"],
      ["Puce de jour"],
      ["Champ de saisie"],
      ["Case à cocher"],
      ["Barre d’étapes"],
      ["Carte de prestation"],
    ]);
  });

  it("draws a typeface at its size on a support, and in the generic family of its fallback", () => {
    expect(sizeOf(SYSTEM.typography.titles)).toBe(28);
    expect(sizeOf(SYSTEM.typography.titles, "phone")).toBe(23);
    expect(sizeOf({ sizes: { phone: 14 } }, "tablet")).toBe(14);
    expect(sizeOf({ sizes: {} })).toBe(16);
    expect(genericOf("Georgia")).toBe("serif");
    expect(genericOf("system-ui")).toBe("sans-serif");
    expect(genericOf("Open Sans")).toBe("sans-serif");
  });

  it("serves every free font Koklo may propose from the app itself, and only those", () => {
    expect(FREE_FONTS.filter((font) => !hasWebFont(font.name))).toEqual([]);
    expect(WEB_FONT_NAMES).toHaveLength(FREE_FONTS.length);
  });
});
