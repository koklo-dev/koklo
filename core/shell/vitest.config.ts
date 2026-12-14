import { sharedVitestConfig } from "@koklo/config/vitest";
import { defineConfig, mergeConfig } from "vitest/config";

/** The shell runs in jsdom; window geometry and edge detection are plain functions tested on their own. */
export default mergeConfig(
  sharedVitestConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
      setupFiles: ["./vitest.setup.ts"],
      coverage: {
        include: ["src/**/*.{ts,tsx}"],
        exclude: ["src/**/*.test.{ts,tsx}", "src/index.ts", "src/generated/**"],
      },
    },
  }),
);
