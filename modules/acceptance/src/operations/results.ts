import {
  Conflict,
  defineOperation,
  Invalid,
  NotFound,
  type OperationContext,
  REPORT_TESTS_MAX,
  type RowOf,
  reportedTest,
  z,
} from "@koklo/kit";
import {
  acceptanceCampaigns,
  acceptanceReturns,
  acceptanceRuns,
  acceptanceScenarios,
  acceptanceTrials,
} from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import { COMMIT_PATTERN, REPOSITORY_PATTERN } from "../domain/proposal.ts";
import {
  countRun,
  type FixedDefect,
  followsRuns,
  NOTE_MAX,
  SCENARIO_PATTERN,
  type ScenarioPlayer,
  type ScenarioResult,
  scenarioAfterRun,
  scenarioIdFrom,
  type TagCounts,
  toReplay,
} from "../domain/results.ts";
import { message } from "../messages.ts";
import { VersionNumber } from "./overview.ts";
import { actorId, campaignOf } from "./shared.ts";
import { queueVersionCheck } from "./version-check.ts";

type Campaign = RowOf<typeof acceptanceCampaigns>;
type Scenario = RowOf<typeof acceptanceScenarios>;

/**
 * A failed scenario's return, `À classer` until a person classifies it (KO-1007): one open return a scenario, so a run
 * failing it again opens none. True when it opened one.
 */
async function openScenarioReturn(
  ctx: OperationContext,
  campaign: Campaign,
  scenario: Scenario,
  words: string,
): Promise<boolean> {
  const open = await ctx.db.select(acceptanceReturns, {
    where: { campaignId: campaign.id, scenarioId: scenario.scenarioId, closedAt: null },
    limit: 1,
  });
  if (open.length > 0) return false;
  await ctx.db.insert(acceptanceReturns, {
    projectId: campaign.projectId,
    campaignId: campaign.id,
    title: `${scenario.scenarioId} · ${scenario.text}`.slice(0, 200),
    words,
    foundBy: actorId(ctx),
    origin: "scenario",
    scenarioId: scenario.scenarioId,
    groupId: scenario.groupId,
    featureIds: [scenario.featureId],
  });
  return true;
}

/** The defects fixed during the campaign: their returns closed, with the features they touch. */
async function fixedDefects(ctx: OperationContext, campaignId: string): Promise<FixedDefect[]> {
  const returns = await ctx.db.select(acceptanceReturns, { where: { campaignId } });
  return returns.flatMap((row) =>
    row.closedAt && (row.class === "blocking" || row.class === "minor")
      ? [{ featureIds: row.featureIds, closedAt: row.closedAt }]
      : [],
  );
}

/**
 * A moved commit (sprint 10 decisions): the client's trials and the team's results stay, except those of a feature a
 * defect fixed since they were played, which go back to `À rejouer` (`to_play` for a team's scenario). How many went back.
 */
async function replayAfterMove(ctx: OperationContext, campaign: Campaign, scenarios: Scenario[]) {
  const fixed = await fixedDefects(ctx, campaign.id);
  if (fixed.length === 0) return 0;
  let replayed = 0;
  const trials = await ctx.db.select(acceptanceTrials, { where: { campaignId: campaign.id } });
  for (const trial of trials) {
    if (trial.state !== "works" && trial.state !== "returned") continue;
    if (!toReplay({ featureIds: trial.featureIds, playedAt: trial.playedAt ?? null }, fixed)) {
      continue;
    }
    await ctx.db.update(acceptanceTrials, { id: trial.id }, { state: "to_replay" });
    replayed += 1;
  }
  for (const scenario of scenarios) {
    if (scenario.playedBy !== "team" || scenario.result === "to_play") continue;
    const played = { featureIds: [scenario.featureId], playedAt: scenario.recordedAt ?? null };
    if (!toReplay(played, fixed)) continue;
    await ctx.db.update(
      acceptanceScenarios,
      { id: scenario.id },
      { result: "to_play", note: null, recordedBy: null, recordedAt: null },
    );
    scenario.result = "to_play";
    replayed += 1;
  }
  return replayed;
}

/**
 * The campaign takes a run (KO-1003): its commit becomes the campaign's (what was played on a feature a defect fixed
 * since goes back to replay), each scenario is recomputed from the run's tags, and a failed one opens a return to
 * classify. Also used when a withdrawn report lets the campaign follow the latest run again (KO-1009).
 */
