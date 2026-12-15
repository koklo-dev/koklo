import { sharedVitestConfig } from "@koklo/config/vitest";
import { defineConfig, mergeConfig } from "vitest/config";

/** Thresholds of CDC §19.2: lines 80%, branches 70%. The package is pure: all of `src/` is measured. */
export default mergeConfig(
  sharedVitestConfig,
  defineConfig({
    test: {
      coverage: {
        exclude: ["src/**/*.test.ts"],
        thresholds: { lines: 80, branches: 70 },
      },
    },
  }),
);
