import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
    // Component trees with Radix take longer than 5 s on a busy shared runner.
    testTimeout: 20_000,
  },
});
