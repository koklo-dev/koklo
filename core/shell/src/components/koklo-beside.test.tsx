import { type AnyModule, defineApp, defineModule, type Translate } from "@koklo/kit";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kokloWindowKey } from "../state/koklo-window.ts";
import { type KeyValueStorage, placementsKey } from "../state/placement-storage.ts";
import type { WindowsParams } from "../state/window-state.ts";
import { besideFits, besideFrame } from "../state/window-state.ts";
import type { KokloPanelApi } from "../types.ts";
import { Shell, type ShellProps } from "./shell.tsx";

const TEXTS: Record<string, string> = {
  "idea.app.title": "Idea",
  "idea.sidebar.need": "The need",
  "idea.sidebar.who": "For whom",
  "tickets.app.title": "Tickets",
};
const translate: Translate = (key) => (typeof key === "string" ? (TEXTS[key] ?? key) : key.key);
const screenOf = (text: string) => () => Promise.resolve({ default: () => <p>{text}</p> });

function appModule(id: string, order: number): AnyModule {
  return defineModule({
    id,
    name: id,
    color: "#2563eb",
    spaces: ["product"],
    permissions: [`${id}.read`],
    operations: [],
    apps: [
      defineApp({
        id,
        title: `${id}.app.title`,
        icon: "lightbulb",
        permission: `${id}.read`,
        routes: [
          { path: "/", load: screenOf(`${id} screen`) },
          { path: "/who", load: screenOf(`${id} who`) },
        ],
        sidebar:
          id === "idea"
            ? [
                { id: "need", label: "idea.sidebar.need", icon: "flag", route: "/" },
                { id: "who", label: "idea.sidebar.who", icon: "group", route: "/who" },
              ]
            : [],
        desktop: { page: "journey", order },
      }),
    ],
  });
}
const CONVERSATION = "hello";
const modules = [appModule("idea", 1), appModule("tickets", 2)];

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const storage: KeyValueStorage & { values: Map<string, string> } = {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
  return storage;
}

function renderShell(overrides: Partial<ShellProps> = {}, open = "idea") {
  let windows: WindowsParams = overrides.windows ?? { w: open, f: open };
  const storage =
    (overrides.storage as ReturnType<typeof memoryStorage> | undefined) ?? memoryStorage();
  const calls: KokloPanelApi[] = [];
  const props = (): ShellProps => ({
    locale: "en",
    modules,
    translate,
    personId: "awa",
    storage,
    settingsApp: "settings",
    koklo: (api) => {
      calls.push(api);
      return <p data-testid="conversation">{CONVERSATION}</p>;
    },
    ...overrides,
    windows,
    onWindowsChange: (next) => {
      windows = next;
    },
  });
  const view = render(<Shell {...props()} />);
  return {
    ...view,
    storage,
    calls,
    last: () => calls.at(-1) as KokloPanelApi,
    rerenderShell: (next?: WindowsParams) => {
      if (next) windows = next;
      view.rerender(<Shell {...props()} />);
    },
  };
}

const win = (name = "Idea") => screen.getByRole("region", { name });
const light = (name = "Idea") => within(win(name)).getByRole("button", { name: /Koklo alongside/ });
const koklo = () => screen.getByRole("complementary", { name: "Koklo" });
const frameOf = (element: HTMLElement) => ({
  transform: element.style.transform,
  width: element.style.inlineSize,
  height: element.style.blockSize,
});

