import { type AnyModule, defineApp, defineModule, type Translate } from "@koklo/kit";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kokloWindowKey } from "../state/koklo-window.ts";
import type { KeyValueStorage } from "../state/placement-storage.ts";
import { Shell, type ShellProps } from "./shell.tsx";

const screenOf = (text: string) => () => Promise.resolve({ default: () => <p>{text}</p> });

const idea: AnyModule = defineModule({
  id: "idea",
  name: "idea",
  color: "#2563eb",
  spaces: ["product"],
  permissions: ["idea.read"],
  operations: [],
  apps: [
    defineApp({
      id: "idea",
      title: "idea.app.title",
      icon: "lightbulb",
      permission: "idea.read",
      routes: [{ path: "/", load: screenOf("idea screen") }],
      sidebar: [],
      desktop: { page: "journey", order: 1 },
    }),
  ],
});

const CONVERSATION = "hello";
const translate: Translate = (key) => (typeof key === "string" ? key : key.key);

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

function renderShell(storage: KeyValueStorage, overrides: Partial<ShellProps> = {}) {
  return render(
    <Shell
      locale="en"
      modules={[idea]}
      translate={translate}
      personId="awa"
      storage={storage}
      settingsApp="settings"
      windows={{}}
      onWindowsChange={() => undefined}
      koklo={<p data-testid="conversation">{CONVERSATION}</p>}
      {...overrides}
    />,
  );
}

const panel = () => screen.getByRole("complementary", { name: "Koklo" });
const openKoklo = () =>
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "Dock" })).getByRole("button", { name: "Koklo" }),
  );
const toSmall = () =>
  fireEvent.click(within(panel()).getByRole("button", { name: "Small window" }));
const grip = () => within(panel()).getByRole("button", { name: "Move the window" });

/** jsdom has no layout: the window is given the rectangle the board shows at the bottom end. */
function fakeRect(element: HTMLElement) {
  const rect = { left: 616, top: 188, width: 360, height: 460, right: 976, bottom: 648 };
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    ...rect,
    x: rect.left,
    y: rect.top,
    toJSON: () => rect,
  });
}

