import { manifestIssues } from "@koklo/kit";
import { desktopCatalog } from "@koklo/shell";
import { describe, expect, it } from "vitest";
import { demoModules } from "../src/dev/shell-demo.ts";
import { accountModules, projectModules } from "../src/os/web-modules.ts";

describe("the web app's screens on the desktop (KO-010)", () => {
  it("are valid modules, placed on the desktop by their manifests", () => {
    const modules = [...projectModules, ...accountModules];
    expect(manifestIssues(modules)).toEqual([]);
    const catalog = desktopCatalog(modules);
    expect(catalog.journey.map((entry) => entry.key)).toEqual(["features"]);
    expect(catalog.pages.map((page) => page.page)).toEqual(["journey", "more"]);
  });

  it("keeps the /dev/shell demo modules valid", () => {
    expect(manifestIssues(demoModules)).toEqual([]);
    expect(desktopCatalog(demoModules).journey).toHaveLength(8);
  });
});
