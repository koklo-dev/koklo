import { CORE_PERMISSIONS, validateModules } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { AGENTS_APP, agents } from "../koklo.module.ts";

describe("agents manifest", () => {
  it("is valid and holds no operation: the platform's agents.* operations serve the app", () => {
    const validated = validateModules([agents], { corePermissions: CORE_PERMISSIONS });
    expect(validated.operations).toEqual([]);
    // Pausing or unplugging any agent is the core's permission, whatever modules are on.
    expect(CORE_PERMISSIONS).toContain("agents.manage");
  });

  it("opens from the Tickets app, for the agency's roles, on the list, an agent's sheet and connecting one", () => {
    const app = agents.apps[0];
    expect(app?.id).toBe(AGENTS_APP);
    expect(app?.desktop).toEqual({ page: "hidden" });
    expect(app?.permission).toBe("team.members");
    expect(app?.routes.map((route) => route.path)).toEqual([
      "/",
      "/agent/$agent",
      "/actions",
      "/actions/person/$person",
      "/rights",
      "/connect",
      "/authorize/$request",
      "/device",
      "/device/$code",
    ]);
  });
});

describe("agents privacy", () => {
  it("holds nothing about a person: an agent is a platform's token", async () => {
    const ctx = {} as never;
    const person = { userId: "lea", email: "lea@example.com", name: "Léa" };
    expect(await agents.privacy.exportPerson({ person, ctx })).toEqual({});
    await expect(agents.privacy.erasePerson({ person, ctx })).resolves.toBeUndefined();
    expect(await agents.privacy.exportOrganization({ ctx })).toEqual({});
  });
});