export async function takeRun(
  ctx: OperationContext,
  campaign: Campaign,
  scenarios: Scenario[],
  run: { readonly id: string; readonly commit: string; readonly tags: TagCounts },
): Promise<{ replayed: number; returnsOpened: number }> {
  const moved = campaign.commit !== run.commit;
  if (moved) {
    await ctx.db.update(acceptanceCampaigns, { id: campaign.id }, { commit: run.commit });
    // The new commit shows `koklo/version` running on its pull request (KO-1011).
    await queueVersionCheck(ctx, campaign.projectId, campaign.repository, run.commit);
  }
  const replayed = moved ? await replayAfterMove(ctx, campaign, scenarios) : 0;
  // One update per outcome, not per scenario: a run of ninety scenarios writes a handful of times.
  const groups = new Map<
    string,
    { playedBy: ScenarioPlayer; result: ScenarioResult; ids: string[] }
  >();
  const failed: Scenario[] = [];
  for (const scenario of scenarios) {
    const next = scenarioAfterRun(scenario, run.tags);
    if (next.playedBy === "team" && scenario.playedBy === "team") continue;
    const key = `${next.playedBy}:${next.result}`;
    const group = groups.get(key) ?? { ...next, ids: [] };
    group.ids.push(scenario.id);
    groups.set(key, group);
    if (next.playedBy === "ci" && next.result === "failed") failed.push(scenario);
    scenario.playedBy = next.playedBy;
    scenario.result = next.result;
  }
  const at = new Date();
  for (const group of groups.values()) {
    const fromCi = group.playedBy === "ci";
    await ctx.db.update(
      acceptanceScenarios,
      { id: group.ids },
      {
        playedBy: group.playedBy,
        result: group.result,
        commit: fromCi ? run.commit : null,
        runId: fromCi ? run.id : null,
        recordedBy: null,
        recordedAt: fromCi ? at : null,
        note: null,
      },
    );
  }
  let returnsOpened = 0;
  for (const scenario of failed) {
    if (await openScenarioReturn(ctx, campaign, scenario, "")) returnsOpened += 1;
  }
  return { replayed, returnsOpened };
}

export const reportRun = defineOperation({
  id: "acceptance.reportRun",
  summary: `Reports the tests the CI ran on the test environment after deploying a commit (KO-1003; what \`koklo acceptance report --junit\` sends): the repository (owner/name), the commit (7 to 40 hexadecimal characters) and every test with its \`name\`, \`outcome\` (passed, failed, skipped) and scenario \`tags\` (a criterion's @TS-016-1, or a feature's @TS-016 that proves all its criteria; those in its name count too), ${REPORT_TESTS_MAX} tests at most. The run is kept; while the campaign of the version the app follows is open, the commit becomes the campaign's and each scenario is recomputed: passed when every test carrying its tag passes, failed when one does not (a return to classify opens for it), played by the team when no test carries it. Once the report was sent the campaign stays on its commit. Refused before a campaign is open (acceptance.error.noCampaign) and for another repository than the campaign's (acceptance.error.otherRepository). The agency's, not the Designer's (acceptance.manage).`,
  permission: "acceptance.manage",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    repository: z.string().trim().regex(REPOSITORY_PATTERN),
    commit: z
      .string()
      .trim()
      .regex(COMMIT_PATTERN)
      .transform((value) => value.toLowerCase()),
    tests: z.array(reportedTest).min(1).max(REPORT_TESTS_MAX),
  }),
  output: z.object({
    campaign: z.string(),
    commit: z.string(),
    /** Whether the campaign took the run: false once the report was sent (the run is kept, the commit stays). */
    taken: z.boolean(),
    tests: z.object({ total: z.number().int(), passed: z.number().int() }),
    scenarios: z.object({
      passed: z.number().int(),
      failed: z.number().int(),
      toPlay: z.number().int(),
    }),
    /** Returns opened for scenarios that failed, and trials or team results sent back to replay. */
    returnsOpened: z.number().int(),
    replayed: z.number().int(),
  }),
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    if (campaign.repository.toLowerCase() !== input.repository.toLowerCase()) {
      throw new Invalid({
        key: "acceptance.error.otherRepository",
        params: { repository: campaign.repository, key: campaignKey(campaign.number) },
        message: `Campaign ${campaignKey(campaign.number)} tries ${campaign.repository}, not ${input.repository}.`,
      });
    }
    const count = countRun(input.tests);
    const run = await ctx.db.insert(acceptanceRuns, {
      projectId: input.projectId,
      campaignId: campaign.id,
      repository: campaign.repository,
      commit: input.commit,
      reportedBy: actorId(ctx),
      total: count.total,
      passed: count.passed,
      tags: count.tags,
    });
    const scenarios = await ctx.db.select(acceptanceScenarios, {
      where: { campaignId: campaign.id },
    });
    const tally = (list: readonly Scenario[]) => ({
      passed: list.filter((scenario) => scenario.result === "passed").length,
      failed: list.filter((scenario) => scenario.result === "failed").length,
      toPlay: list.filter((scenario) => scenario.result === "to_play").length,
    });
    const base = {
      campaign: campaignKey(campaign.number),
      commit: input.commit,
      tests: { total: count.total, passed: count.passed },
    };
    if (!followsRuns(campaign)) {
      await ctx.emit("acceptance.changed", {});
      return { ...base, taken: false, scenarios: tally(scenarios), returnsOpened: 0, replayed: 0 };
    }
    const { replayed, returnsOpened } = await takeRun(ctx, campaign, scenarios, {
      id: run.id,
      commit: input.commit,
      tags: count.tags,
    });
    await ctx.emit("acceptance.changed", {});
    return { ...base, taken: true, scenarios: tally(scenarios), returnsOpened, replayed };
  },
  // The CI reports on every deployment: the pages say it, the project's log does not.
  log: () => null,
});

