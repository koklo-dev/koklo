import { sharedVitestConfig } from "@koklo/config/vitest";
import { defineConfig, mergeConfig } from "vitest/config";

/** Components run in jsdom; the CSS is checked by tests that read it (contrast, reduced motion). */
export default mergeConfig(
  sharedVitestConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
      setupFiles: ["./vitest.setup.ts"],
      coverage: {
        include: ["src/**/*.{ts,tsx}"],
        exclude: ["src/**/*.test.{ts,tsx}", "src/index.ts"],
        thresholds: { lines: 80, branches: 70 },
      },
    },
  }),
);
