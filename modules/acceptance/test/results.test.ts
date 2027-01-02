import { runOperation } from "@koklo/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptanceCampaigns,
  acceptanceReturns,
  acceptanceRuns,
  acceptanceScenarios,
  acceptanceTrials,
} from "../src/db/tables.ts";
import { openCampaign } from "../src/operations/open.ts";
import { readOverview } from "../src/operations/overview.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { recordResult, reportRun } from "../src/operations/results.ts";
import { contextOf, type Options, PROJECT, runDoor } from "./fake.ts";

const REPOSITORY = "atelier-lumiere/portail";

/** A context whose campaign R-1 is open on `a3f9c21`, as the proposal page leaves it. */
async function opened(options: Options = {}) {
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
  context.emit.mockClear();
  return context;
}

const scenario = (rows: ReturnType<typeof contextOf>["rows"], id: string) =>
  rows(acceptanceScenarios).find((row) => row.scenarioId === id);

/** The salon's tests: every criterion of F-001 and F-016 tagged, F-017 by its feature's tag, F-020 untested. */
const TESTS = [
  { name: "lists the services @TS-001-1", outcome: "passed" as const },
  { name: "shows the prices", outcome: "passed" as const, tags: ["@TS-001-2"] },
  { name: "pays 10 € @TS-016-1", outcome: "passed" as const },
  { name: "sends the receipt @TS-016-2", outcome: "passed" as const },
  { name: "refuses the card @TS-016-3", outcome: "passed" as const },
  { name: "refunds @TS-017", outcome: "passed" as const },
  { name: "an untagged unit test", outcome: "passed" as const },
];

describe("acceptance.reportRun (KO-1003)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-25T08:30:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("takes the run's commit, passes the tagged scenarios and leaves the untested one to the team", async () => {
    const { ctx, rows, emit } = await opened();
    const out = await runOperation(
      reportRun,
      { projectId: PROJECT, repository: REPOSITORY, commit: "B4E0D12", tests: TESTS },
      ctx,
    );
    expect(out).toEqual({
      campaign: "R-1",
      commit: "b4e0d12",
      taken: true,
      tests: { total: 7, passed: 7 },
      scenarios: { passed: 6, failed: 0, toPlay: 1 },
      returnsOpened: 0,
      replayed: 0,
    });
    expect(rows(acceptanceCampaigns)[0]?.commit).toBe("b4e0d12");
    const [run] = rows(acceptanceRuns);
    expect(run).toMatchObject({ commit: "b4e0d12", total: 7, passed: 7, reportedBy: "awa" });
    expect(run?.tags).toMatchObject({ "@TS-016-1": { total: 1, passed: 1 } });
    expect(scenario(rows, "TS-017-1")).toMatchObject({
      playedBy: "ci",
      result: "passed",
      commit: "b4e0d12",
      runId: run?.id,
    });
    expect(scenario(rows, "TS-020-1")).toMatchObject({ playedBy: "team", result: "to_play" });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(reportRun.log?.({ input: {} as never, output: out })).toBeNull();
    const overview = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(overview.run).toEqual({
      commit: "b4e0d12",
      at: expect.any(String),
      total: 7,
      passed: 7,
    });
    expect(overview.groups.find((group) => group.id === "rappels")?.playedBy).toEqual([
      "team",
      "client",
    ]);
  });

  it("makes every scenario of a feature follow a test carrying only the feature's tag", async () => {
    const { ctx, rows } = await opened();
    await runOperation(
      reportRun,
      {
        projectId: PROJECT,
        repository: REPOSITORY,
        commit: "a3f9c21",
        tests: [{ name: "the deposit @TS-016", outcome: "failed" }],
      },
      ctx,
    );
    for (const id of ["TS-016-1", "TS-016-2", "TS-016-3"]) {
      expect(scenario(rows, id)).toMatchObject({ playedBy: "ci", result: "failed" });
    }
  });

  it("fails a scenario one of whose tests fails and opens one return to classify for it", async () => {
    const { ctx, rows } = await opened();
    const failing = TESTS.map((test) =>
      test.name.includes("@TS-016-2") ? { ...test, outcome: "failed" as const } : test,
    );
    const input = { projectId: PROJECT, repository: REPOSITORY, commit: "a3f9c21", tests: failing };
    const out = await runOperation(reportRun, input, ctx);
    expect(out.scenarios).toEqual({ passed: 5, failed: 1, toPlay: 1 });
    expect(out.returnsOpened).toBe(1);
    expect(rows(acceptanceReturns)).toEqual([
      expect.objectContaining({
        origin: "scenario",
        scenarioId: "TS-016-2",
        featureIds: ["F-016"],
        class: "to_classify",
        title: "TS-016-2 · Reçu envoyé",
      }),
    ]);
    expect((await runOperation(reportRun, input, ctx)).returnsOpened).toBe(0);
    expect(rows(acceptanceReturns)).toHaveLength(1);
    expect((await runOperation(readOverview, { projectId: PROJECT }, ctx)).returns.open).toBe(1);
  });

  it("keeps a run after the report was sent, without moving the campaign", async () => {
    const { ctx, rows, emit } = await opened();
    const [campaign] = rows(acceptanceCampaigns);
    if (campaign) campaign.state = "sent";
    const out = await runOperation(
      reportRun,
      { projectId: PROJECT, repository: REPOSITORY, commit: "c0ffee1", tests: TESTS },
      ctx,
    );
    expect(out.taken).toBe(false);
    expect(campaign?.commit).toBe("a3f9c21");
    expect(rows(acceptanceRuns)).toHaveLength(1);
    expect(scenario(rows, "TS-016-1")?.result).toBe("to_play");
    expect(emit).toHaveBeenCalledTimes(1);
    const overview = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(overview.run?.commit).toBe("c0ffee1");
    expect(overview.campaign?.commit).toBe("a3f9c21");
  });

  it("sends back to replay what a defect fixed since touched, when the commit moves", async () => {
    const { ctx, rows } = await opened();
    await runOperation(
      recordResult,
      { projectId: PROJECT, scenario: "TS-020-1", result: "passed" },
      ctx,
    );
    const trials = rows(acceptanceTrials);
    const played = new Date("2027-02-25T09:00:00Z");
    for (const trial of trials) Object.assign(trial, { state: "works", playedAt: played });
    const campaignId = rows(acceptanceCampaigns)[0]?.id;
    rows(acceptanceReturns).push(
      {
        id: "fixed",
        campaignId,
        class: "blocking",
        featureIds: ["F-020", "F-016"],
        closedAt: new Date("2027-02-26T10:00:00Z"),
      },
      {
        id: "change",
        campaignId,
        class: "change",
        featureIds: ["F-001"],
        closedAt: new Date("2027-02-26T10:00:00Z"),
      },
    );
    vi.setSystemTime(new Date("2027-02-26T11:00:00Z"));
    const input = { projectId: PROJECT, repository: REPOSITORY, commit: "d00d1e5", tests: TESTS };
    const out = await runOperation(reportRun, input, ctx);
    const replayedTrials = trials.filter((trial) => trial.state === "to_replay");
    expect(replayedTrials.map((trial) => trial.groupId).sort()).toEqual(["acompte", "rappels"]);
    expect(trials.find((trial) => trial.groupId === "prestations")?.state).toBe("works");
    expect(scenario(rows, "TS-020-1")).toMatchObject({ result: "to_play", recordedBy: null });
    expect(out.replayed).toBe(replayedTrials.length + 1);
    // The same commit again moves nothing.
    expect((await runOperation(reportRun, input, ctx)).replayed).toBe(0);
  });

  it("refuses a run of another repository, and before any campaign", async () => {
    const { ctx } = await opened();
    await expect(
      runOperation(
        reportRun,
        { projectId: PROJECT, repository: "someone/else", commit: "a3f9c21", tests: TESTS },
        ctx,
      ),
    ).rejects.toMatchObject({
      messageKey: "acceptance.error.otherRepository",
      params: { repository: REPOSITORY, key: "R-1" },
    });
    const none = contextOf();
    await expect(
      runOperation(
        reportRun,
        { projectId: PROJECT, repository: REPOSITORY, commit: "a3f9c21", tests: TESTS },
        none.ctx,
      ),
    ).rejects.toMatchObject({
      messageKey: "acceptance.error.noCampaign",
      params: { version: "0.1.0" },
    });
  });

  it("asks acceptance.manage and writes", () => {
    expect(reportRun.permission).toBe("acceptance.manage");
    expect(reportRun.effect).toBe("write");
  });
});