export const recordResult = defineOperation({
  id: "acceptance.recordResult",
  summary: `Records the result of a scenario the team plays by hand (KO-1003; \`scenario\` is its number, such as TS-016-1) in the open campaign of the version the app follows: passed, or failed with a note saying what went wrong (${NOTE_MAX} characters at most, required when it fails), on the campaign's commit. A failed scenario opens a return to classify naming it. Refused before a campaign is open (acceptance.error.noCampaign), once its report was sent (acceptance.error.frozen), for a scenario the campaign does not hold (acceptance.error.noScenario) and for a scenario a test carried in the latest run, which the CI plays (acceptance.error.playedByCi). The agency's, not the Designer's (acceptance.manage).`,
  permission: "acceptance.manage",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    scenario: z.string().trim().regex(SCENARIO_PATTERN).transform(scenarioIdFrom),
    result: z.enum(["passed", "failed"]),
    note: z.string().trim().max(NOTE_MAX).optional(),
  }),
  output: z.object({
    campaign: z.string(),
    scenario: z.string(),
    result: z.enum(["passed", "failed"]),
    commit: z.string(),
    returnOpened: z.boolean(),
  }),
  async run({ input, ctx }) {
    const note = input.note ?? "";
    if (input.result === "failed" && note === "") {
      throw new Invalid({
        key: "acceptance.error.noteRequired",
        message: "Say in a few words what fails.",
      });
    }
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    const key = campaignKey(campaign.number);
    if (!followsRuns(campaign)) {
      throw new Conflict({
        key: "acceptance.error.frozen",
        params: { key },
        message: `The report of ${key} was sent: its results no longer change.`,
      });
    }
    const [scenario] = await ctx.db.select(acceptanceScenarios, {
      where: { campaignId: campaign.id, scenarioId: input.scenario },
      limit: 1,
    });
    if (!scenario) {
      throw new NotFound({
        key: "acceptance.error.noScenario",
        params: { scenario: input.scenario, key },
        message: `${key} holds no scenario ${input.scenario}.`,
      });
    }
    // Before any run nobody knows whether a test carries it: the team may play it, a later run takes it back.
    if (scenario.playedBy === "ci" && scenario.runId) {
      throw new Conflict({
        key: "acceptance.error.playedByCi",
        params: { scenario: input.scenario },
        message: `A test carries @${input.scenario}: the CI plays it.`,
      });
    }
    await ctx.db.update(
      acceptanceScenarios,
      { id: scenario.id },
      {
        playedBy: "team",
        result: input.result,
        note: note === "" ? null : note,
        commit: campaign.commit,
        recordedBy: actorId(ctx),
        recordedAt: new Date(),
      },
    );
    const returnOpened =
      input.result === "failed" && (await openScenarioReturn(ctx, campaign, scenario, note));
    await ctx.emit("acceptance.changed", {});
    return {
      campaign: key,
      scenario: input.scenario,
      result: input.result,
      commit: campaign.commit,
      returnOpened,
    };
  },
  log: ({ output }) =>
    message("acceptance.log.recorded", { scenario: output.scenario, result: output.result }),
});
