import { sharedVitestConfig } from "@koklo/config/vitest";
import { defineConfig, mergeConfig } from "vitest/config";

/** CDC §19.2: 90% of branches for packages/rules (lines at 80%). */
export const rulesCoverageThresholds = { lines: 80, branches: 90 } as const;

export default mergeConfig(
  sharedVitestConfig,
  defineConfig({
    test: { coverage: { thresholds: rulesCoverageThresholds } },
  }),
);