beforeEach(() => {
  window.innerWidth = 1024;
  window.innerHeight = 768;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Koklo's small window (KO-207)", () => {
  it("turns the panel into a small window, with the same conversation", () => {
    renderShell(memoryStorage());
    openKoklo();
    const conversation = screen.getByTestId("conversation");
    expect(panel().dataset.corner).toBeUndefined();
    toSmall();
    expect(panel().dataset.corner).toBe("bottom-end");
    // The very same element: the conversation was not rebuilt.
    expect(screen.getByTestId("conversation")).toBe(conversation);
    expect(within(panel()).queryByRole("button", { name: "Koklo in full screen" })).toBeNull();
    fireEvent.click(within(panel()).getByRole("button", { name: "Back to the panel" }));
    expect(panel().dataset.corner).toBeUndefined();
    expect(screen.getByTestId("conversation")).toBe(conversation);
  });

  it("snaps to the nearest corner when the pointer lets go, and remembers it", () => {
    const storage = memoryStorage();
    renderShell(storage);
    openKoklo();
    toSmall();
    fakeRect(panel());
    fireEvent.pointerDown(grip(), {
      button: 0,
      clientX: 800,
      clientY: 200,
      pointerId: 1,
      isPrimary: true,
    });
    fireEvent.pointerMove(grip(), { clientX: 300, clientY: 100, pointerId: 1, isPrimary: true });
    // While dragging the window follows the pointer, kept inside the viewport.
    expect(panel().style.translate).toBe("-500px -100px");
    fireEvent.pointerUp(grip(), { clientX: 100, clientY: 20, pointerId: 1, isPrimary: true });
    expect(panel().dataset.corner).toBe("top-start");
    expect(panel().style.translate).toBe("");
    expect(JSON.parse(storage.values.get(kokloWindowKey("awa")) ?? "")).toEqual({
      mode: "small",
      corner: { block: "top", inline: "start" },
    });
  });

  it("never leaves the viewport while it is dragged", () => {
    renderShell(memoryStorage());
    openKoklo();
    toSmall();
    fakeRect(panel());
    fireEvent.pointerDown(grip(), {
      button: 0,
      clientX: 800,
      clientY: 300,
      pointerId: 1,
      isPrimary: true,
    });
    fireEvent.pointerMove(grip(), { clientX: 5000, clientY: -5000, pointerId: 1, isPrimary: true });
    expect(panel().style.translate).toBe("48px -188px");
  });

  it("moves with the arrow keys, one corner at a time, and says where it went", () => {
    renderShell(memoryStorage());
    openKoklo();
    toSmall();
    grip().focus();
    fireEvent.keyDown(grip(), { key: "ArrowLeft" });
    expect(panel().dataset.corner).toBe("bottom-start");
    fireEvent.keyDown(grip(), { key: "ArrowUp" });
    expect(panel().dataset.corner).toBe("top-start");
    fireEvent.keyDown(grip(), { key: "ArrowLeft" });
    expect(panel().dataset.corner).toBe("top-start");
    fireEvent.keyDown(grip(), { key: "ArrowRight" });
    expect(panel().dataset.corner).toBe("top-end");
    fireEvent.keyDown(grip(), { key: "ArrowDown" });
    expect(panel().dataset.corner).toBe("bottom-end");
    expect(document.activeElement).toBe(grip());
  });

  it("comes back at the top left after a reload", () => {
    const storage = memoryStorage();
    const first = renderShell(storage);
    openKoklo();
    toSmall();
    fireEvent.keyDown(grip(), { key: "ArrowLeft" });
    fireEvent.keyDown(grip(), { key: "ArrowUp" });
    expect(panel().dataset.corner).toBe("top-start");
    first.unmount();

    renderShell(storage);
    openKoklo();
    expect(panel().dataset.corner).toBe("top-start");
    expect(panel().className).toContain("is-small");
  });

  it("keeps each person's window apart, and ignores a broken entry", () => {
    const storage = memoryStorage({ [kokloWindowKey("awa")]: "{not json" });
    renderShell(storage);
    openKoklo();
    expect(panel().dataset.corner).toBeUndefined();
    toSmall();
    expect(panel().dataset.corner).toBe("bottom-end");
    expect(storage.values.has(kokloWindowKey("moussa"))).toBe(false);
  });

  it("follows the reading direction: the start corner is on the right in Arabic", () => {
    renderShell(memoryStorage(), { locale: "ar" });
    openKoklo();
    toSmall();
    fakeRect(panel());
    fireEvent.pointerDown(grip(), {
      button: 0,
      clientX: 800,
      clientY: 300,
      pointerId: 1,
      isPrimary: true,
    });
    fireEvent.pointerMove(grip(), { clientX: 900, clientY: 100, pointerId: 1, isPrimary: true });
    fireEvent.pointerUp(grip(), { clientX: 900, clientY: 20, pointerId: 1, isPrimary: true });
    expect(panel().dataset.corner).toBe("top-start");
  });
});

const down = { button: 0, clientX: 800, clientY: 300, pointerId: 1, isPrimary: true };
const storedWindow = (storage: ReturnType<typeof memoryStorage>) =>
  storage.values.get(kokloWindowKey("awa"));

