import { describe, expect, it } from "vitest";
import {
  coreOperationSpecs,
  coreOperationsContract,
  SELF_PERMISSION,
} from "../src/core-operations.ts";
import { operationRoute } from "../src/operations.ts";

describe("core operations (KO-011)", () => {
  it("keys the screen contract exactly like the operations' routes", () => {
    const routes = Object.values(coreOperationSpecs).map((spec) => operationRoute(spec.id));
    const contract = coreOperationsContract as Record<string, Record<string, unknown>>;
    expect(routes.map(({ module, name }) => `${module}/${name}`).sort()).toEqual(
      Object.entries(contract)
        .flatMap(([module, operations]) =>
          Object.keys(operations).map((name) => `${module}/${name}`),
        )
        .sort(),
    );
  });

  it("are all personal operations", () => {
    for (const spec of Object.values(coreOperationSpecs)) {
      expect(spec.permission).toBe(SELF_PERMISSION);
    }
  });
});
