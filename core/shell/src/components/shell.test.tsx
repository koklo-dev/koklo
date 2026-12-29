import { type AnyModule, defineApp, defineModule, defineWidget, type Translate } from "@koklo/kit";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HIDE_DELAY } from "../hooks/use-bar-reveal.ts";
import { placementsKey } from "../state/placement-storage.ts";
import type { WindowsParams } from "../state/window-state.ts";
import { Shell, type ShellProps } from "./shell.tsx";

const TEXTS: Record<string, string> = {
  "idea.app.title": "Idea",
  "idea.sidebar.need": "The need",
  "tickets.app.title": "Tickets",
  "journal.app.title": "Journal",
  "analytics.app.title": "Analytics",
  "settings.app.title": "Settings",
  "tickets.widget.title": "Current sprint",
  "tickets.widget.empty": "No sprint yet",
};
const translate: Translate = (key) => (typeof key === "string" ? (TEXTS[key] ?? key) : key.key);

const screenOf = (text: string) => () => Promise.resolve({ default: () => <p>{text}</p> });

function moduleWithApp(id: string, page?: "journey" | "more", order?: number): AnyModule {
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
        routes: [{ path: "/", load: screenOf(`${id} screen`) }],
        sidebar:
          id === "idea"
            ? [{ id: "need", label: "idea.sidebar.need", icon: "flag", route: "/" }]
            : [],
        ...(page ? { desktop: { page, ...(order === undefined ? {} : { order }) } } : {}),
      }),
    ],
  });
}

const tickets: AnyModule = {
  ...moduleWithApp("tickets", "journey", 2),
  widgets: [
    defineWidget({
      id: "sprint",
      title: "tickets.widget.title",
      sizes: ["medium"],
      permissions: ["tickets.read"],
      emptyState: { message: "tickets.widget.empty" },
      load: () =>
        Promise.resolve({
          default: ({ emptyState }: { emptyState: { message: string } }) => (
            <p>{emptyState.message}</p>
          ),
        }),
    }),
  ],
};
const modules = [moduleWithApp("idea", "journey", 1), tickets, moduleWithApp("journal")];

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

function renderShell(overrides: Partial<ShellProps> = {}) {
  let windows: WindowsParams = overrides.windows ?? {};
  const onWindowsChange = vi.fn((next: WindowsParams) => {
    windows = next;
  });
  const props = (): ShellProps => ({
    locale: "en",
    modules,
    translate,
    personId: "awa",
    storage: memoryStorage(),
    settingsApp: "settings",
    ...overrides,
    windows,
    onWindowsChange,
  });
  const view = render(<Shell {...props()} />);
  return {
    ...view,
    onWindowsChange,
    rerenderShell: (more: Partial<ShellProps> = {}) =>
      view.rerender(<Shell {...props()} {...more} />),
  };
}

const page = (name: string) => document.querySelector(`[data-page="${name}"]`) as HTMLElement;
const dock = () => screen.getByRole("navigation", { name: "Dock" });

