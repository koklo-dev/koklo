import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
    // Component trees with Radix take longer than 5 s on a busy shared runner.
    testTimeout: 20_000,
    // Floor set just below the coverage measured when it was added (KO-029); raise it as tests are added.
    // The compiled message catalog (src/generated) is not source code.
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "json-summary"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/generated/**"],
      thresholds: { lines: 24, branches: 10, functions: 30, statements: 24 },
    },
  },
});
