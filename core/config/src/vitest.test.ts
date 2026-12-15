import { describe, expect, it } from "vitest";
import { coverageThresholds, sharedVitestConfig } from "./vitest.ts";

describe("sharedVitestConfig", () => {
  it("applies the coverage thresholds of CDC §19.2", () => {
    expect(coverageThresholds).toEqual({ lines: 80, branches: 70 });
    expect(sharedVitestConfig.test?.coverage?.thresholds).toEqual(coverageThresholds);
  });

  it("produces the coverage-summary.json expected by CI", () => {
    expect(sharedVitestConfig.test?.coverage?.reporter).toContain("json-summary");
  });
});
