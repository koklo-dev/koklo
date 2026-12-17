import {
  defineModule,
  defineOperation,
  defineTable,
  KitManifestError,
  tablePrivacy,
  text,
  z,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import type { ApiDeps } from "../src/deps.ts";
import { installedModules, loadModules } from "../src/modules.ts";
import { temporaryModules } from "../src/operations/temporary-modules.ts";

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

describe("API startup refuses a module that holds person data without privacy handlers (KO-027)", () => {
  const items = defineTable("notes_items", { title: text(), userId: text().optional() });
  const notes = (withPrivacy: boolean) =>
    defineModule({
      ...moduleOf("notes", "notes.list"),
      tables: [items],
      migrations: new URL("./notes-migrations/", import.meta.url),
      ...(withPrivacy ? { privacy: tablePrivacy([items]) } : {}),
    });

  it("refuses it and names the module and the table", () => {
    expect(() => loadModules([notes(false)])).toThrow(KitManifestError);
    expect(() => loadModules([notes(false)])).toThrow(
      "Module notes has no privacy handler, but its table notes_items holds person data (user_id)",
    );
  });

  it("starts once the module says how it exports and erases that data", () => {
    expect(loadModules([notes(true)]).modules.map((module) => module.id)).toEqual(["notes"]);
  });
});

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

describe("the temporary modules (KO-019)", () => {
  it("pass the Kit's manifest rules, with permissions of their own module", () => {
    const modules = temporaryModules({ api: {} as ApiDeps, authSecret: "unused" });
    const validated = loadModules(modules);
    expect(validated.modules.map((module) => module.id)).toEqual(["functional", "settings"]);
    for (const operation of validated.operations) {
      const module = operation.id.slice(0, operation.id.indexOf("."));
      // The AI keys have a permission of their own, `settings.manage` (KO-104).
      expect([`${module}.${operation.effect}`, `${module}.manage`], operation.id).toContain(
        operation.permission,
      );
    }
  });
});
