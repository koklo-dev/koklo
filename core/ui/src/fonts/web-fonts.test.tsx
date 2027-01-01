import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hasWebFont,
  loadWebFonts,
  useWebFonts,
  WEB_FONT_NAMES,
  webFontFaces,
  webFontStack,
  webFontsNamedIn,
} from "./web-fonts.ts";

afterEach(() => {
  Reflect.deleteProperty(document, "fonts");
  vi.restoreAllMocks();
});

/** A `document.fonts` that says every face asked for is there. */
function withFonts(found = 1) {
  const load = vi.fn(async () => Array.from({ length: found }, () => ({}) as FontFace));
  Object.defineProperty(document, "fonts", { value: { load }, configurable: true });
  return load;
}

function Sample() {
  const ready = useWebFonts(["Karla", "Rubik"]);
  return <p>{ready ? "ready" : "waiting"}</p>;
}

describe("web fonts", () => {
  it("serves the free fonts itself, case and spaces aside", () => {
    expect(WEB_FONT_NAMES).toHaveLength(22);
    expect(hasWebFont("Fraunces")).toBe(true);
    expect(hasWebFont("  source   SERIF 4 ")).toBe(true);
    expect(hasWebFont("Comic Sans MS")).toBe(false);
  });

  it("draws a typeface with the served family, its own name, its fallback and a generic family", () => {
    expect(webFontStack("Fraunces", "Georgia", "serif")).toBe(
      '"Fraunces Variable", "Fraunces", "Georgia", serif',
    );
    expect(webFontStack("Inter", "system-ui")).toBe(
      '"Inter Variable", "Inter", system-ui, sans-serif',
    );
    expect(webFontStack("DM Serif Display", "Georgia", "serif")).toBe(
      '"DM Serif Display", "Georgia", serif',
    );
    // A font the app does not serve keeps its name and fallback; quotes in a name never break the rule.
    expect(webFontStack('My "Font"', "")).toBe('"My Font", sans-serif');
  });

  it("loads nothing outside a browser", async () => {
    expect(await loadWebFonts(["Fraunces"])).toBe(false);
  });

  it("keeps the fallback when a face cannot be loaded, and tries again next time", async () => {
    const load = vi.fn(async () => {
      throw new Error("offline");
    });
    Object.defineProperty(document, "fonts", { value: { load }, configurable: true });
    expect(await loadWebFonts(["Lora"])).toBe(false);
    withFonts();
    expect(await loadWebFonts(["Lora"])).toBe(true);
  });

  it("loads every served font's faces from the app, once, and says when they are there", async () => {
    const load = withFonts();
    expect(await loadWebFonts(WEB_FONT_NAMES)).toBe(true);
    expect(load).toHaveBeenCalledWith('400 16px "Fraunces Variable"');
    expect(load).toHaveBeenCalledWith('600 16px "Inter Variable"');
    const calls = load.mock.calls.length;
    expect(await loadWebFonts(["Fraunces", "inter"])).toBe(true);
    expect(load.mock.calls.length).toBe(calls);
    expect(await loadWebFonts(["Comic Sans MS"])).toBe(false);
  });

  it("tells a page when its fonts are ready", async () => {
    withFonts();
    render(<Sample />);
    await waitFor(() => expect(screen.getByText("ready")).toBeTruthy());
  });

  it("finds the served fonts a mockup names in its CSS (KO-802)", () => {
    const css =
      ":root{--t:\"Fraunces\", Georgia, serif; --x: Inter, system-ui} p{font-family:'Source Serif 4'}";
    expect(webFontsNamedIn(css)).toEqual(["fraunces", "source serif 4", "inter"]);
    expect(webFontsNamedIn("p{font-family:Georgia}")).toEqual([]);
  });

  it("gives no font faces outside a browser that can draw them (KO-802)", async () => {
    expect(await webFontFaces(["Fraunces"])).toBe("");
  });
});
