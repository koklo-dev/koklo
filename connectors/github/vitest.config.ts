import { sharedVitestConfig } from "@koklo/config/vitest";
import { defineConfig, mergeConfig } from "vitest/config";

/**
 * CI config: only collects `*.test.ts`. The `*.real.ts` files (real GitHub,
 * manual) are never collected here: see `vitest.real.config.ts`. The published test tooling
 * (`src/testing/**`) is excluded from coverage, as in `@koklo/db`.
 */
export default mergeConfig(
  sharedVitestConfig,
  defineConfig({
    test: {
      coverage: {
        exclude: ["src/**/*.test.ts", "src/testing/**"],
        thresholds: { lines: 80, branches: 70 },
      },
    },
  }),
);
