import { defineConfig } from "@playwright/test";
import { WEBHOOK_SECRET } from "./journey/constants.ts";
import base from "./playwright.journey.config.ts";

/**
 * The tickets-and-agents journey (`journey/tickets.spec.ts`, KO-913): the same real stack as the journey of v0.1.0, with
 * the preview modules a signed version is broken down from and built with turned on for the API and the worker
 * (framing, functional, review, versions, design, mockups, tickets and agents), and the GitHub App's webhook secret the
 * journey signs its pull request's events with. A run of its own, like the deliverables journey's.
 */
// Spread, not `defineConfig(base, …)`: that would add a second web server on the same port instead of replacing it.
export default defineConfig({
  ...base,
  testMatch: "tickets.spec.ts",
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "journey-report/tickets" }]]
    : "list",
  outputDir: "journey-results/tickets",
  projects: [{ name: "tickets", use: { locale: "fr-FR", timezoneId: "Europe/Paris" } }],
  webServer: {
    ...(base.webServer as Exclude<typeof base.webServer, readonly unknown[] | undefined>),
    env: {
      KOKLO_PREVIEW_MODULES: "framing,functional,review,versions,design,mockups,tickets,agents",
      GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET,
      // The default rate limits (KO-1280): the windows share their reads, and the agent stays under its token's.
    },
  },
});
