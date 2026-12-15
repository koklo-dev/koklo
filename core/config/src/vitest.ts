import { defineConfig } from "vitest/config";

/** Coverage thresholds of CDC §19.2: lines ≥ 80 %, branches ≥ 70 %. */
export const coverageThresholds = { lines: 80, branches: 70 } as const;

/** Shared Vitest config; each package can graft its own overrides onto it. */
export const sharedVitestConfig = defineConfig({
  test: {
    // Under v8 coverage on a shared runner, component tests sometimes exceed the default 5 s
    // without any assertion being at fault (the test that times out changes from one run to the next).
    testTimeout: 20_000,
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/generated/**"],
      thresholds: coverageThresholds,
    },
  },
});