describe("Koklo's small window, review fixes (KO-209)", () => {
  it("reads the shape KO-207 stored: a small window stays small", () => {
    const storage = memoryStorage({
      [kokloWindowKey("awa")]: JSON.stringify({
        small: true,
        corner: { block: "top", inline: "end" },
      }),
    });
    renderShell(storage);
    openKoklo();
    expect(panel().dataset.corner).toBe("top-end");
    expect(panel().className).toContain("is-small");
  });

  it("treats a press that barely moves as a click: nothing moves, nothing is saved", () => {
    const storage = memoryStorage();
    renderShell(storage);
    openKoklo();
    toSmall();
    const saved = storedWindow(storage);
    fakeRect(panel());
    fireEvent.pointerDown(grip(), down);
    fireEvent.pointerMove(grip(), { clientX: 802, clientY: 301, pointerId: 1, isPrimary: true });
    expect(panel().style.translate).toBe("");
    fireEvent.pointerUp(grip(), { clientX: 802, clientY: 301, pointerId: 1, isPrimary: true });
    expect(storedWindow(storage)).toBe(saved);
  });

  it("neither saves nor announces a drop on the corner it already stands in", () => {
    const storage = memoryStorage();
    renderShell(storage);
    openKoklo();
    toSmall();
    const saved = storedWindow(storage);
    fakeRect(panel());
    fireEvent.pointerDown(grip(), down);
    fireEvent.pointerMove(grip(), { clientX: 780, clientY: 290, pointerId: 1, isPrimary: true });
    expect(panel().style.translate).toBe("-20px -10px");
    fireEvent.pointerUp(grip(), { clientX: 780, clientY: 290, pointerId: 1, isPrimary: true });
    expect(panel().dataset.corner).toBe("bottom-end");
    expect(panel().style.translate).toBe("");
    expect(storedWindow(storage)).toBe(saved);
    expect(screen.queryByText(/Koklo moved to/)).toBeNull();
  });

  it("ignores another pointer, a secondary pointer, and drops the drag when the capture is lost", () => {
    renderShell(memoryStorage());
    openKoklo();
    toSmall();
    fakeRect(panel());
    fireEvent.pointerDown(grip(), { ...down, isPrimary: false });
    fireEvent.pointerMove(grip(), { clientX: 300, clientY: 100, pointerId: 1, isPrimary: false });
    expect(panel().style.translate).toBe("");

    fireEvent.pointerDown(grip(), down);
    fireEvent.pointerMove(grip(), { clientX: 300, clientY: 100, pointerId: 2, isPrimary: true });
    expect(panel().style.translate).toBe("");
    fireEvent.pointerMove(grip(), { clientX: 300, clientY: 100, pointerId: 1, isPrimary: true });
    expect(panel().style.translate).not.toBe("");
    fireEvent.pointerUp(grip(), { clientX: 10, clientY: 10, pointerId: 2, isPrimary: true });
    expect(panel().style.translate).not.toBe("");
    fireEvent.lostPointerCapture(grip(), { pointerId: 1 });
    expect(panel().style.translate).toBe("");
    expect(panel().dataset.corner).toBe("bottom-end");
  });

  it("goes to the next corner when the grip is activated, for a screen reader", () => {
    const storage = memoryStorage();
    renderShell(storage);
    openKoklo();
    toSmall();
    const corners: (string | undefined)[] = [];
    for (let i = 0; i < 4; i++) {
      fireEvent.click(grip());
      corners.push(panel().dataset.corner);
    }
    expect(corners).toEqual(["bottom-start", "top-start", "top-end", "bottom-end"]);
    expect(screen.getByText("Koklo moved to the bottom right")).toBeTruthy();
  });

  it("leaves the corner alone on a mouse click on the grip: only keyboard and assistive clicks cycle it", () => {
    renderShell(memoryStorage());
    openKoklo();
    toSmall();
    fireEvent.click(grip(), { detail: 1 });
    expect(panel().dataset.corner).toBe("bottom-end");
  });

  it("plays its entrance once: a drop does not play it again", () => {
    renderShell(memoryStorage());
    openKoklo();
    toSmall();
    expect(panel().className).toContain("is-entering");
    // jsdom has no CSS animation: React listens to the prefixed event name there, and to the plain one elsewhere.
    for (const name of ["animationend", "webkitAnimationEnd"])
      fireEvent(panel(), new Event(name, { bubbles: true }));
    expect(panel().className).not.toContain("is-entering");
    fakeRect(panel());
    fireEvent.pointerDown(grip(), down);
    fireEvent.pointerMove(grip(), { clientX: 100, clientY: 100, pointerId: 1, isPrimary: true });
    expect(panel().style.animation).toBe("");
    fireEvent.pointerUp(grip(), { clientX: 100, clientY: 100, pointerId: 1, isPrimary: true });
    expect(panel().className).not.toContain("is-entering");
  });
});
