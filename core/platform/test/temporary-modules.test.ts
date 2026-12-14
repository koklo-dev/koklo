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

  it("gives each operation a permission of its own module, read for reads and write for writes", () => {
    const declared: readonly string[] = [...FUNCTIONAL_PERMISSIONS, ...SETTINGS_PERMISSIONS];
    for (const spec of Object.values(temporaryOperationSpecs)) {
      const module = operationRoute(spec.id).module;
      expect(declared, spec.id).toContain(spec.permission);
      expect(spec.permission, spec.id).toBe(`${module}.${spec.effect}`);
    }
  });
});
