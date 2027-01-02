import { defineConfig } from "@playwright/test";
import { WEBHOOK_SECRET } from "./journey/constants.ts";
import base from "./playwright.journey.config.ts";

/**
 * The acceptance journey (`journey/acceptance.spec.ts`, KO-1013): the same real stack as the journey of v0.1.0, with
 * the preview modules a signed version is built and tried with turned on for the API and the worker (framing,
 * functional, review, versions, design, mockups, tickets, agents and acceptance), and the GitHub App's webhook secret
 * the journey signs the release pull request's events with. A run of its own, like the tickets journey's.
 */
// Spread, not `defineConfig(base, …)`: that would add a second web server on the same port instead of replacing it.
export default defineConfig({
  ...base,
  testMatch: "acceptance.spec.ts",
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "journey-report/acceptance" }]]
    : "list",
  outputDir: "journey-results/acceptance",
  // A step that cannot find its control fails within a minute, with what it waited for, not at the test's end.
  use: { ...base.use, actionTimeout: 60_000 },
  projects: [{ name: "acceptance", use: { locale: "fr-FR", timezoneId: "Europe/Paris" } }],
  webServer: {
    ...(base.webServer as Exclude<typeof base.webServer, readonly unknown[] | undefined>),
    env: {
      KOKLO_PREVIEW_MODULES:
        "framing,functional,review,versions,design,mockups,tickets,agents,acceptance",
      GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET,
      // The default rate limits (KO-1280): the journey counts each person's calls per minute against KO-1282's target.
    },
  },
});
