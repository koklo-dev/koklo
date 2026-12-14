import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "json-summary"],
      include: ["src/**/*.ts"],
      // The relay runs in a child process (stdio), where coverage is not collected.
      exclude: ["src/main.ts"],
    },
  },
});
