import { sharedVitestConfig } from "@koklo/config/vitest";
import { defineConfig, mergeConfig } from "vitest/config";

// The window's tests are `.tsx` files that opt into jsdom with a docblock; the rest runs in Node.
export default mergeConfig(
  sharedVitestConfig,
  defineConfig({ test: { include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"] } }),
);