describe("acceptance.recordResult (KO-1003)", () => {
  it("marks a scenario the team plays passed, on the campaign's commit", async () => {
    const { ctx, rows, emit } = await opened();
    const out = await runOperation(
      recordResult,
      { projectId: PROJECT, scenario: "@ts-020-1", result: "passed" },
      ctx,
    );
    expect(out).toEqual({
      campaign: "R-1",
      scenario: "TS-020-1",
      result: "passed",
      commit: "a3f9c21",
      returnOpened: false,
    });
    expect(scenario(rows, "TS-020-1")).toMatchObject({
      result: "passed",
      recordedBy: "awa",
      note: null,
      commit: "a3f9c21",
    });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(recordResult.log?.({ input: {} as never, output: out })).toEqual({
      key: "acceptance.log.recorded",
      params: { scenario: "TS-020-1", result: "passed" },
    });
  });

  it("asks a note when it fails, then opens a return naming the scenario", async () => {
    const { ctx, rows } = await opened();
    await expect(
      runOperation(
        recordResult,
        { projectId: PROJECT, scenario: "TS-020-1", result: "failed" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.noteRequired" });
    const out = await runOperation(
      recordResult,
      { projectId: PROJECT, scenario: "TS-020-1", result: "failed", note: "Aucun SMS reçu" },
      ctx,
    );
    expect(out.returnOpened).toBe(true);
    expect(rows(acceptanceReturns)[0]).toMatchObject({
      scenarioId: "TS-020-1",
      words: "Aucun SMS reçu",
      foundBy: "awa",
    });
    expect(scenario(rows, "TS-020-1")?.note).toBe("Aucun SMS reçu");
  });

  it("refuses a scenario the CI plays, one the campaign does not hold, and a frozen campaign", async () => {
    const { ctx, rows } = await opened();
    await runOperation(
      reportRun,
      { projectId: PROJECT, repository: REPOSITORY, commit: "a3f9c21", tests: TESTS },
      ctx,
    );
    await expect(
      runOperation(
        recordResult,
        { projectId: PROJECT, scenario: "TS-016-1", result: "passed" },
        ctx,
      ),
    ).rejects.toMatchObject({ code: "CONFLICT", messageKey: "acceptance.error.playedByCi" });
    await expect(
      runOperation(
        recordResult,
        { projectId: PROJECT, scenario: "TS-099-1", result: "passed" },
        ctx,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", messageKey: "acceptance.error.noScenario" });
    const [campaign] = rows(acceptanceCampaigns);
    if (campaign) campaign.state = "sent";
    await expect(
      runOperation(
        recordResult,
        { projectId: PROJECT, scenario: "TS-020-1", result: "passed" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.frozen", params: { key: "R-1" } });
  });
});
