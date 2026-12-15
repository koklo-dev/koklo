import { sharedVitestConfig } from "@koklo/config/vitest";
import { defineConfig, mergeConfig } from "vitest/config";

/**
 * CDC §19.2: branches 90%, lines 80%. The published tooling (`src/testing/**`) is excluded from
 * coverage. `vitest.setup.ts` replaces `globalThis.fetch`: no network call is possible in CI.
 */
export default mergeConfig(
  sharedVitestConfig,
  defineConfig({
    test: {
      setupFiles: ["./vitest.setup.ts"],
      coverage: {
        exclude: ["src/**/*.test.ts", "src/testing/**"],
        thresholds: { lines: 80, branches: 90 },
      },
    },
  }),
);
