import { defineConfig } from "vitest/config";

/** Manual config (`pnpm --filter @koklo/github test:real`): never used by CI. */
export default defineConfig({
  test: {
    include: ["test/real/**/*.real.ts"],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
