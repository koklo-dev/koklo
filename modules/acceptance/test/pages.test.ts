import { runOperation } from "@koklo/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptanceCampaigns,
  acceptanceReturns,
  acceptanceScenarios,
  acceptanceTrials,
} from "../src/db/tables.ts";
import { openCampaign } from "../src/operations/open.ts";
import { readOverview } from "../src/operations/overview.ts";
import { featureIdFrom, readFeature, readGroup } from "../src/operations/pages.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { recordResult, reportRun } from "../src/operations/results.ts";
import { searchAcceptance } from "../src/operations/search.ts";
import { contextOf, type Options, PROJECT, runDoor } from "./fake.ts";

const REPOSITORY = "atelier-lumiere/portail";

/** The salon's campaign R-1, opened on `a3f9c21`, then the CI's run: F-016's three criteria pass, F-017 fails. */
async function played(options: Options = {}) {
  const context = contextOf(options);
  await runDoor(proposeCampaign, { projectId: PROJECT }, context.ctx);
  await runOperation(
    openCampaign,
    {
      projectId: PROJECT,
      environment: { name: "Recette", url: "https://recette.portail.fr" },
      repository: REPOSITORY,
      commit: "a3f9c21",
      endsOn: "2027-03-04",
    },
    context.ctx,
  );
  await runOperation(
    reportRun,
    {
      projectId: PROJECT,
      repository: REPOSITORY,
      commit: "a3f9c21",
      tests: [
        { name: "services @TS-001", outcome: "passed" },
        { name: "deposit @TS-016", outcome: "passed" },
        { name: "refund @TS-017-1", outcome: "failed" },
      ],
    },
    context.ctx,
  );
  context.emit.mockClear();
  return context;
}

