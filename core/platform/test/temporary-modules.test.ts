import { describe, expect, it } from "vitest";
import { operationRoute } from "../src/operations.ts";
import {
  FUNCTIONAL_PERMISSIONS,
  SETTINGS_PERMISSIONS,
  temporaryModulesContract,
  temporaryOperationSpecs,
} from "../src/temporary-modules.ts";

describe("temporary modules (KO-019)", () => {
  it("keys the screen contract exactly like the operations' routes", () => {
    const routes = Object.values(temporaryOperationSpecs).map((spec) => operationRoute(spec.id));
    const contract = temporaryModulesContract as Record<string, Record<string, unknown>>;
    expect(routes.map(({ module, name }) => `${module}/${name}`).sort()).toEqual(
      Object.entries(contract)
        .flatMap(([module, operations]) =>
          Object.keys(operations).map((name) => `${module}/${name}`),
        )
        .sort(),
    );
  });

  it("gives each operation a permission of its own module: read for reads, write for writes, or manage (the AI keys, KO-104)", () => {
    const declared: readonly string[] = [...FUNCTIONAL_PERMISSIONS, ...SETTINGS_PERMISSIONS];
    for (const spec of Object.values(temporaryOperationSpecs)) {
      const module = operationRoute(spec.id).module;
      expect(declared, spec.id).toContain(spec.permission);
      expect([`${module}.${spec.effect}`, `${module}.manage`], spec.id).toContain(spec.permission);
    }
  });

  it("keeps the AI keys to settings.manage, and the GitHub app to read and write", () => {
    const manage = Object.values(temporaryOperationSpecs)
      .filter((spec) => spec.permission === "settings.manage")
      .map((spec) => spec.id);
    expect(manage).toEqual([
      "settings.listAiKeys",
      "settings.verifyAiKey",
      "settings.setAiKey",
      "settings.removeAiKey",
    ]);
  });
});
