import { defineConfig } from "@playwright/test";
import base from "./playwright.journey.config.ts";

/**
 * The deliverables journey (`journey/deliverables.spec.ts`, KO-1312): the same real stack as the journey of v0.1.0, with
 * the preview modules of sprint 13 turned on for the API and the worker (framing, functional, review, versions, data and
 * technical). A run of its own, like the versions journey's (`playwright.versions.config.ts`).
 */
// Spread, not `defineConfig(base, …)`: that would add a second web server on the same port instead of replacing it.
export default defineConfig({
  ...base,
  testMatch: "deliverables.spec.ts",
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "journey-report/deliverables" }]]
    : "list",
  outputDir: "journey-results/deliverables",
  projects: [{ name: "deliverables", use: { locale: "fr-FR", timezoneId: "Europe/Paris" } }],
  webServer: {
    ...(base.webServer as Exclude<typeof base.webServer, readonly unknown[] | undefined>),
    env: {
      KOKLO_PREVIEW_MODULES: "framing,functional,review,versions,data,technical",
      // Three deliverables reviewed and frozen in a minute or two, Awa and Marie reading at once: more than a real
      // session's minute allows, for a person and for the organization both.
      KOKLO_RATE_LIMIT_PERSON_PER_MINUTE: "6000",
      KOKLO_RATE_LIMIT_ORGANIZATION_PER_MINUTE: "12000",
    },
  },
});
