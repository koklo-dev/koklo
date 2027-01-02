import { describe, expect, it } from "vitest";
import { featureTagOf, reportedTest, scenarioTagsOf } from "../src/test-report.ts";

describe("scenario tags of a reported test (KO-1003)", () => {
  it("reads a criterion's and a feature's tags in the name and the tags, once each, upper case", () => {
    expect(
      scenarioTagsOf({
        name: "pays the deposit @TS-016-1 @ts-016",
        tags: ["@TS-016-1", "@TS-041"],
      }),
    ).toEqual(["@TS-016-1", "@TS-016", "@TS-041"]);
  });

  it("keeps a feature's tag when what follows is not a criterion", () => {
    expect(scenarioTagsOf({ name: "@TS-016-x and @TS-017-1234" })).toEqual(["@TS-016", "@TS-017"]);
    expect(scenarioTagsOf({ name: "no tag" })).toEqual([]);
  });

  it("names the feature of a criterion's tag", () => {
    expect(featureTagOf("@ts-016-2")).toBe("@TS-016");
    expect(featureTagOf("@TS-016")).toBe("@TS-016");
  });

  it("refuses an outcome it does not know", () => {
    expect(reportedTest.safeParse({ name: "a", outcome: "passed" }).success).toBe(true);
    expect(reportedTest.safeParse({ name: "a", outcome: "flaky" }).success).toBe(false);
  });
});
