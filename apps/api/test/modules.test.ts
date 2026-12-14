import { defineModule, defineOperation, KitManifestError, z } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { installedModules, loadModules } from "../src/modules.ts";

function moduleOf(id: string, operationId: string, requires: string[] = []) {
  return defineModule({
    id,
    name: id,
    color: "#3b82f6",
    spaces: ["product"],
    permissions: [`${id}.read`],
    operations: [
      defineOperation({
        id: operationId,
        summary: "Lists things.",
        permission: `${id}.read`,
        input: z.object({}),
        output: z.array(z.string()),
        effect: "read",
        run: () => Promise.resolve([]),
      }),
    ],
    requires,
  });
}

describe("API startup validates module manifests (KO-002)", () => {
  it("starts with the installed modules", () => {
    expect(loadModules().modules).toHaveLength(installedModules.length);
  });

  it("refuses an operation outside its module", () => {
    expect(() => loadModules([moduleOf("tickets", "foo.bar")])).toThrow(
      "Operation foo.bar must start with tickets.",
    );
  });

  it("refuses a module whose required module is disabled", () => {
    const modules = [
      moduleOf("tickets", "tickets.list", ["versions"]),
      moduleOf("versions", "versions.list"),
    ];
    expect(() => loadModules(modules, ["tickets"])).toThrow(KitManifestError);
    expect(() => loadModules(modules, ["tickets"])).toThrow(
      "Module tickets requires versions, which is disabled.",
    );
    expect(loadModules(modules).operations.map((op) => op.id)).toEqual([
      "tickets.list",
      "versions.list",
    ]);
  });
});