describe("desktop pages fed by module manifests (KO-010)", () => {
  it("shows an enabled module's tile on the page its manifest asks for, without touching the shell", () => {
    const { rerenderShell } = renderShell();
    const names = page("journey").querySelectorAll(".ko-shell-grid__name");
    expect([...names].map((name) => name.textContent)).toEqual(["Idea", "Tickets"]);
    expect(within(page("more")).getByRole("button", { name: "Journal" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Analytics" })).toBeNull();

    rerenderShell({ modules: [...modules, moduleWithApp("analytics", "more")] });
    expect(within(page("more")).getByRole("button", { name: "Analytics" })).toBeTruthy();
  });

  it("keeps journey apps in the dock, in order, between the desktop and Settings", () => {
    renderShell({ modules: [moduleWithApp("settings"), ...modules] });
    const names = within(dock())
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label"));
    expect(names).toEqual(["Koklo", "Desktop", "Idea", "Tickets", "Settings"]);
  });

  it("leaves out apps the person may not use, and fills widget slots", async () => {
    renderShell({ can: (permission) => permission !== "journal.read" });
    expect(screen.queryByRole("button", { name: "Journal" })).toBeNull();
    const widget = within(page("journey")).getByRole("region", { name: "Current sprint" });
    expect(await within(widget).findByText("No sprint yet")).toBeTruthy();
  });

  it("switches pages with the dots", () => {
    renderShell();
    const dots = screen.getAllByRole("tab");
    expect(dots.map((dot) => dot.getAttribute("aria-label"))).toEqual([
      "Page 1 of 2",
      "Page 2 of 2",
    ]);
    fireEvent.click(dots[1] as HTMLElement);
    expect(screen.getAllByRole("tab")[1]?.getAttribute("aria-selected")).toBe("true");
    expect(page("journey").hasAttribute("inert")).toBe(true);
    fireEvent.keyDown(dots[1] as HTMLElement, { key: "ArrowRight" });
    expect(screen.getAllByRole("tab")[0]?.getAttribute("aria-selected")).toBe("true");
  });
});

describe("windows (KO-010)", () => {
  it("opens a tile's window, writes it in the URL and shows the app's screen and sidebar", async () => {
    const { onWindowsChange, rerenderShell } = renderShell();
    fireEvent.click(within(page("journey")).getByRole("button", { name: "Idea" }));
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: "idea", f: "idea" });
    rerenderShell();
    expect(await screen.findByText("idea screen")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "In Idea" })).toBeTruthy();
    expect(
      within(dock()).getByRole("button", { name: "Idea" }).querySelector(".ko-shell-dock__dot"),
    ).toBeTruthy();
  });

  it("minimizes to the dock, comes back from it, and closes", async () => {
    const { onWindowsChange, rerenderShell } = renderShell({ windows: { w: "idea", f: "idea" } });
    await screen.findByText("idea screen");
    fireEvent.click(screen.getByRole("button", { name: "Minimize to the dock" }));
    rerenderShell();
    expect(screen.queryByText("idea screen")).toBeNull();
    fireEvent.click(within(dock()).getByRole("button", { name: "Idea" }));
    rerenderShell();
    expect(await screen.findByText("idea screen")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: undefined, f: undefined });
  });

  it("goes full screen with the green button, the app's name still in the window's sidebar", async () => {
    renderShell({ windows: { w: "idea" } });
    await screen.findByText("idea screen");
    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    const window = screen.getByRole("region", { name: "Idea" });
    expect(window.className).toContain("is-full-screen");
    expect(within(window).getByRole("button", { name: "Exit full screen" })).toBeTruthy();
    const sidebar = within(window).getByRole("navigation", { name: "In Idea" });
    expect(within(sidebar).getByText("Idea")).toBeTruthy();
  });
});

describe("one window, one block (22/12/2026)", () => {
  it("holds the app's sections and the lights' glyphs inside the window's own frame", async () => {
    renderShell({ windows: { w: "idea", f: "idea" } });
    await screen.findByText("idea screen");
    const window = screen.getByRole("region", { name: "Idea" });
    const sidebar = screen.getByRole("navigation", { name: "In Idea" });
    expect(window.querySelector(".ko-shell-window__frame")?.contains(sidebar)).toBe(true);
    const glyph = (name: string) =>
      within(window).getByRole("button", { name }).querySelector(".ko-shell-light__glyph")
        ?.textContent;
    expect(glyph("Full screen")).toBe("open_in_full");
    expect(glyph("Minimize to the dock")).toBe("remove");
    expect(glyph("Close")).toBe("close");
  });
});

describe("a part of the sidebar drawn by a module (sections, KO-507)", () => {
  it("draws it under the window's own entries, whatever the page, and opens the page it names", async () => {
    const idea = moduleWithApp("idea", "journey", 1);
    const app = idea.apps?.[0];
    if (!app) throw new Error("no app");
    const joined: AnyModule = {
      ...idea,
      apps: [
        {
          ...app,
          routes: [...app.routes, { path: "/spec", load: screenOf("spec screen") }],
          start: "/spec",
          sections: [
            {
              id: "spec",
              load: () =>
                Promise.resolve({
                  default: ({ path, navigate }: { path: string; navigate(to: string): void }) => (
                    <button type="button" onClick={() => navigate("/")}>
                      {path}
                    </button>
                  ),
                }),
            },
          ],
        },
      ],
    };
    renderShell({ modules: [joined], windows: { w: "idea", f: "idea" } });
    // The window opens on the page the view names (`start`), not on its first entry.
    await screen.findByText("spec screen");
    const sidebar = screen.getByRole("navigation", { name: "In Idea" });
    const section = await within(sidebar).findByRole("button", { name: "/spec" });
    expect(within(sidebar).getByRole("button", { name: "The need" })).toBeTruthy();
    fireEvent.click(section);
    await screen.findByText("idea screen");
    expect(within(sidebar).getByRole("button", { name: "/" })).toBeTruthy();
  });
});