beforeEach(() => {
  window.innerWidth = 1024;
  window.innerHeight = 768;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Koklo beside the open app (KO-209)", () => {
  it("puts the panel beside the window with the purple light, titled for the app, covering nothing", async () => {
    const { last } = renderShell();
    await screen.findByText("idea screen");
    const before = frameOf(win());
    fireEvent.click(light());
    expect(within(koklo()).getByText("Beside Idea")).toBeTruthy();
    expect(koklo().className).toContain("is-beside");
    expect(light().getAttribute("aria-pressed")).toBe("true");
    expect(light().getAttribute("aria-label")).toBe("Stop putting Koklo alongside");
    // The window ends where the panel starts (20 px from the edge, 380 px wide, joined: one block).
    const after = frameOf(win());
    expect(after).not.toEqual(before);
    const frame = besideFrame({ width: 1024, height: 768 });
    expect(after.transform).toBe(`translate(${frame.x}px, ${frame.y}px)`);
    expect(Number.parseFloat(after.width) + frame.x).toBe(1024 - 380 - 20);
    expect(after.height).toBe("592px");
    // Koklo knows the app and the page open beside it, and the same conversation goes on.
    expect(last().mode).toBe("beside");
    expect(last().context).toMatchObject({ app: "idea", appTitle: "Idea", page: "The need" });
    expect(screen.getByTestId("conversation")).toBeTruthy();
    // The app's sections stay in the window, beside Koklo as everywhere.
    expect(within(win()).getByRole("navigation", { name: "In Idea" })).toBeTruthy();
  });

  it("gives the window its exact previous frame back when Koklo closes or the light is pressed again", async () => {
    renderShell();
    await screen.findByText("idea screen");
    const before = frameOf(win());
    fireEvent.click(light());
    fireEvent.click(within(koklo()).getByRole("button", { name: "Close Koklo" }));
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
    expect(frameOf(win())).toEqual(before);
    expect(light().getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("navigation", { name: /Idea/ })).toBeTruthy();

    fireEvent.click(light());
    expect(frameOf(win())).not.toEqual(before);
    fireEvent.click(light());
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
    expect(frameOf(win())).toEqual(before);
  });

  it("restores a window the person had moved and resized, to the pixel", async () => {
    const storage = memoryStorage({
      [placementsKey("awa")]: JSON.stringify({
        idea: { x: 133, y: 91, width: 611, height: 437, fullScreen: false, minimized: false },
      }),
    });
    renderShell({ storage });
    await screen.findByText("idea screen");
    const before = frameOf(win());
    expect(before.width).toBe("611px");
    fireEvent.click(light());
    fireEvent.click(within(koklo()).getByRole("button", { name: "Close Koklo" }));
    expect(frameOf(win())).toEqual(before);
  });

  it("follows the window brought to the front", async () => {
    const { rerenderShell, last } = renderShell({ windows: { w: "idea,tickets", f: "idea" } });
    await screen.findByText("idea screen");
    const ideaBefore = frameOf(win("Idea"));
    fireEvent.click(light("Idea"));
    expect(within(koklo()).getByText("Beside Idea")).toBeTruthy();
    rerenderShell({ w: "idea,tickets", f: "tickets" });
    expect(within(koklo()).getByText("Beside Tickets")).toBeTruthy();
    expect(last().context.app).toBe("tickets");
    // Idea is whole again, Tickets took its place beside Koklo.
    expect(frameOf(win("Idea"))).toEqual(ideaBefore);
    expect(light("Tickets").getAttribute("aria-pressed")).toBe("true");
    expect(light("Idea").getAttribute("aria-pressed")).toBe("false");
  });

  it("stays beside the window inside the full-screen space", async () => {
    const storage = memoryStorage({
      [placementsKey("awa")]: JSON.stringify({
        idea: { x: 288, y: 76, width: 716, height: 592, fullScreen: true, minimized: false },
      }),
    });
    renderShell({ storage });
    await screen.findByText("idea screen");
    fireEvent.click(light());
    expect(win().className).toContain("is-full-screen");
    expect(win().style.insetInlineEnd).toBe("380px");
    expect(within(koklo()).getByText("Beside Idea")).toBeTruthy();
    fireEvent.click(light());
    expect(win().style.insetInlineEnd).toBe("");
  });

  it("is one mode among the others: the small window and the panel take Koklo away from the window", async () => {
    const { storage, last } = renderShell();
    await screen.findByText("idea screen");
    const before = frameOf(win());
    fireEvent.click(light());
    expect(JSON.parse(storage.values.get(kokloWindowKey("awa")) ?? "")).toMatchObject({
      mode: "beside",
    });
    fireEvent.click(within(koklo()).getByRole("button", { name: "Small window" }));
    expect(koklo().className).toContain("is-small");
    expect(koklo().className).not.toContain("is-beside");
    expect(last().mode).toBe("small");
    expect(frameOf(win())).toEqual(before);
    expect(light().getAttribute("aria-pressed")).toBe("false");
    // The purple light brings it back beside, out of the small window.
    fireEvent.click(light());
    expect(koklo().className).not.toContain("is-small");
    expect(last().mode).toBe("beside");
    // Enlarged, it covers the desktop and the window is whole; shrinking brings it back beside.
    fireEvent.click(within(koklo()).getByRole("button", { name: "Koklo in full screen" }));
    expect(last().mode).toBe("expanded");
    expect(last().expanded).toBe(true);
    expect(win().hasAttribute("inert")).toBe(true);
    fireEvent.click(within(koklo()).getByRole("button", { name: "Shrink Koklo" }));
    expect(last().mode).toBe("beside");
    expect(win().hasAttribute("inert")).toBe(false);
  });

  it("opens beside the window in front again after a reload, and as a side panel with no window", async () => {
    const storage = memoryStorage({ [kokloWindowKey("awa")]: JSON.stringify({ mode: "beside" }) });
    const first = renderShell({ storage });
    await screen.findByText("idea screen");
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Dock" })).getByRole("button", {
        name: "Koklo",
      }),
    );
    expect(koklo().className).toContain("is-beside");
    first.unmount();

    renderShell({ storage, windows: {} });
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Dock" })).getByRole("button", {
        name: "Koklo",
      }),
    );
    expect(koklo().className).not.toContain("is-beside");
    expect(within(koklo()).getByText("On the desktop")).toBeTruthy();
  });

  it("stays a side panel when the screen leaves the window no room", async () => {
    window.innerWidth = 700;
    expect(besideFits({ width: 700, height: 768 })).toBe(false);
    const { last } = renderShell();
    await screen.findByText("idea screen");
    const before = frameOf(win());
    fireEvent.click(light());
    expect(koklo().className).not.toContain("is-beside");
    expect(last().mode).toBe("panel");
    expect(frameOf(win())).toEqual(before);
  });

  it("puts Koklo beside the window in front with Ctrl+Shift+L, and takes it away with the same keys", async () => {
    renderShell();
    await screen.findByText("idea screen");
    fireEvent.keyDown(document.body, { key: "L", code: "KeyL", ctrlKey: true, shiftKey: true });
    expect(koklo().className).toContain("is-beside");
    expect(within(screen.getByRole("status")).getByText(/Koklo is beside Idea/)).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "L", code: "KeyL", metaKey: true, shiftKey: true });
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
  });

  it("ignores the chord in a field, with Alt, while search or a dialog is open", async () => {
    renderShell();
    await screen.findByText("idea screen");
    const field = document.body.appendChild(document.createElement("input"));
    fireEvent.keyDown(field, { key: "L", ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(document.body, { key: "j", code: "KeyJ", ctrlKey: true, altKey: true });
    fireEvent.keyDown(document.body, { key: "L", ctrlKey: true, shiftKey: true, altKey: true });
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("aria-modal", "true");
    fireEvent.keyDown(document.body, { key: "L", ctrlKey: true, shiftKey: true });
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
    field.remove();
    dialog.remove();
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "L", ctrlKey: true, shiftKey: true });
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
  });

  it("announces the chord on the light for the platform", async () => {
    renderShell();
    await screen.findByText("idea screen");
    expect(light().getAttribute("aria-keyshortcuts")).toMatch(/^(Meta|Control)\+Shift\+L$/);
  });

  it("lets the light turn beside off where the screen is too small and Koklo falls back to the panel", async () => {
    window.innerWidth = 700;
    renderShell();
    await screen.findByText("idea screen");
    fireEvent.click(light());
    expect(koklo().className).not.toContain("is-beside");
    expect(light().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(light());
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
    expect(light().getAttribute("aria-pressed")).toBe("false");
  });

  it("goes back to the panel mode, not to a stale beside, when the light is pressed again", async () => {
    const { storage } = renderShell();
    await screen.findByText("idea screen");
    fireEvent.click(light());
    fireEvent.click(light());
    fireEvent.click(
      within(screen.getByRole("navigation", { name: /dock/i })).getByRole("button", {
        name: /Koklo/,
      }),
    );
    expect(koklo().className).not.toContain("is-beside");
    expect(storage.values.get(kokloWindowKey("awa"))).toContain('"mode":"panel"');
  });

  it("never starts a drag on a background window that Koklo docks when it is pressed", async () => {
    const { rerenderShell } = renderShell({ windows: { w: "idea,tickets", f: "idea" } });
    await screen.findByText("idea screen");
    const tickets = () => win("Tickets");
    const before = frameOf(tickets());
    fireEvent.click(light("Idea"));
    const header = tickets().querySelector("header") as HTMLElement;
    // The press brings Tickets to the front (and so beside Koklo); the release never reaches the header.
    fireEvent.pointerDown(header, {
      button: 0,
      buttons: 1,
      clientX: 400,
      clientY: 90,
      pointerId: 1,
    });
    rerenderShell({ w: "idea,tickets", f: "tickets" });
    fireEvent.pointerMove(header, { buttons: 0, clientX: 300, clientY: 190, pointerId: 1 });
    fireEvent.click(light("Tickets"));
    expect(frameOf(tickets())).toEqual(before);
    const back = tickets().querySelector("header") as HTMLElement;
    fireEvent.pointerMove(back, { buttons: 0, clientX: 200, clientY: 250, pointerId: 1 });
    fireEvent.pointerMove(back, { buttons: 1, clientX: 150, clientY: 260, pointerId: 1 });
    expect(frameOf(tickets())).toEqual(before);
  });

  it("drops a drag whose release was lost: a move with no button pressed does not move the window", async () => {
    renderShell();
    await screen.findByText("idea screen");
    const before = frameOf(win());
    const header = win().querySelector("header") as HTMLElement;
    fireEvent.pointerDown(header, {
      button: 0,
      buttons: 1,
      clientX: 400,
      clientY: 90,
      pointerId: 1,
    });
    fireEvent.pointerMove(header, { buttons: 0, clientX: 300, clientY: 190, pointerId: 1 });
    fireEvent.pointerMove(header, { buttons: 0, clientX: 250, clientY: 200, pointerId: 1 });
    expect(frameOf(win())).toEqual(before);
  });

  it("does not dock the window by hand: it is neither moved nor resized while Koklo is beside", async () => {
    renderShell();
    await screen.findByText("idea screen");
    expect(win().querySelector(".ko-shell-window__resize")).not.toBeNull();
    fireEvent.click(light());
    expect(win().querySelector(".ko-shell-window__resize")).toBeNull();
    const header = win().querySelector("header") as HTMLElement;
    fireEvent.pointerDown(header, { button: 0, clientX: 400, clientY: 90, pointerId: 1 });
    fireEvent.pointerMove(header, { clientX: 300, clientY: 90, pointerId: 1 });
    fireEvent.pointerUp(header, { clientX: 300, clientY: 90, pointerId: 1 });
    expect(frameOf(win()).transform).toBe("translate(20px, 76px)");
  });
});

