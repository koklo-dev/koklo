import { describe, expect, it } from "vitest";
import {
  coreOperationSpecs,
  coreOperationsContract,
  ORGANIZATION_EXPORT_PERMISSION,
  ORGANIZATION_MANAGE_PERMISSION,
  PROJECT_MANAGE_PERMISSION,
  PROJECT_READ_PERMISSION,
  PROJECT_WRITE_PERMISSION,
  SELF_PERMISSION,
  TEAM_MEMBERS_PERMISSION,
  TEAM_READ_PERMISSION,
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

  it("are personal operations, except the organization's defaults, projects and what a project holds", () => {
    const {
      organizationSetDefaults,
      organizationExport,
      activityList,
      projectsCreate,
      syncStatus,
      syncRetry,
      conflictsList,
      conflictsResolve,
      teamSetActiveOrganization,
      agentMonthlyUsage,
      teamSummary,
      ...personal
    } = coreOperationSpecs;
    for (const spec of Object.values(personal)) {
      expect(spec.permission).toBe(SELF_PERMISSION);
    }
    expect(organizationSetDefaults.permission).toBe(ORGANIZATION_MANAGE_PERMISSION);
    // Who is in the organization is for the agency's roles, never the client side (KO-105).
    expect(teamSummary.permission).toBe(TEAM_MEMBERS_PERMISSION);
    // GDPR (KO-027): the organization's export is its Owner's; a person exports and erases her own account.
    expect(organizationExport.permission).toBe(ORGANIZATION_EXPORT_PERMISSION);
    expect(coreOperationSpecs.accountErase.effect).toBe("irreversible");
    // Whoever may read the project reads its log (KO-024).
    expect(activityList.permission).toBe(PROJECT_READ_PERMISSION);
    expect(activityList.effect).toBe("read");
    // KO-019: reading a project's sync and conflicts follows `project.read`, acting on them `project.write`.
    expect([syncStatus.permission, conflictsList.permission]).toEqual([
      PROJECT_READ_PERMISSION,
      PROJECT_READ_PERMISSION,
    ]);
    expect([syncRetry.permission, conflictsResolve.permission]).toEqual([
      PROJECT_WRITE_PERMISSION,
      PROJECT_WRITE_PERMISSION,
    ]);
    expect(projectsCreate.permission).toBe(PROJECT_MANAGE_PERMISSION);
    // KO-102: picking among her organizations is for every member, checked on the organization picked.
    expect(teamSetActiveOrganization.permission).toBe(TEAM_READ_PERMISSION);
    expect(teamSetActiveOrganization.effect).toBe("write");
    // KO-105: what Koklo used this month is for who manages the organization; the team summary is for the team,
    // checked inside the operation (a client or a business person is refused), and both only read.
    expect(agentMonthlyUsage.permission).toBe(ORGANIZATION_MANAGE_PERMISSION);
    expect([agentMonthlyUsage.effect, coreOperationSpecs.teamSummary.effect]).toEqual([
      "read",
      "read",
    ]);
  });

  it("take no argument for who is signed in and the project list", () => {
    expect(coreOperationSpecs.meGet.input.parse(undefined)).toEqual({});
    expect(coreOperationSpecs.projectsList.input.parse(undefined)).toEqual({});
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
