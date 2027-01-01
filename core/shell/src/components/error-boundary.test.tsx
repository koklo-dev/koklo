import { type AnyModule, defineApp, defineModule, defineWidget, type Translate } from "@koklo/kit";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WindowsParams } from "../state/window-state.ts";
import { Shell, type ShellProps } from "./shell.tsx";

const TEXTS: Record<string, string> = {
  "board.app.title": "Board",
  "board.widget.broken": "Broken widget",
  "board.widget.fine": "Fine widget",
  "board.widget.empty": "Nothing yet",
};
const translate: Translate = (key) => (typeof key === "string" ? (TEXTS[key] ?? key) : key.key);

/** Throws while it renders until `healed` is set: a community app with a bug, then fixed. */
const failing = { healed: false, stale: false };
function Broken({ text, healed }: { text: string; healed?: boolean }) {
  // What the browser throws when a page opened before a deployment imports a file of the old build.
  if (failing.stale) {
    throw new TypeError(
      "Failed to fetch dynamically imported module: https://koklo.test/assets/board-old.js",
    );
  }
  if (!healed && !failing.healed) throw new Error("bug in a community app");
  return <p>{text}</p>;
}

const widget = (id: string, title: string, component: () => React.ReactNode) =>
  defineWidget({
    id,
    title,
    sizes: ["medium"],
    permissions: ["board.read"],
    emptyState: { message: "board.widget.empty" },
    load: () => Promise.resolve({ default: component }),
  });

const board: AnyModule = {
  ...defineModule({
    id: "board",
    name: "board",
    color: "#2563eb",
    spaces: ["product"],
    permissions: ["board.read"],
    operations: [],
    apps: [
      defineApp({
        id: "board",
        title: "board.app.title",
        icon: "dashboard",
        permission: "board.read",
        routes: [
          {
            path: "/",
            load: () => Promise.resolve({ default: () => <Broken text="board screen back" /> }),
          },
        ],
        sidebar: [],
        desktop: { page: "journey", order: 1 },
      }),
    ],
  }),
  widgets: [
    widget("broken", "board.widget.broken", () => <Broken text="widget back" />),
    widget("fine", "board.widget.fine", () => <Broken text="fine content" healed />),
  ],
};

function renderShell(overrides: Partial<ShellProps> = {}) {
  const props: ShellProps = {
    locale: "en",
    modules: [board],
    translate,
    personId: "awa",
    storage: null,
    windows: {} satisfies WindowsParams,
    onWindowsChange: () => {},
    ...overrides,
  };
  return render(<Shell {...props} />);
}

const region = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  failing.healed = false;
  failing.stale = false;
  // React reports caught render errors on the console; the boundary adds its own line with the code.
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("one failing app keeps the desktop standing (KO-028)", () => {
  it("shows the error state in the widget that throws, and only there", async () => {
    const onWindowsChange = vi.fn();
    renderShell({ onWindowsChange });
    const broken = region("Broken widget");
    const alert = await within(broken).findByRole("alert");
    expect(alert.textContent).toContain("Broken widget ran into a problem");
    expect(within(alert).getByText(/^Code: [0-9A-F]{4}-[0-9A-F]{4}$/)).toBeTruthy();
    expect(await within(region("Fine widget")).findByText("fine content")).toBeTruthy();
    expect(within(region("Fine widget")).queryByRole("alert")).toBeNull();
    // The rest of the desktop still answers: its app tile opens.
    const desktop = screen.getByRole("main");
    fireEvent.click(within(desktop).getByRole("button", { name: "Board" }));
    expect(onWindowsChange).toHaveBeenCalledWith(expect.objectContaining({ f: "board" }));
    expect(console.error).toHaveBeenCalledWith(
      expect.stringMatching(
        /^\[koklo\] widget board\.broken failed, code [0-9A-F]{4}-[0-9A-F]{4}$/,
      ),
      expect.any(Error),
      expect.anything(),
    );

    failing.healed = true;
    fireEvent.click(within(broken).getByRole("button", { name: "Reload" }));
    expect(await within(broken).findByText("widget back")).toBeTruthy();
    expect(within(broken).queryByRole("alert")).toBeNull();
  });

  it("shows the error state with Reload the app in the window whose screen throws", async () => {
    renderShell({ windows: { w: "board", f: "board" }, locale: "fr" });
    const window = await screen.findByRole("region", { name: "Board" });
    const alert = await within(window).findByRole("alert");
    expect(
      within(alert).getByRole("heading", { name: "Board a rencontré un problème" }),
    ).toBeTruthy();
    expect(within(alert).getByText(/^Code : [0-9A-F]{4}-[0-9A-F]{4}$/)).toBeTruthy();
    // The window's own controls still work around the failed screen.
    expect(within(window).getByRole("button", { name: "Fermer" })).toBeTruthy();

    failing.healed = true;
    await act(async () => {
      fireEvent.click(within(alert).getByRole("button", { name: "Recharger l’app" }));
    });
    expect(await within(window).findByText("board screen back")).toBeTruthy();
  });
});

describe("a deployment since the page was opened", () => {
  it("offers to reload the page, not the app, when a file of the old build is gone", async () => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload });
    failing.stale = true;
    renderShell({ windows: { w: "board", f: "board" }, locale: "fr" });
    const window_ = await screen.findByRole("region", { name: "Board" });
    const alert = await within(window_).findByRole("alert");
    expect(within(alert).getByRole("heading", { name: "Koklo a été mis à jour" })).toBeTruthy();
    expect(alert.textContent).toContain("ouvrir Board dans la nouvelle version");
    expect(within(alert).queryByText(/^Code/)).toBeNull();
    expect(within(alert).queryByRole("button", { name: "Recharger l’app" })).toBeNull();

    fireEvent.click(within(alert).getByRole("button", { name: "Recharger la page" }));
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe("connection lost (KO-028)", () => {
  it("shows the banner while the host says the API is lost, and says it", () => {
    const view = renderShell({ connection: "lost" });
    expect(screen.getByText("Connection lost, trying again…")).toBeTruthy();
    expect(screen.getByText("What you are typing is kept.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Connection lost, trying again…");

    view.rerender(
      <Shell
        locale="en"
        modules={[board]}
        translate={translate}
        personId="awa"
        storage={null}
        windows={{}}
        onWindowsChange={() => {}}
        connection="online"
      />,
    );
    expect(screen.queryByText("Connection lost, trying again…")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Connection restored.");
  });
});
