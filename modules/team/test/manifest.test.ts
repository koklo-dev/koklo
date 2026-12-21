import { CORE_PERMISSIONS, validateModules } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { team } from "../koklo.module.ts";

describe("team manifest", () => {
  it("is valid and holds no operation: the platform's team.* operations serve the app", () => {
    const validated = validateModules([team], { corePermissions: CORE_PERMISSIONS });
    expect(validated.operations).toEqual([]);
  });

  it("opens on the organization's desktop, for the agency's roles", () => {
    const app = team.apps[0];
    expect(app?.desktop).toMatchObject({ page: "organization" });
    expect(app?.permission).toBe("team.members");
  });
});

describe("team privacy", () => {
  it("holds nothing about a person", async () => {
    const ctx = {} as never;
    const person = { userId: "lea", email: "lea@example.com", name: "Léa" };
    expect(await team.privacy.exportPerson({ person, ctx })).toEqual({});
    await expect(team.privacy.erasePerson({ person, ctx })).resolves.toBeUndefined();
    expect(await team.privacy.exportOrganization({ ctx })).toEqual({});
  });
});
