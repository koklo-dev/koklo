import { defineConfig } from "@playwright/test";
import base from "./playwright.journey.config.ts";

/**
 * The mockups journey (`journey/mockups.spec.ts`, KO-811): the same real stack as the journey of v0.1.0, with the preview
 * modules the screens are drawn from turned on for the API and the worker (framing, functional, whose criteria Koklo's
 * check reads, design and mockups). A run of its own, like the design journey's (`playwright.design.config.ts`).
 */
// Spread, not `defineConfig(base, …)`: that would add a second web server on the same port instead of replacing it.
export default defineConfig({
  ...base,
  testMatch: "mockups.spec.ts",
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "journey-report/mockups" }]]
    : "list",
  outputDir: "journey-results/mockups",
  projects: [{ name: "mockups", use: { locale: "fr-FR", timezoneId: "Europe/Paris" } }],
  webServer: {
    ...(base.webServer as Exclude<typeof base.webServer, readonly unknown[] | undefined>),
    env: {
      KOKLO_PREVIEW_MODULES: "framing,functional,design,mockups",
      // The thirteen other screens are drawn, sent and validated in seconds: more than a real session's minute allows.
      KOKLO_RATE_LIMIT_PERSON_PER_MINUTE: "1200",
    },
  },
});
