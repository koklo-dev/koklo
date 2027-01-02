/**
 * The campaign's results, pure (sprint 10, KO-1003): a CI run counted by scenario tag, the result each scenario takes
 * from it, and what a moved commit sends back to replay. A scenario's tag is its criterion's (`@TS-016-1`); a test
 * carrying only its feature's (`@TS-016`) proves every criterion of the feature at once.
 */
import { type ReportedTest, scenarioTagsOf } from "@koklo/kit";

/** `@TS-016-1` (or a feature's `@TS-016`) → its tests and those passing. */
export type TagCounts = Record<string, { total: number; passed: number }>;

/** A run, counted: every test, those passing, and by scenario tag as written. A skipped test does not pass. */
export interface RunCount {
  readonly total: number;
  readonly passed: number;
  readonly tags: TagCounts;
}

export function countRun(tests: readonly ReportedTest[]): RunCount {
  const tags: TagCounts = {};
  let passed = 0;
  for (const test of tests) {
    const ok = test.outcome === "passed";
    if (ok) passed += 1;
    for (const tag of scenarioTagsOf(test)) {
      const count = tags[tag] ?? { total: 0, passed: 0 };
      tags[tag] = { total: count.total + 1, passed: count.passed + (ok ? 1 : 0) };
    }
  }
  return { total: tests.length, passed, tags };
}

/** `TS-016-1` → its own tag `@TS-016-1` and its feature's `@TS-016`. */
export function tagsOfScenario(scenarioId: string): [string, string] {
  const own = `@${scenarioId.toUpperCase()}`;
  return [own, own.replace(/-\d+$/, "")];
}

export type ScenarioResult = "to_play" | "passed" | "failed";
export type ScenarioPlayer = "ci" | "team";

/** A scenario as far as the results read it: who plays it and its result. */
export interface ScenarioFact {
  readonly scenarioId: string;
  readonly playedBy: ScenarioPlayer | string;
  readonly result: ScenarioResult | string;
}

/**
 * What a scenario becomes after a run: played by the CI when a test carries its tag or its feature's, `passed` when
 * every such test passes and `failed` when one does not; with no test, the team plays it and keeps what it recorded
 * (a result the CI gave before is dropped: `to_play`).
 */
export function scenarioAfterRun(
  scenario: ScenarioFact,
  tags: TagCounts,
): { playedBy: ScenarioPlayer; result: ScenarioResult } {
  let total = 0;
  let passed = 0;
  for (const tag of tagsOfScenario(scenario.scenarioId)) {
    total += tags[tag]?.total ?? 0;
    passed += tags[tag]?.passed ?? 0;
  }
  if (total > 0) return { playedBy: "ci", result: passed === total ? "passed" : "failed" };
  return {
    playedBy: "team",
    result: scenario.playedBy === "team" ? (scenario.result as ScenarioResult) : "to_play",
  };
}

/** A defect fixed during the campaign: the features its return touches and when it closed (its ticket done). */
export interface FixedDefect {
  readonly featureIds: readonly string[];
  readonly closedAt: Date;
}

/**
 * Whether a trial or a team's result goes back to be replayed when the campaign's commit moves (sprint 10 decisions):
 * it stays, unless a defect touching one of its features was fixed after it was played.
 */
export function toReplay(
  played: { readonly featureIds: readonly string[]; readonly playedAt: Date | null },
  fixed: readonly FixedDefect[],
): boolean {
  const at = played.playedAt;
  if (!at) return false;
  return fixed.some(
    (defect) =>
      defect.closedAt.getTime() > at.getTime() &&
      defect.featureIds.some((feature) => played.featureIds.includes(feature)),
  );
}

/** A campaign takes a new commit from a run only while it runs: once the report is sent it is frozen on its own. */
export const followsRuns = (campaign: { readonly state: string }): boolean =>
  campaign.state === "open";

/** A scenario's number (`TS-016-1`, or its tag `@TS-016-1`), upper case and without `@`. */
export const SCENARIO_PATTERN = /^@?TS-\d{1,6}-\d{1,3}$/i;
export const scenarioIdFrom = (typed: string): string =>
  typed.trim().replace(/^@/, "").toUpperCase();

/** The team's note on a result, 200 characters at most; required when the scenario fails. */
export const NOTE_MAX = 200;
