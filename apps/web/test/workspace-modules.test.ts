import { defineApp, defineModule, defineWidget } from "@koklo/kit";
import { desktopCatalog } from "@koklo/shell";
import { describe, expect, it } from "vitest";
import { projectModules } from "../src/os/web-modules.ts";
import {
  loadWorkspaceModules,
  NO_WORKSPACE_MODULES,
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
