import { describe, expect, it } from "vitest";
import { isCurrent } from "./window-sidebar.tsx";

describe("the window sidebar's current entry", () => {
  it("is the entry of the page's own route", () => {
    expect(isCurrent({ route: "/system" }, "/system")).toBe(true);
    expect(isCurrent({ route: "/system" }, "/system/edit")).toBe(false);
  });

  it("with `within`, stays current on the pages under its route, never on a sibling (KO-705)", () => {
    expect(isCurrent({ route: "/system", within: true }, "/system/edit")).toBe(true);
    expect(isCurrent({ route: "/system", within: true }, "/systems")).toBe(false);
    // The home entry never takes every page.
    expect(isCurrent({ route: "/", within: true }, "/system")).toBe(false);
  });
});
