import { defineConfig } from "@playwright/test";
import base from "./playwright.journey.config.ts";

/**
 * The validation journey (`journey/validation.spec.ts`, KO-509): the same real stack as the journey of v0.1.0, with every
 * preview module of v0.2.0 turned on for the API and the worker (framing, functional, review, versions, design). A run of its
 * own, like the framing journey's (`playwright.framing.config.ts`).
 */
// Spread, not `defineConfig(base, …)`: that would add a second web server on the same port instead of replacing it.
export default defineConfig({
  ...base,
  testMatch: "validation.spec.ts",
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "journey-report/validation" }]]
    : "list",
  outputDir: "journey-results/validation",
  projects: [{ name: "validation", use: { locale: "fr-FR", timezoneId: "Europe/Paris" } }],
  webServer: {
    ...(base.webServer as Exclude<typeof base.webServer, readonly unknown[] | undefined>),
    env: {
      KOKLO_PREVIEW_MODULES: "framing,functional,review,versions,design,mockups",
      // The journey does a morning's review in half a minute: about 300 reads in a minute for Awa, the person limit of
      // a real session. It is raised for this run only; the limit itself is tested by the API's tests.
      KOKLO_RATE_LIMIT_PERSON_PER_MINUTE: "1200",
    },
  },
});