describe("windows as on the boards (FinBarres)", () => {
  it("empties the desktop behind an open window, and brings it back once minimized", async () => {
    const { rerenderShell } = renderShell({ windows: { w: "idea", f: "idea" } });
    await screen.findByText("idea screen");
    const desktop = screen.getByRole("main", { hidden: true });
    expect(desktop.hasAttribute("inert")).toBe(true);
    expect(desktop.className).toContain("is-covered");
    fireEvent.click(screen.getByRole("button", { name: "Minimize to the dock" }));
    rerenderShell();
    expect(screen.getByRole("main").hasAttribute("inert")).toBe(false);
  });

  it("names the section open in the title bar, and puts Koklo beside the window with the purple light", async () => {
    renderShell({ windows: { w: "idea", f: "idea" } });
    await screen.findByText("idea screen");
    const window = screen.getByRole("region", { name: "Idea" });
    expect(within(window).getByRole("heading", { level: 2 }).textContent).toBe("The need");
    const koklo = within(window).getByRole("button", { name: "Put Koklo alongside" });
    expect(koklo.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(koklo);
    expect(koklo.getAttribute("aria-pressed")).toBe("true");
  });

  it("makes the windows inert while Koklo's panel is full screen, and live again once it shrinks", async () => {
    renderShell({ windows: { w: "idea", f: "idea" } });
    await screen.findByText("idea screen");
    const window = screen.getByRole("region", { name: "Idea" });
    fireEvent.click(within(window).getByRole("button", { name: "Put Koklo alongside" }));
    expect(window.hasAttribute("inert")).toBe(false);
    const panel = screen.getByRole("complementary", { name: "Koklo" });
    fireEvent.click(within(panel).getByRole("button", { name: "Koklo in full screen" }));
    expect(window.hasAttribute("inert")).toBe(true);
    fireEvent.click(within(panel).getByRole("button", { name: "Shrink Koklo" }));
    expect(window.hasAttribute("inert")).toBe(false);
  });

  it("draws a folder app's tile with the colours it holds, in place of its icon", () => {
    const framing = moduleWithApp("framing", "journey", 3);
    const app = framing.apps?.[0];
    const folder = ["#2563eb", "#e8590c", "#16a34a"];
    renderShell({
      modules: [...modules, { ...framing, apps: app ? [{ ...app, folder }] : [] }],
    });
    const tile = within(dock()).getByRole("button", { name: "framing.app.title" });
    const squares = tile.querySelectorAll<HTMLElement>(".ko-shell-folder__square");
    expect([...squares].map((square) => square.style.background)).toEqual([
      "rgb(37, 99, 235)",
      "rgb(232, 89, 12)",
      "rgb(22, 163, 74)",
    ]);
    expect(tile.querySelector(".ko-icon")).toBeNull();
  });
});

const fullScreenStorage = () =>
  memoryStorage({
    [placementsKey("awa")]: JSON.stringify({
      idea: { x: 300, y: 80, width: 800, height: 500, fullScreen: true, minimized: false },
    }),
    "koklo.shell.fullScreenHint.awa": "1",
  });

const pointerAt = (clientY: number, clientX = 600) =>
  act(() => {
    fireEvent.pointerMove(document, { clientX, clientY });
  });

describe("full screen: bars hide in the edges (KO-010)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("brings the dock back when the pointer gets within 8 px of the bottom edge", () => {
    renderShell({ windows: { w: "idea" }, storage: fullScreenStorage() });
    expect(dock().dataset.state).toBe("hidden");
    pointerAt(window.innerHeight - 9);
    expect(dock().dataset.state).toBe("hidden");
    pointerAt(window.innerHeight - 8);
    expect(dock().dataset.state).toBe("shown");
    pointerAt(window.innerHeight / 2);
    act(() => vi.advanceTimersByTime(HIDE_DELAY));
    expect(dock().dataset.state).toBe("hidden");
  });

  it("brings the top bar back at its edge; the app's sections stay in the window, on no edge", () => {
    renderShell({ windows: { w: "idea" }, storage: fullScreenStorage() });
    const top = () =>
      screen.getByRole("navigation", { name: "Where you are" }).closest("header") as HTMLElement;
    pointerAt(2);
    expect(top().dataset.state).toBe("shown");
    pointerAt(400, 3);
    act(() => vi.advanceTimersByTime(HIDE_DELAY));
    expect(top().dataset.state).toBe("hidden");
    const sections = screen.getByRole("navigation", { name: "In Idea" });
    expect(sections.closest(".ko-shell-window")).toBe(screen.getByRole("region", { name: "Idea" }));
  });

  it("brings the dock back when keyboard focus reaches it, and lets bars come and go beside Koklo", () => {
    renderShell({ windows: { w: "idea" }, storage: fullScreenStorage() });
    const koklo = within(dock()).getByRole("button", { name: "Koklo" });
    act(() => koklo.focus());
    expect(dock().dataset.state).toBe("shown");
    fireEvent.click(koklo);
    expect(screen.getByRole("complementary", { name: "Koklo" })).toBeTruthy();
    act(() => (document.activeElement as HTMLElement).blur());
    pointerAt(window.innerHeight / 2);
    act(() => vi.advanceTimersByTime(HIDE_DELAY * 2));
    // FinPleinEcranKoklo: Koklo stays open while the dock goes back and the top bar comes out.
    expect(dock().dataset.state).toBe("hidden");
    pointerAt(2);
    expect(
      (screen.getByRole("navigation", { name: "Where you are" }).closest("header") as HTMLElement)
        .dataset.state,
    ).toBe("shown");
    expect(screen.getByRole("complementary", { name: "Koklo" })).toBeTruthy();
  });

  it("keeps the bars while a popover is open", async () => {
    renderShell({
      windows: { w: "idea" },
      storage: fullScreenStorage(),
      notifications: {
        items: [],
        unread: 0,
        onRead: vi.fn(),
        onMarkAllRead: vi.fn(),
      },
    });
    pointerAt(2);
    act(() => vi.advanceTimersByTime(HIDE_DELAY * 2));
    const top = () =>
      (screen.getByRole("navigation", { name: "Where you are" }).closest("header") as HTMLElement)
        .dataset.state;
    expect(top()).toBe("shown");
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    pointerAt(window.innerHeight / 2);
    act(() => vi.advanceTimersByTime(HIDE_DELAY * 2));
    expect(top()).toBe("shown");
  });
});

