import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Floor set just below the coverage measured when it was added (KO-108); raise it as tests are added.
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "json-summary"],
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: ["src/**/*.test.ts"],
      thresholds: { lines: 80, branches: 65, functions: 80, statements: 83 },
    },
  },
});
