import { defineConfig } from "@playwright/test";
import base from "./playwright.journey.config.ts";

/**
 * The design journey (`journey/design.spec.ts`, KO-711): the same real stack as the journey of v0.1.0, with the preview
 * modules of the Design turned on for the API and the worker (framing, which opens it, design, and mockups, which the
 * sheet's "open in Mockups" button opens). A run of its own, like the versions journey's (`playwright.versions.config.ts`).
 */
// Spread, not `defineConfig(base, …)`: that would add a second web server on the same port instead of replacing it.
export default defineConfig({
  ...base,
  testMatch: "design.spec.ts",
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "journey-report/design" }]]
    : "list",
  outputDir: "journey-results/design",
  projects: [{ name: "design", use: { locale: "fr-FR", timezoneId: "Europe/Paris" } }],
  webServer: {
    ...(base.webServer as Exclude<typeof base.webServer, readonly unknown[] | undefined>),
    env: {
      KOKLO_PREVIEW_MODULES: "framing,design,mockups",
      // As in the validation journey: a review done in seconds reads more than a real session's minute allows.
      KOKLO_RATE_LIMIT_PERSON_PER_MINUTE: "1200",
    },
  },
});
