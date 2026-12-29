import { defineConfig } from "@playwright/test";
import base from "./playwright.journey.config.ts";

/**
 * The versions journey (`journey/versions.spec.ts`, KO-609): the same real stack as the journey of v0.1.0, with every
 * preview module of v0.2.0 turned on for the API and the worker (framing, functional, review, versions), local Git for
 * the repository the `version-tag` job tags. A run of its own, like the validation journey's
 * (`playwright.validation.config.ts`).
 */
// Spread, not `defineConfig(base, …)`: that would add a second web server on the same port instead of replacing it.
export default defineConfig({
  ...base,
  testMatch: "versions.spec.ts",
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "journey-report/versions" }]]
    : "list",
  outputDir: "journey-results/versions",
  projects: [{ name: "versions", use: { locale: "fr-FR", timezoneId: "Europe/Paris" } }],
  webServer: {
    ...(base.webServer as Exclude<typeof base.webServer, readonly unknown[] | undefined>),
    env: {
      KOKLO_PREVIEW_MODULES: "framing,functional,review,versions",
      // As in the validation journey: a review done in seconds reads more than a real session's minute allows.
      KOKLO_RATE_LIMIT_PERSON_PER_MINUTE: "1200",
    },
  },
});
