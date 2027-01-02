import { runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import {
  acceptanceCampaigns,
  acceptanceProposals,
  acceptanceScenarios,
  acceptanceTrials,
} from "../src/db/tables.ts";
import { readOverview } from "../src/operations/overview.ts";
import { contextOf as fakeContext, type Options, PROJECT } from "./fake.ts";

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

/** The memory context, with the campaigns (and their checks) seeded. */
function contextOf(options: Options & { campaigns?: Record<string, unknown>[] } = {}) {
  const seed = options.seed ?? new Map();
  if (options.campaigns) seed.set(acceptanceCampaigns, options.campaigns);
  return fakeContext({
    versions: [
      { number: "0.1.0", state: "construction" },
      { number: "0.2.0", state: "framing" },
    ],
    ...options,
    seed,
  });
}

describe("acceptance.overview (KO-1001)", () => {
  it("follows v0.1.0, built, with no campaign yet: the window opens on the proposal", async () => {
    const { ctx, call, db } = contextOf();
    const out = await runOperation(readOverview, { projectId: PROJECT, versionId: "v0.2.0" }, ctx);
    expect(out).toEqual({
      version: { number: "0.1.0", state: "construction" },
      tickets: { total: 14, done: 14 },
      built: true,
      proposal: null,
      campaign: null,
      groups: [],
      totals: { passed: 0, failed: 0, toPlay: 0, total: 0 },
      trials: { toDo: 0, played: 0, total: 0 },
      decide: [],
      allPlayed: false,
      client: null,
      run: null,
      returns: { open: 0, blocking: 0 },
      report: "not_ready",
      canManage: true,
    });
    expect(call).toHaveBeenCalledWith("tickets.overview", {
      projectId: PROJECT,
      versionId: "0.1.0",
    });
    expect(db.select).toHaveBeenCalledWith(acceptanceCampaigns, {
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

  it("counts the proposal waiting: its scenarios and trials", async () => {
    const seed = new Map<unknown, Record<string, unknown>[]>([
      [
        acceptanceProposals,
        [
          {
            id: "p1",
            projectId: PROJECT,
            version: "0.1.0",
            scenarios: 7,
            openedAt: null,
            createdAt: new Date(),
          },
        ],
      ],
      [acceptanceTrials, [{ proposalId: "p1" }, { proposalId: "p1" }, { proposalId: "other" }]],
    ]);
    const { ctx } = contextOf({ seed });
    const out = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(out.proposal).toEqual({ scenarios: 7, trials: 2 });
    expect(out.campaign).toBeNull();
  });

  it("counts each group's checks: the scenarios by the CI or the team, the client's trials", async () => {
    const seed = new Map<unknown, Record<string, unknown>[]>([
      [
        acceptanceScenarios,
        [
          { campaignId: "c1", groupId: "prestations", playedBy: "ci", result: "passed" },
          { campaignId: "c1", groupId: "prestations", playedBy: "team", result: "to_play" },
          { campaignId: "c2", groupId: "prestations", playedBy: "ci", result: "passed" },
        ],
      ],
      [
        acceptanceTrials,
        [
          { campaignId: "c1", groupId: "rappels", state: "works" },
          { campaignId: "c1", groupId: "rappels", state: "to_do" },
        ],
      ],
    ]);
    const { ctx } = contextOf({
      versions: [{ number: "0.1.0", state: "acceptance" }],
      campaigns: [R1],
      seed,
    });
    const out = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(out.proposal).toBeNull();
    expect(
      out.groups.map((group) => [group.id, group.passed, group.total, group.playedBy]),
    ).toEqual([
      ["prestations", 1, 2, ["ci", "team"]],
      ["rappels", 1, 2, ["client"]],
    ]);
  });
});
