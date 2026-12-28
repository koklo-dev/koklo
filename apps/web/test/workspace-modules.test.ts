import { defineApp, defineModule, defineWidget } from "@koklo/kit";
import { desktopCatalog } from "@koklo/shell";
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectModules } from "../src/os/web-modules.ts";
import {
  enabledWorkspaceModules,
  loadWorkspaceModules,
  NO_WORKSPACE_MODULES,
  publishWorkspaceModules,
  workspaceModulesOf,
} from "../src/os/workspace-modules.ts";

const screen = () => Promise.resolve({ default: () => null });

/** What `modules/notes/koklo.module.ts` exports once `pnpm koklo new module notes` made it. */
const notesFile = {
  notes: defineModule({
    id: "notes",
    name: "Notes",
    color: "#0f766e",
    spaces: ["product"],
    permissions: ["notes.read"],
    operations: [],
    apps: [
      defineApp({
        id: "notes",
        title: "notes.app.title",
        icon: "widgets",
        permission: "notes.read",
        routes: [{ path: "/", load: screen }],
        sidebar: [{ id: "home", label: "notes.sidebar.home", icon: "home", route: "/" }],
        desktop: { page: "more" },
      }),
    ],
    widgets: [
      defineWidget({
        id: "notes",
        title: "notes.widget.title",
        sizes: ["medium"],
        permissions: ["notes.read"],
        emptyState: { message: "notes.widget.empty" },
        desktop: { page: "more" },
        load: screen,
      }),
    ],
  }),
  notesMessages: { notes_app_title: () => "Notes" },
};

describe("the repository's modules on the desktop in development (KO-015)", () => {
  it("takes each module file's modules and catalogs, in the order of their paths", () => {
    const found = workspaceModulesOf({
      "../../../../modules/notes/koklo.module.ts": notesFile,
      "../../../../modules/example/koklo.module.ts": {
        example: { ...notesFile.notes, id: "example", apps: [], widgets: [] },
        exampleMessages: {},
        EXAMPLE_LIMIT: 3,
      },
    });
    expect(found.modules.map((module) => module.id)).toEqual(["example", "notes"]);
    expect(found.catalogs).toEqual([{}, notesFile.notesMessages]);
  });

  it("puts a new module's tile and widget on the desktop, with nothing registered", () => {
    const { modules } = workspaceModulesOf({ "modules/notes/koklo.module.ts": notesFile });
    const catalog = desktopCatalog([...projectModules, ...modules]);
    const more = catalog.pages.find((page) => page.page === "more");
    expect(more?.apps.map((app) => app.key)).toContain("notes");
    expect(more?.widgets.map((widget) => widget.key)).toEqual(["notes.notes"]);
  });

  it("loads none in tests and production builds", async () => {
    expect(await loadWorkspaceModules()).toBe(NO_WORKSPACE_MODULES);
  });
});

describe("preview modules on the desktop (KO-401)", () => {
  const module = (id: string) =>
    defineModule({
      id,
      name: id,
      color: "#3b82f6",
      spaces: ["product"],
      permissions: [],
      operations: [],
    });
  const found = { modules: [module("idea"), module("framing")], catalogs: [] };
  const ids = (modules: { modules: readonly { id: string }[] }) =>
    modules.modules.map((each) => each.id);

  it("shows one only when the server lists it", async () => {
    expect(ids(await enabledWorkspaceModules(found, async () => []))).toEqual(["idea"]);
    expect(ids(await enabledWorkspaceModules(found, async () => ["framing"]))).toEqual([
      "idea",
      "framing",
    ]);
  });

  it("hides it when the server cannot say, and asks nothing when there is none", async () => {
    const down = async () => {
      throw new Error("offline");
    };
    expect(ids(await enabledWorkspaceModules(found, down))).toEqual(["idea"]);
    const none = { modules: [module("idea")], catalogs: [] };
    expect(await enabledWorkspaceModules(none, down)).toBe(none);
  });

  it("does not hold the other modules back while the server answers", async () => {
    let answer = (_preview: readonly string[]) => {};
    const published: string[][] = [];
    const done = publishWorkspaceModules(
      Promise.resolve(found),
      (modules) => published.push(ids(modules)),
      () => new Promise((resolve) => (answer = resolve)),
    );
    await vi.waitFor(() => expect(published).toEqual([["idea"]]));
    answer(["framing"]);
    await done;
    expect(published).toEqual([["idea"], ["idea", "framing"]]);
  });
});

describe("the server's configuration", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is asked once and shared, and asked again after a failure", async () => {
    vi.resetModules();
    const { fetchServerConfig } = await import("../src/lib/auth.ts");
    const request = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValue(Response.json({ previewModules: ["framing"] }));
    vi.stubGlobal("fetch", request);
    await expect(fetchServerConfig()).rejects.toThrow("503");
    const [first, second] = await Promise.all([fetchServerConfig(), fetchServerConfig()]);
    await fetchServerConfig();
    expect(first).toBe(second);
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe("the Framing folder in the built app (KO-402)", () => {
  it("has no tile unless the instance lists framing", async () => {
    vi.stubEnv("MODE", "production");
    const found = await loadWorkspaceModules();
    vi.unstubAllEnvs();
    expect(found.modules.map((module) => module.id)).toContain("framing");
    const tiles = async (preview: string[]) => {
      const { modules } = await enabledWorkspaceModules(found, async () => preview);
      return desktopCatalog([...projectModules, ...modules]).apps.map((app) => app.key);
    };
    expect((await tiles([])).filter((key) => key.startsWith("framing"))).toEqual([]);
    expect(await tiles(["framing"])).toContain("framing");
  }, 30_000);
});
