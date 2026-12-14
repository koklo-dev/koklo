import { describe, expect, it } from "vitest";
import {
  coreOperationSpecs,
  coreOperationsContract,
  ORGANIZATION_MANAGE_PERMISSION,
  PROJECT_READ_PERMISSION,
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

  it("are personal operations, except the organization's defaults and a project's log", () => {
    const { organizationSetDefaults, activityList, ...personal } = coreOperationSpecs;
    for (const spec of Object.values(personal)) {
      expect(spec.permission).toBe(SELF_PERMISSION);
    }
    expect(organizationSetDefaults.permission).toBe(ORGANIZATION_MANAGE_PERMISSION);
    // Whoever may read the project reads its log (KO-024).
    expect(activityList.permission).toBe(PROJECT_READ_PERMISSION);
    expect(activityList.effect).toBe("read");
  });

  it("refuses a time zone that does not exist (KO-022)", () => {
    const input = coreOperationSpecs.accountSetPreferences.input;
    expect(input.safeParse({ locale: "fr-FR", timeZone: "Mars/Olympus" }).success).toBe(false);
    expect(input.parse({ locale: "en-us", timeZone: "America/Toronto" })).toEqual({
      locale: "en-US",
      timeZone: "America/Toronto",
    });
  });
});
