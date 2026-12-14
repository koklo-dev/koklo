import { describe, expect, it } from "vitest";
import { matchPath, resolveRoute, startPath } from "./app-routes.ts";
import { edgeNear } from "./edges.ts";
import { loadPlacements, placementsKey, savePlacements } from "./placement-storage.ts";
import {
  clampFrame,
  closeWindow,
  cycleWindows,
  defaultPlacement,
  focusWindow,
  formatWindows,
  frontWindow,
  MIN_SIZE,
  moveFrame,
  type Placement,
  parseWindows,
  resizeFrame,
  updatePlacement,
} from "./window-state.ts";

const viewport = { width: 1440, height: 900 };
const known = (key: string) => ["idea", "tickets", "settings"].includes(key);
const at = (x: number, y: number, extra: Partial<Placement> = {}): Placement => ({
  x,
  y,
  width: 800,
  height: 500,
  fullScreen: false,
  minimized: false,
  ...extra,
});

describe("open windows in the URL", () => {
  it("reads the open windows and the focused one, dropping unknown and repeated apps", () => {
    expect(parseWindows({ w: "idea,gone,tickets,idea", f: "idea" }, known)).toEqual({
      order: ["idea", "tickets"],
      focused: "idea",
    });
  });

  it("focuses the front window when the focused one is missing", () => {
    expect(parseWindows({ w: "idea,tickets", f: "gone" }, known).focused).toBe("tickets");
    expect(parseWindows({}, known)).toEqual({ order: [], focused: undefined });
  });

  it("writes them back, and nothing at all when no window is open", () => {
    expect(formatWindows({ order: ["idea", "tickets"], focused: "idea" })).toEqual({
      w: "idea,tickets",
      f: "idea",
    });
    expect(formatWindows({ order: [], focused: undefined })).toEqual({
      w: undefined,
      f: undefined,
    });
  });

  it("brings a focused window to the front, and focuses the next one when it closes", () => {
    const state = focusWindow({ order: ["idea", "tickets"], focused: "tickets" }, "idea");
    expect(state).toEqual({ order: ["tickets", "idea"], focused: "idea" });
    expect(closeWindow(state, "idea")).toEqual({ order: ["tickets"], focused: "tickets" });
    expect(closeWindow(state, "tickets")).toEqual({ order: ["idea"], focused: "idea" });
  });

  it("finds the window people see on top, skipping minimized ones", () => {
    const state = { order: ["idea", "tickets"], focused: "tickets" };
    expect(frontWindow(state, {})).toBe("tickets");
    expect(frontWindow(state, { tickets: at(0, 0, { minimized: true }) })).toBe("idea");
  });

  it("cycles the visible windows forward and backward, skipping minimized ones (KO-025)", () => {
    const state = { order: ["idea", "tickets", "settings"], focused: "settings" };
    const forward = cycleWindows(state, {});
    expect(forward).toEqual({ order: ["tickets", "settings", "idea"], focused: "idea" });
    expect(cycleWindows(forward, {}).focused).toBe("tickets");
    expect(cycleWindows(state, {}, true)).toEqual({
      order: ["settings", "idea", "tickets"],
      focused: "tickets",
    });
    const minimized = { idea: at(0, 0, { minimized: true }) };
    expect(cycleWindows(state, minimized).focused).toBe("tickets");
    const alone = { order: ["idea"], focused: "idea" };
    expect(cycleWindows(alone, {})).toBe(alone);
  });
});

