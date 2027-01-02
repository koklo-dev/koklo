import { describe, expect, it } from "vitest";
import {
  countRun,
  followsRuns,
  scenarioAfterRun,
  scenarioIdFrom,
  tagsOfScenario,
  toReplay,
} from "../src/domain/results.ts";

describe("the campaign's results (KO-1003)", () => {
  it("counts a run by tag as written; a skipped test does not pass", () => {
    expect(
      countRun([
        { name: "a @TS-016-1", outcome: "passed" },
        { name: "b", outcome: "skipped", tags: ["@TS-016-1", "@TS-017"] },
        { name: "c", outcome: "failed" },
      ]),
    ).toEqual({
      total: 3,
      passed: 1,
      tags: { "@TS-016-1": { total: 2, passed: 1 }, "@TS-017": { total: 1, passed: 0 } },
    });
  });

  it("names a scenario's own tag and its feature's", () => {
    expect(tagsOfScenario("TS-016-12")).toEqual(["@TS-016-12", "@TS-016"]);
    expect(scenarioIdFrom(" @ts-016-1 ")).toBe("TS-016-1");
  });

  it("passes a scenario when its tests pass, fails it when one fails, else leaves it to the team", () => {
    const fact = { scenarioId: "TS-016-1", playedBy: "ci", result: "passed" } as const;
    expect(scenarioAfterRun(fact, { "@TS-016-1": { total: 2, passed: 2 } })).toEqual({
      playedBy: "ci",
      result: "passed",
    });
    expect(
      scenarioAfterRun(fact, {
        "@TS-016-1": { total: 1, passed: 1 },
        "@TS-016": { total: 1, passed: 0 },
      }),
    ).toEqual({ playedBy: "ci", result: "failed" });
    expect(scenarioAfterRun(fact, {})).toEqual({ playedBy: "team", result: "to_play" });
    expect(scenarioAfterRun({ ...fact, playedBy: "team", result: "failed" }, {})).toEqual({
      playedBy: "team",
      result: "failed",
    });
  });

  it("sends back to replay only what a defect fixed after it was played touches", () => {
    const fixed = [{ featureIds: ["F-016"], closedAt: new Date("2027-02-26T10:00:00Z") }];
    const before = new Date("2027-02-25T10:00:00Z");
    const after = new Date("2027-02-27T10:00:00Z");
    expect(toReplay({ featureIds: ["F-016"], playedAt: before }, fixed)).toBe(true);
    expect(toReplay({ featureIds: ["F-016"], playedAt: after }, fixed)).toBe(false);
    expect(toReplay({ featureIds: ["F-020"], playedAt: before }, fixed)).toBe(false);
    expect(toReplay({ featureIds: ["F-016"], playedAt: null }, fixed)).toBe(false);
  });

  it("follows the runs only while the campaign is open", () => {
    expect(followsRuns({ state: "open" })).toBe(true);
    expect(followsRuns({ state: "sent" })).toBe(false);
  });
});