describe("the campaign's pages (KO-1004)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-25T08:30:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("gives the overview's totals, what is left and the client's name", async () => {
    const { ctx, rows } = await played();
    const out = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    // 7 scenarios (5 passed, 1 failed, 1 to play: F-020) and 3 trials to do.
    expect(out.totals).toEqual({ passed: 5, failed: 1, toPlay: 4, total: 10 });
    expect(out.trials).toEqual({ toDo: 3, played: 0, total: 3 });
    expect(out.returns).toEqual({ open: 1, blocking: 0 });
    expect(out.client).toBe("Marie");
    expect(out.allPlayed).toBe(false);
    expect(out.groups.find((group) => group.id === "acompte")).toMatchObject({
      passed: 3,
      failed: 1,
      total: 5,
    });
    // Everything played and nothing blocking: the report may go.
    for (const trial of rows(acceptanceTrials)) trial.state = "works";
    for (const scenario of rows(acceptanceScenarios)) scenario.result = "passed";
    const [open] = rows(acceptanceReturns);
    if (open) open.class = "blocking";
    expect((await runOperation(readOverview, { projectId: PROJECT }, ctx)).allPlayed).toBe(false);
    if (open) open.closedAt = new Date();
    expect((await runOperation(readOverview, { projectId: PROJECT }, ctx)).allPlayed).toBe(true);
  });

  it("gives a group's features in the spec's order and the client's trials", async () => {
    const { ctx } = await played();
    const out = await runOperation(readGroup, { projectId: PROJECT, group: "acompte" }, ctx);
    expect(out.campaign).toEqual({
      key: "R-1",
      version: "0.1.0",
      state: "open",
      commit: "a3f9c21",
    });
    expect(out.group).toEqual({
      id: "acompte",
      title: "Paiement de l’acompte",
      description: "",
      passed: 3,
      total: 5,
    });
    expect(out.features).toEqual([
      {
        id: "F-016",
        title: "Payer un acompte",
        scenarios: 3,
        passed: 3,
        failed: 0,
        toPlay: 0,
        playedBy: ["ci"],
      },
      {
        id: "F-017",
        title: "Être remboursée",
        scenarios: 1,
        passed: 0,
        failed: 1,
        toPlay: 0,
        playedBy: ["ci"],
      },
    ]);
    expect(out.trials).toEqual([
      { key: "E-02", title: expect.any(String), state: "to_do", ticket: null },
    ]);
    expect(out.client).toBe("Marie");
    await expect(
      runOperation(readGroup, { projectId: PROJECT, group: "nowhere" }, ctx),
    ).rejects.toMatchObject({ code: "NOT_FOUND", messageKey: "acceptance.error.noGroup" });
  });

  it("gives a feature's scenarios with the criteria as signed, when the CI played them, and what the team may record", async () => {
    const { ctx } = await played();
    const out = await runOperation(readFeature, { projectId: PROJECT, feature: "f-16" }, ctx);
    expect(out.feature).toEqual({ id: "F-016", title: "Payer un acompte" });
    expect(out.group).toEqual({ id: "acompte", title: "Paiement de l’acompte" });
    expect(out.scenarios.map((scenario) => [scenario.id, scenario.text, scenario.result])).toEqual([
      ["TS-016-1", "Payer 10 €", "passed"],
      ["TS-016-2", "Reçu envoyé", "passed"],
      ["TS-016-3", "Refus de carte", "passed"],
    ]);
    expect(out.played).toEqual({ at: "2027-02-25T08:30:00.000Z", commit: "a3f9c21" });
    expect(out.canRecord).toBe(true);

    const refund = await runOperation(readFeature, { projectId: PROJECT, feature: "F-017" }, ctx);
    expect(refund.scenarios[0]).toMatchObject({ result: "failed", returned: true });

    await runOperation(
      recordResult,
      { projectId: PROJECT, scenario: "TS-020-1", result: "failed", note: "Aucun SMS" },
      ctx,
    );
    const team = await runOperation(readFeature, { projectId: PROJECT, feature: "F-020" }, ctx);
    expect(team.scenarios[0]).toMatchObject({ playedBy: "team", note: "Aucun SMS" });
    expect(team.played).toBeNull();

    await expect(
      runOperation(readFeature, { projectId: PROJECT, feature: "F-099" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.noFeature" });
  });

  it("records nothing more once the report was sent", async () => {
    const designer = await played();
    const [campaign] = designer.rows(acceptanceCampaigns);
    if (campaign) campaign.state = "sent";
    const out = await runOperation(
      readFeature,
      { projectId: PROJECT, feature: "F-016" },
      designer.ctx,
    );
    expect(out.canRecord).toBe(false);
  });

  it("finds groups, features, scenarios and trials for search ⌘K", async () => {
    const { ctx } = await played();
    const found = await runOperation(
      searchAcceptance,
      { projectId: PROJECT, query: "rembours" },
      ctx,
    );
    expect(found.items.map((item) => [item.id, item.path])).toEqual([
      ["F-017", "/feature/F-017"],
      ["TS-017-1", "/feature/F-017"],
    ]);
    const byNumber = await runOperation(
      searchAcceptance,
      { projectId: PROJECT, query: "TS-016-2" },
      ctx,
    );
    expect(byNumber.items).toEqual([
      {
        id: "TS-016-2",
        title: "Reçu envoyé",
        detail: {
          key: "acceptance.search.scenario",
          params: { scenario: "TS-016-2", feature: "F-016" },
        },
        app: "acceptance",
        path: "/feature/F-016",
      },
    ]);
    const none = contextOf();
    expect(
      (await runOperation(searchAcceptance, { projectId: PROJECT, query: "rappel" }, none.ctx))
        .items,
    ).toEqual([]);
    expect((await runOperation(searchAcceptance, { query: "rappel" }, none.ctx)).items).toEqual([]);
  });

  it("reads a feature's number however it is typed", () => {
    expect(featureIdFrom("16")).toBe("F-016");
    expect(featureIdFrom("F-0016")).toBe("F-0016");
  });
});