describe("window frames", () => {
  it("opens new windows right of the left bar, cascaded, inside the screen", () => {
    const first = defaultPlacement(0, viewport);
    const second = defaultPlacement(1, viewport);
    expect(first.x).toBeGreaterThanOrEqual(288);
    expect(second.x - first.x).toBe(32);
    expect(first.x + first.width).toBeLessThanOrEqual(viewport.width);
    expect(first).toMatchObject({ fullScreen: false, minimized: false });
    const rtl = defaultPlacement(0, viewport, "rtl");
    expect(rtl.x + rtl.width).toBe(viewport.width - 288);
  });

  it("moves a window but keeps its title bar on screen", () => {
    expect(moveFrame(at(100, 100), 50, 20, viewport)).toMatchObject({ x: 150, y: 120 });
    const away = moveFrame(at(100, 100), 5000, 5000, viewport);
    expect(away.x).toBeLessThan(viewport.width);
    expect(away.y).toBeLessThan(viewport.height);
    expect(moveFrame(at(100, 100), 0, -500, viewport).y).toBe(0);
  });

  it("resizes from the right and bottom, and from the left without moving the right side", () => {
    expect(resizeFrame(at(100, 100), { right: true, bottom: true }, 40, 30, viewport)).toEqual({
      x: 100,
      y: 100,
      width: 840,
      height: 530,
    });
    const left = resizeFrame(at(100, 100), { left: true }, -60, 0, viewport);
    expect(left).toMatchObject({ x: 40, width: 860 });
  });

  it("never shrinks a window below its minimum size", () => {
    const tiny = resizeFrame(at(100, 100), { right: true, bottom: true }, -2000, -2000, viewport);
    expect(tiny).toMatchObject({ width: MIN_SIZE.width, height: MIN_SIZE.height });
    const fromLeft = resizeFrame(at(100, 100), { left: true }, 2000, 0, viewport);
    expect(fromLeft).toMatchObject({ x: 540, width: MIN_SIZE.width });
    expect(clampFrame({ x: 0, y: 0, width: 10, height: 10 }, viewport)).toMatchObject(MIN_SIZE);
  });

  it("changes one window's placement, starting from its default", () => {
    const base = at(1, 2);
    const next = updatePlacement({}, "idea", base, { fullScreen: true });
    expect(next.idea).toEqual({ ...base, fullScreen: true });
    expect(updatePlacement(next, "idea", at(9, 9), { minimized: true }).idea).toMatchObject({
      x: 1,
      fullScreen: true,
      minimized: true,
    });
  });
});

describe("positions remembered per person", () => {
  const memory = () => {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
  };

  it("keeps each person's windows apart", () => {
    const storage = memory();
    savePlacements(storage, "awa", { idea: at(10, 20) });
    expect(loadPlacements(storage, "awa")).toEqual({ idea: at(10, 20) });
    expect(loadPlacements(storage, "moussa")).toEqual({});
  });

  it("drops malformed entries and survives broken or refused storage", () => {
    const storage = memory();
    storage.setItem(placementsKey("awa"), JSON.stringify({ idea: at(1, 1), bad: { x: "no" } }));
    expect(Object.keys(loadPlacements(storage, "awa"))).toEqual(["idea"]);
    storage.setItem(placementsKey("awa"), "{not json");
    expect(loadPlacements(storage, "awa")).toEqual({});
    const refusing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(loadPlacements(refusing, "awa")).toEqual({});
    expect(() => savePlacements(refusing, "awa", {})).not.toThrow();
  });
});

describe("edges in full screen", () => {
  it("brings the dock back within 8 px of the bottom edge, not further", () => {
    expect(edgeNear({ x: 700, y: 892 }, viewport)).toBe("bottom");
    expect(edgeNear({ x: 700, y: 891 }, viewport)).toBeUndefined();
  });

  it("finds the top bar and the left bar, on the right in right-to-left languages", () => {
    expect(edgeNear({ x: 700, y: 3 }, viewport)).toBe("top");
    expect(edgeNear({ x: 4, y: 400 }, viewport)).toBe("start");
    expect(edgeNear({ x: 4, y: 400 }, viewport, "rtl")).toBeUndefined();
    expect(edgeNear({ x: 1436, y: 400 }, viewport, "rtl")).toBe("start");
  });
});

describe("routes inside a window", () => {
  const load = () => Promise.resolve({});
  const view = {
    routes: [
      { path: "/", load },
      { path: "/sprints/$sprintId", load },
    ],
    sidebar: [{ id: "sprints", label: "tickets.sidebar.sprints", icon: "list", route: "/" }],
  };

  it("matches parameters and falls back to the start route", () => {
    expect(matchPath("/sprints/$sprintId", "/sprints/s%201")).toEqual({ sprintId: "s 1" });
    expect(matchPath("/sprints/$sprintId", "/sprints")).toBeUndefined();
    expect(resolveRoute(view, "/sprints/2")?.params).toEqual({ sprintId: "2" });
    expect(resolveRoute(view, "/nowhere")?.route.path).toBe("/");
    expect(startPath(view)).toBe("/");
    expect(startPath({ routes: [], sidebar: [] })).toBe("/");
    expect(resolveRoute({ routes: [], sidebar: [] }, "/")).toBeUndefined();
  });
});
