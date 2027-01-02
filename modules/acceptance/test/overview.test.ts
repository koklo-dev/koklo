import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { acceptanceCampaigns } from "../src/db/tables.ts";
import { readOverview } from "../src/operations/overview.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

/** Board FinRecette's campaign: R-1 on the test environment, commit a3f9c21, 25 Feb to 3 Mar. */
const R1 = {
  id: "c1",
  projectId: PROJECT,
  version: "0.1.0",
  number: 1,
  state: "open",
  environmentName: "l’environnement de recette",
  environmentUrl: "https://recette.portail.fr",
  environmentNote: "",
  repository: "atelier-lumiere/portail",
  commit: "a3f9c21d0e",
  startsOn: "2027-02-25",
  endsOn: "2027-03-03",
  groups: [
    { id: "prestations", title: "Prestations", description: "" },
    { id: "rappels", title: "Rappels", description: "" },
  ],
};

function contextOf(
  options: {
    versions?: { number: string; state: string }[];
    tickets?: { total: number; done: number };
    campaigns?: unknown[];
    permissions?: string[];
  } = {},
) {
  const permissions = new Set(options.permissions ?? ["acceptance.read", "acceptance.manage"]);
  const call = vi.fn(async (operation: string) => {
    if (operation === "versions.list") {
      return {
        versions: options.versions ?? [
          { number: "0.1.0", state: "construction" },
          { number: "0.2.0", state: "framing" },
        ],
      };
    }
    if (operation === "tickets.overview") {
      return { tickets: options.tickets ?? { total: 14, done: 14 } };
    }
    throw new Error(`Unexpected ${operation}`);
  });
  const select = vi.fn(async (table: unknown) => {
    if (table === acceptanceCampaigns) return options.campaigns ?? [];
    throw new Error("Unexpected table");
  });
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: "awa" },
    can: async (permission: string) => permissions.has(permission),
    call,
    db: { select },
  } as unknown as OperationContext;
  return { ctx, call, select };
}

describe("acceptance.overview (KO-1001)", () => {
  it("follows v0.1.0, built, with no campaign yet: the window opens on the proposal", async () => {
    const { ctx, call, select } = contextOf();
    const out = await runOperation(readOverview, { projectId: PROJECT, versionId: "v0.2.0" }, ctx);
    expect(out).toEqual({
      version: { number: "0.1.0", state: "construction" },
      tickets: { total: 14, done: 14 },
      built: true,
      proposal: null,
      campaign: null,
      groups: [],
      returns: { open: 0 },
      report: "not_ready",
      canManage: true,
    });
    expect(call).toHaveBeenCalledWith("tickets.overview", {
      projectId: PROJECT,
      versionId: "0.1.0",
    });
    expect(select).toHaveBeenCalledWith(acceptanceCampaigns, {
      where: { projectId: PROJECT, version: "0.1.0" },
      orderBy: [{ column: "number", direction: "desc" }],
      limit: 1,
    });
  });

  it("says the version is not built while tickets are open, and that a Designer reads only", async () => {
    const { ctx } = contextOf({
      tickets: { total: 14, done: 11 },
      permissions: ["acceptance.read"],
    });
    const out = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(out.built).toBe(false);
    expect(out.tickets).toEqual({ total: 14, done: 11 });
    expect(out.canManage).toBe(false);
  });

  it("gives nothing before the client signed any version", async () => {
    const { ctx, call } = contextOf({ versions: [{ number: "0.1.0", state: "framing" }] });
    const out = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(out.version).toBeNull();
    expect(out.campaign).toBeNull();
    expect(call).not.toHaveBeenCalledWith("tickets.overview", expect.anything());
  });

  it("gives the campaign R-1 with its environment, commit, days and groups (board FinRecette)", async () => {
    const { ctx } = contextOf({
      versions: [{ number: "0.1.0", state: "acceptance" }],
      campaigns: [R1],
    });
    const out = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(out.campaign).toEqual({
      key: "R-1",
      number: 1,
      state: "open",
      startsOn: "2027-02-25",
      endsOn: "2027-03-03",
      environment: { name: "l’environnement de recette", url: "https://recette.portail.fr" },
      repository: "atelier-lumiere/portail",
      commit: "a3f9c21d0e",
    });
    expect(out.groups.map((group) => [group.title, group.passed, group.total])).toEqual([
      ["Prestations", 0, 0],
      ["Rappels", 0, 0],
    ]);
  });
});
