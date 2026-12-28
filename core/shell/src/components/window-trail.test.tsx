import { type AnyModule, defineApp, defineModule, type Translate } from "@koklo/kit";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { matchPath } from "../state/app-routes.ts";
import type { WindowsParams } from "../state/window-state.ts";
import type { AppWindowProps } from "../types.ts";
import { Shell, type ShellProps } from "./shell.tsx";
import { WindowBreadcrumb } from "./window-breadcrumb.tsx";

afterEach(cleanup);

const TRAIL = "Trail";
const NEXT_PAGE = "Next page";
const TYPE = "Type";

/** A screen with two pages, its trail in the title bar. */
function Pages({ path, navigate }: AppWindowProps) {
  return (
    <>
      <WindowBreadcrumb
        label={TRAIL}
        items={[
          { id: "home", label: "Spec", onSelect: () => navigate("/") },
          { id: "page", label: path },
        ]}
      />
      <button type="button" onClick={() => navigate("/list?page=2")}>
        {NEXT_PAGE}
      </button>
      <button type="button" onClick={() => navigate("/list?q=a", { replace: true })}>
        {TYPE}
      </button>
    </>
  );
}

const spec: AnyModule = defineModule({
  id: "spec",
  name: "spec",
  color: "#2563eb",
  spaces: ["product"],
  permissions: ["spec.read"],
  operations: [],
  apps: [
    defineApp({
      id: "spec",
      title: "spec.title",
      icon: "folder",
      permission: "spec.read",
      pathInUrl: true,
      routes: [
        { path: "/", load: () => Promise.resolve({ default: Pages }) },
        { path: "/list", load: () => Promise.resolve({ default: Pages }) },
      ],
      sidebar: [],
      desktop: { page: "journey" },
    }),
  ],
});

const translate: Translate = (key) => String(key);

function renderShell(windows: WindowsParams) {
  let now = windows;
  const onWindowsChange = vi.fn((next: WindowsParams) => {
    now = next;
  });
  const props = (): ShellProps => ({
    locale: "en",
    modules: [spec],
    translate,
    personId: "awa",
    storage: null,
    windows: now,
    onWindowsChange,
  });
  const view = render(<Shell {...props()} />);
  return {
    onWindowsChange,
    back(next: WindowsParams) {
      now = next;
      view.rerender(<Shell {...props()} />);
    },
    update: () => view.rerender(<Shell {...props()} />),
  };
}

const trail = () => screen.findByRole("navigation", { name: "Trail" });

describe("a screen's page in the address and its trail in the title bar (KO-404)", () => {
  it("leaves the query to the screen when matching a route", () => {
    expect(matchPath("/group/$group", "/group/a?page=2")).toEqual({ group: "a" });
  });

  it("opens the address's page, writes the next one and follows the back button", async () => {
    const shell = renderShell({ w: "spec", f: "spec", at: "/list?page=3" });
    const nav = await trail();
    expect(within(nav).getByText("/list?page=3")).toBeTruthy();
    expect(nav.closest("header")).toBeTruthy();
    act(() => screen.getByRole("button", { name: "Next page" }).click());
    expect(shell.onWindowsChange).toHaveBeenLastCalledWith({
      w: "spec",
      f: "spec",
      at: "/list?page=2",
    });
    shell.update();
    expect(within(await trail()).getByText("/list?page=2")).toBeTruthy();
    shell.back({ w: "spec", f: "spec" });
    expect(within(await trail()).getByText("/")).toBeTruthy();
  });

  it("asks the host to replace the history entry when the screen says so (KO-406)", async () => {
    const shell = renderShell({ w: "spec", f: "spec" });
    await trail();
    act(() => screen.getByRole("button", { name: "Type" }).click());
    expect(shell.onWindowsChange).toHaveBeenLastCalledWith(
      { w: "spec", f: "spec", at: "/list?q=a" },
      { replace: true },
    );
  });

  it("opens the start page for an address no route matches", async () => {
    for (const at of ["/nowhere?page=2", "/list/%"]) {
      renderShell({ w: "spec", f: "spec", at });
      expect(within(await trail()).getByText("/")).toBeTruthy();
      cleanup();
    }
    expect(matchPath("/group/$group", "/group/%")).toBeUndefined();
  });
});
