import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Floor set just below the coverage measured after KO-007 added the event subscribers (KO-029); raise it as tests are added.
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "json-summary"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      thresholds: { lines: 30, branches: 13, functions: 16, statements: 30 },
    },
  },
});
