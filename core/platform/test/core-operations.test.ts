import { describe, expect, it } from "vitest";
import {
  coreOperationSpecs,
  coreOperationsContract,
  ORGANIZATION_EXPORT_PERMISSION,
  ORGANIZATION_MANAGE_PERMISSION,
  PROJECT_MANAGE_PERMISSION,
  PROJECT_READ_PERMISSION,
  PROJECT_WRITE_PERMISSION,
  PROJECTS_CREATE_PERMISSION,
  SELF_PERMISSION,
  TEAM_MANAGE_PERMISSION,
  TEAM_MEMBERS_PERMISSION,
  TEAM_READ_PERMISSION,
} from "../src/core-operations.ts";
import { operationRoute } from "../src/operations.ts";
import { projectColorOf } from "../src/schemas.ts";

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
      projectsGet,
      projectsUpdate,
      projectsCreationStatus,
      projectsRetryCreation,
      projectsSetContentLanguage,
      projectsPeople,
      projectInfoInviteClient,
      projectInfoCancelClientInvitation,
      projectInfoRemoveClient,
      syncStatus,
      syncRetry,
      conflictsList,
      conflictsResolve,
      teamSetActiveOrganization,
      agentMonthlyUsage,
      teamSummary,
      teamMembers,
      teamRoles,
      teamChangeRole,
      teamRemoveMember,
      teamInvite,
      teamResendInvitation,
      teamCancelInvitation,
      teamProposeInvitations,
      ...personal
    } = coreOperationSpecs;
    for (const spec of Object.values(personal)) {
      expect(spec.permission).toBe(SELF_PERMISSION);
    }
    expect(organizationSetDefaults.permission).toBe(ORGANIZATION_MANAGE_PERMISSION);
    // Who is in the organization is for the agency's roles, never the client side (KO-105).
    expect(teamSummary.permission).toBe(TEAM_MEMBERS_PERMISSION);
    // KO-301: the Team app reads for the agency's roles; changing a role or removing a member is `team.manage`.
    expect([teamMembers.permission, teamRoles.permission]).toEqual([
      TEAM_MEMBERS_PERMISSION,
      TEAM_MEMBERS_PERMISSION,
    ]);
    // Leaving is every agency member's own: `team.removeMember` asks `team.manage` itself for anyone else.
    expect([teamChangeRole.permission, teamRemoveMember.permission]).toEqual([
      TEAM_MANAGE_PERMISSION,
      TEAM_MEMBERS_PERMISSION,
    ]);
    expect([teamMembers.effect, teamRoles.effect, teamChangeRole.effect]).toEqual([
      "read",
      "read",
      "write",
    ]);
    expect(teamRemoveMember.effect).toBe("irreversible");
    // An email that grants access is not undone by the caller (KO-302): an agent asks the person first.
    expect([teamInvite.effect, coreOperationSpecs.teamResendInvitation.effect]).toEqual([
      "irreversible",
      "irreversible",
    ]);
    // GDPR (KO-027): the organization's export is its Owner's; a person exports and erases her own account.
    expect(organizationExport.permission).toBe(ORGANIZATION_EXPORT_PERMISSION);
    expect(coreOperationSpecs.accountErase.effect).toBe("irreversible");
    // Whoever may read the project reads its log (KO-024).
    expect(activityList.permission).toBe(PROJECT_READ_PERMISSION);
    expect(activityList.effect).toBe("read");
    // KO-019: acting on a project's sync and conflicts follows `project.write`; KO-306: reading them is for the
    // agency's own people, since a client holds `project.read` and must not see the repository or the specs' content.
    expect([syncStatus.permission, conflictsList.permission]).toEqual([
      TEAM_MEMBERS_PERMISSION,
      TEAM_MEMBERS_PERMISSION,
    ]);
    expect([syncRetry.permission, conflictsResolve.permission]).toEqual([
      PROJECT_WRITE_PERMISSION,
      PROJECT_WRITE_PERMISSION,
    ]);
    // KO-106: creating a project is its own permission (Owner and Admin); following and mending the creation, and
    // the project's language, is managing it; its people are the agency's to see.
    expect(projectsCreate.permission).toBe(PROJECTS_CREATE_PERMISSION);
    expect(projectsCreate.effect).toBe("write");
    expect([
      projectsCreationStatus.permission,
      projectsRetryCreation.permission,
      projectsSetContentLanguage.permission,
    ]).toEqual([PROJECT_MANAGE_PERMISSION, PROJECT_MANAGE_PERMISSION, PROJECT_MANAGE_PERMISSION]);
    // KO-107: opening a project follows `project.read` (every role that sees it); changing its name and sentence is
    // managing it, like its creation.
    expect([projectsGet.permission, projectsGet.effect]).toEqual([PROJECT_READ_PERMISSION, "read"]);
    expect([projectsUpdate.permission, projectsUpdate.effect]).toEqual([
      PROJECT_MANAGE_PERMISSION,
      "write",
    ]);
    expect([projectsCreationStatus.effect, projectsPeople.effect]).toEqual(["read", "read"]);
    expect(projectsPeople.permission).toBe(TEAM_MEMBERS_PERMISSION);
    // KO-304: inviting a client to a project is managing it, and it sends an email that gives access: irreversible, so
    // an agent asks the person first.
    expect(projectInfoInviteClient.permission).toBe(PROJECT_MANAGE_PERMISSION);
    expect(projectInfoInviteClient.effect).toBe("irreversible");
    // Taking a client off a project, or canceling her invitation, is the same right as inviting her (KO-304).
    expect(projectInfoCancelClientInvitation.permission).toBe(PROJECT_MANAGE_PERMISSION);
    expect(projectInfoRemoveClient.permission).toBe(PROJECT_MANAGE_PERMISSION);
    expect(projectInfoCancelClientInvitation.effect).toBe("write");
    expect(projectInfoRemoveClient.effect).toBe("irreversible");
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

  it("invites a client with a name, an address, an optional company and a role of the client side (KO-304)", () => {
    const input = coreOperationSpecs.projectInfoInviteClient.input;
    const projectId = "0f4d1f0e-6f0e-4f0e-8f0e-0f4d1f0e6f0e";
    expect(
      input.parse({
        projectId,
        name: " Marie \n Lefèvre ",
        email: " Marie@Salon-Lumiere.FR ",
        company: "Salon\n  Lumière",
      }),
    ).toEqual({
      projectId,
      name: "Marie Lefèvre",
      email: "marie@salon-lumiere.fr",
      company: "Salon Lumière",
      role: "client",
    });
    expect(input.parse({ projectId, name: "M", email: "m@x.fr", role: "business" }).role).toBe(
      "business",
    );
    // The roles of the agency are given in the team, never in a project's client side.
    expect(input.safeParse({ projectId, name: "M", email: "m@x.fr", role: "admin" }).success).toBe(
      false,
    );
    expect(input.safeParse({ projectId, name: " ", email: "m@x.fr" }).success).toBe(false);
    expect(input.safeParse({ projectId, name: "M", email: "nope" }).success).toBe(false);
    expect(input.safeParse({ projectId, name: "M", email: "m@x.fr", company: " " }).success).toBe(
      false,
    );
  });

  it("changes a project's name and sentence in one line, and nothing else (KO-107)", () => {
    const input = coreOperationSpecs.projectsUpdate.input;
    const projectId = "0f4d1f0e-6f0e-4f0e-8f0e-0f4d1f0e6f0e";
    expect(
      input.parse({ projectId, name: "  Portail \n de   réservation ", description: "" }),
    ).toEqual({
      projectId,
      name: "Portail de réservation",
      description: null,
    });
    // Absent keeps, null removes.
    expect(input.parse({ projectId, description: null })).toEqual({ projectId, description: null });
    expect(input.safeParse({ projectId }).success).toBe(false);
    expect(input.safeParse({ projectId, name: "   " }).success).toBe(false);
    expect(input.safeParse({ projectId, name: "x".repeat(101) }).success).toBe(false);
    expect(input.safeParse({ projectId, description: "x".repeat(501) }).success).toBe(false);
    expect(input.safeParse({ projectId, name: "no", repoName: "other" }).data).not.toHaveProperty(
      "repoName",
    );
    expect(input.safeParse({ projectId: "nope", name: "a" }).success).toBe(false);
  });

  it("give every project the same colour, never one that changes with its name (KO-107)", () => {
    const id = "0f4d1f0e-6f0e-4f0e-8f0e-0f4d1f0e6f0e";
    expect(projectColorOf(id)).toBe(projectColorOf(id));
    expect(projectColorOf(id)).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(["a", "b", "c", "d", "e", "f", "g"].map(projectColorOf)).size).toBeGreaterThan(
      1,
    );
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

describe("projects.create input (KO-106)", () => {
  const input = coreOperationSpecs.projectsCreate.input;

  it("takes a name alone: Koklo creates the repository, no sentence, no client", () => {
    expect(input.parse({ name: "  Portail de réservation " })).toEqual({
      name: "Portail de réservation",
      description: null,
      client: null,
      repository: { mode: "create", installationId: null },
    });
  });

  it("keeps the sentence and the client, and an empty sentence is none", () => {
    const parsed = input.parse({
      name: "Portail",
      description: " Un portail ",
      client: { name: "Marie Lefèvre", email: "marie@salon-lumiere.fr" },
    });
    expect(parsed.description).toBe("Un portail");
    expect(parsed.client).toEqual({ name: "Marie Lefèvre", email: "marie@salon-lumiere.fr" });
    expect(input.parse({ name: "Portail", description: "   " }).description).toBeNull();
  });

  it("turns every run of whitespace, line breaks included, into one space", () => {
    const parsed = input.parse({
      name: "  Portail\n de\t\u00a0réservation ",
      description: "un\r\n\ndeux   trois\n",
      client: { name: "Marie\nLefèvre", email: "marie@x.fr" },
    });
    expect(parsed.name).toBe("Portail de réservation");
    expect(parsed.description).toBe("un deux trois");
    expect(parsed.client?.name).toBe("Marie Lefèvre");
    // A sentence of blanks is none; a name of blanks is no name.
    expect(input.parse({ name: "A", description: " \n " }).description).toBeNull();
    expect(input.safeParse({ name: " \n " }).success).toBe(false);
  });

  it.each([
    ["an empty name", { name: "  " }],
    ["a name with a control character", { name: "Portail\u0007secret" }],
    ["a name over 100 characters", { name: "x".repeat(101) }],
    ["a sentence over 500 characters", { name: "A", description: "x".repeat(501) }],
    ["a sentence with a control character", { name: "A", description: "un\u0000deux" }],
    ["a client without a valid address", { name: "A", client: { name: "Marie", email: "marie" } }],
    ["a client without a name", { name: "A", client: { name: " ", email: "m@x.fr" } }],
    ["a repository that climbs out of the folder", repo({ repoOwner: "..", repoName: "x" })],
    ["a repository name with a slash", repo({ repoOwner: "acme", repoName: "a/b" })],
    ["a repository name ending in .git", repo({ repoOwner: "acme", repoName: "demo.git" })],
    ["a branch with two dots", repo({ repoOwner: "a", repoName: "b", branch: "x..y" })],
    ["a spec folder that climbs", repo({ repoOwner: "a", repoName: "b", specPath: "../x" })],
    ["an unknown repository mode", { name: "A", repository: { mode: "clone" } }],
  ])("refuses %s", (_, value) => {
    expect(input.safeParse(value).success).toBe(false);
  });

  it("links an existing repository, on `main` and in `spec` unless told otherwise", () => {
    expect(input.parse(repo({ repoOwner: "acme", repoName: "demo" })).repository).toEqual({
      mode: "link",
      installationId: null,
      repoOwnerKind: "organization",
      repoOwner: "acme",
      repoName: "demo",
      branch: "main",
      specPath: "spec",
    });
  });
});

function repo(link: Record<string, unknown>) {
  return { name: "A", repository: { mode: "link", ...link } };
}