describe("full screen: first time", () => {
  it("shows the edge hint the first time, until the person dismisses it", () => {
    const storage = fullScreenStorage();
    storage.setItem("koklo.shell.fullScreenHint.awa", "0");
    renderShell({ windows: { w: "idea" }, storage });
    expect(screen.getByText(/Move the pointer to an edge/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByText(/Move the pointer to an edge/)).toBeNull();
    expect(storage.getItem("koklo.shell.fullScreenHint.awa")).toBe("1");
  });

  it("keeps a round Koklo button in the corner while the dock is away", () => {
    renderShell({ windows: { w: "idea" }, storage: fullScreenStorage() });
    const bubble = screen.getByRole("button", { name: "Write to Koklo (⌘J)" });
    fireEvent.click(bubble);
    expect(screen.queryByRole("button", { name: "Write to Koklo (⌘J)" })).toBeNull();
    expect(screen.getByRole("button", { name: "Close Koklo" })).toBeTruthy();
  });

  it("opens Koklo with ⌘J", () => {
    renderShell();
    fireEvent.keyDown(document, { key: "j", metaKey: true });
    expect(screen.getByRole("button", { name: "Close Koklo" })).toBeTruthy();
  });
});

describe("reload (KO-010)", () => {
  it("restores open windows and their positions after a page reload", async () => {
    const storage = memoryStorage();
    const windows = { w: "idea,journal", f: "idea" };
    const first = renderShell({ windows, storage });
    const header = within(await screen.findByRole("region", { name: "Idea" })).getByRole("heading")
      .parentElement as HTMLElement;
    const before = screen.getByRole("region", { name: "Idea" }).style.transform;
    fireEvent.pointerDown(header, { button: 0, clientX: 500, clientY: 100 });
    fireEvent.pointerMove(header, { buttons: 1, clientX: 560, clientY: 140 });
    fireEvent.pointerUp(header, { clientX: 560, clientY: 140 });
    const after = screen.getByRole("region", { name: "Idea" }).style.transform;
    expect(after).not.toBe(before);
    first.unmount();

    renderShell({ windows, storage });
    expect(screen.getByRole("region", { name: "Idea" }).style.transform).toBe(after);
    expect(screen.getByRole("region", { name: "Journal" })).toBeTruthy();
    expect(await screen.findByText("journal screen")).toBeTruthy();
  });

  it("keeps each person's positions apart", async () => {
    const storage = memoryStorage({
      [placementsKey("awa")]: JSON.stringify({
        idea: { x: 444, y: 111, width: 800, height: 500, fullScreen: false, minimized: false },
      }),
    });
    renderShell({ windows: { w: "idea" }, storage, personId: "moussa" });
    expect(screen.getByRole("region", { name: "Idea" }).style.transform).not.toContain("444px");
  });
});

describe("keyboard and screen readers (KO-025)", () => {
  const ideaTile = () => within(page("journey")).getByRole("button", { name: "Idea" });
  const windowOf = (name: string) => screen.getByRole("region", { name });

  it("orders Tab from Skip to content and the top bar, to the desktop, to the dock", () => {
    renderShell();
    const skip = screen.getByRole("button", { name: "Skip to content" });
    const home = screen.getByRole("button", { name: "Koklo, back to the desktop" });
    const desktop = screen.getByRole("main", { name: "Desktop" });
    const following = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(following(skip, home)).toBe(true);
    expect(following(home, desktop)).toBe(true);
    expect(following(desktop, dock())).toBe(true);
    fireEvent.click(skip);
    expect(document.activeElement).toBe(desktop);
  });

  it("focuses a window when it opens, and the tile that opened it when it closes", () => {
    const { rerenderShell } = renderShell();
    ideaTile().focus();
    fireEvent.click(ideaTile());
    rerenderShell();
    expect(document.activeElement).toBe(windowOf("Idea"));
    fireEvent.click(within(windowOf("Idea")).getByRole("button", { name: "Close" }));
    rerenderShell();
    expect(screen.queryByRole("region", { name: "Idea" })).toBeNull();
    expect(document.activeElement).toBe(ideaTile());
  });

  it("gives focus back to the dock button when a window goes to the dock", () => {
    const { rerenderShell } = renderShell();
    const button = within(dock()).getByRole("button", { name: "Tickets" });
    button.focus();
    fireEvent.click(button);
    rerenderShell();
    expect(document.activeElement).toBe(windowOf("Tickets"));
    fireEvent.click(
      within(windowOf("Tickets")).getByRole("button", { name: "Minimize to the dock" }),
    );
    rerenderShell();
    expect(document.activeElement).toBe(button);
  });

  it("cycles the windows with Ctrl+`, focusing the one that comes to the front", () => {
    const { onWindowsChange, rerenderShell } = renderShell({ windows: { w: "idea,tickets" } });
    fireEvent.keyDown(document, { key: "`", code: "Backquote", ctrlKey: true });
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: "tickets,idea", f: "idea" });
    rerenderShell();
    expect(document.activeElement).toBe(windowOf("Idea"));
    fireEvent.keyDown(document, { key: "`", code: "Backquote", ctrlKey: true, shiftKey: true });
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: "idea,tickets", f: "tickets" });
  });

  it("moves focus into Koklo's panel, and Escape closes it with focus back on the dock", () => {
    renderShell();
    const koklo = within(dock()).getByRole("button", { name: "Koklo" });
    koklo.focus();
    fireEvent.click(koklo);
    const panel = screen.getByRole("complementary", { name: "Koklo" });
    expect(document.activeElement).toBe(panel);
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(screen.queryByRole("complementary", { name: "Koklo" })).toBeNull();
    expect(document.activeElement).toBe(koklo);
  });
});
