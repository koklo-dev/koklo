// @vitest-environment jsdom
import { type AnyModule, defineApp, defineModule } from "@koklo/kit";
import type { WindowsParams } from "@koklo/shell";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useDropStrayPage } from "./stray-page.ts";

const app = (id: string, pathInUrl: boolean): AnyModule =>
  defineModule({
    id,
    name: id,
    color: "#2563eb",
    spaces: ["product"],
    permissions: [`${id}.read`],
    operations: [],
    apps: [
      defineApp({
        id,
        title: `${id}.title`,
        icon: "folder",
        permission: `${id}.read`,
        ...(pathInUrl ? { pathInUrl } : {}),
        routes: [{ path: "/", load: () => Promise.resolve({ default: () => null }) }],
        sidebar: [],
        desktop: { page: "journey" },
      }),
    ],
  });
const modules = [app("plain", false), app("spec", true)];

const dropped = (windows: WindowsParams, ready = true) => {
  const drop = vi.fn();
  renderHook(() => useDropStrayPage(windows, modules, ready, drop));
  return drop.mock.calls.length > 0;
};

describe("`at` in the address when no window keeps its page there (KO-404)", () => {
  it("is removed", () => {
    expect(dropped({ at: "/x" })).toBe(true);
    expect(dropped({ w: "plain", f: "plain", at: "/x" })).toBe(true);
    expect(dropped({ w: "gone", f: "gone", at: "/x" })).toBe(true);
  });

  it("stays for the window in front that keeps its page, or while the modules load", () => {
    expect(dropped({ w: "plain,spec", f: "spec", at: "/x" })).toBe(false);
    expect(dropped({ w: "spec", at: "/x" })).toBe(false);
    expect(dropped({ at: "/x" }, false)).toBe(false);
  });
});