describe("global keys with Koklo docked (KO-209)", () => {
  it("keeps a beside Koklo on Escape in the window, and closes it on Escape inside Koklo", async () => {
    renderShell();
    await screen.findByText("idea screen");
    fireEvent.click(light());
    fireEvent.keyDown(within(win()).getByRole("heading", { level: 2 }), { key: "Escape" });
    expect(koklo()).toBeTruthy();
    fireEvent.keyDown(koklo(), { key: "Escape" });
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
  });

  it("keeps a small window on Escape in the window, but closes the side panel from anywhere", async () => {
    renderShell();
    await screen.findByText("idea screen");
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Dock" })).getByRole("button", {
        name: "Koklo",
      }),
    );
    fireEvent.click(within(koklo()).getByRole("button", { name: "Small window" }));
    fireEvent.keyDown(win(), { key: "Escape" });
    expect(koklo()).toBeTruthy();
    fireEvent.click(within(koklo()).getByRole("button", { name: "Back to the panel" }));
    fireEvent.keyDown(win(), { key: "Escape" });
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
  });

  it("opens search over a docked Koklo instead of replacing it, and gives Koklo back when search closes", async () => {
    renderShell();
    await screen.findByText("idea screen");
    fireEvent.click(light());
    const idea = win();
    const before = frameOf(idea);
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog")).toBeTruthy();
    // The dialog hides what is behind it from assistive technology, but Koklo is still on the desktop.
    expect(document.querySelector(".ko-shell-koklo.is-beside")).not.toBeNull();
    expect(frameOf(idea)).toEqual(before);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await act(async () => undefined);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(koklo().className).toContain("is-beside");
  });

  it("lets search replace the side panel, as before", async () => {
    renderShell();
    await screen.findByText("idea screen");
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Dock" })).getByRole("button", {
        name: "Koklo",
      }),
    );
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
  });
});

describe("the frame beside Koklo", () => {
  it("leaves the panel's room on the end side, joined to the window, in both reading directions", () => {
    expect(besideFrame({ width: 1280, height: 800 })).toEqual({
      x: 20,
      y: 76,
      width: 860,
      height: 624,
    });
    // Right to left: the panel is on the left, so the window starts after it.
    expect(besideFrame({ width: 1280, height: 800 }, "rtl")).toEqual({
      x: 400,
      y: 76,
      width: 860,
      height: 624,
    });
  });
});
