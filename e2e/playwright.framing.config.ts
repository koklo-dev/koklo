import { defineConfig } from "@playwright/test";
import base from "./playwright.journey.config.ts";

/**
 * The framing journey (`journey/framing.spec.ts`, KO-408): the same real stack as the journey of v0.1.0, with the preview
 * modules of v0.2.0 turned on for the API and the worker. It is a run of its own, so that v0.1.0 keeps being checked
 * without them.
 */
// Spread, not `defineConfig(base, …)`: that would add a second web server on the same port instead of replacing it.
export default defineConfig({
  ...base,
  testMatch: "framing.spec.ts",
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "journey-report/framing" }]]
    : "list",
  outputDir: "journey-results/framing",
  projects: [{ name: "framing", use: { locale: "fr-FR", timezoneId: "Europe/Paris" } }],
  webServer: {
    ...(base.webServer as Exclude<typeof base.webServer, readonly unknown[] | undefined>),
    env: { KOKLO_PREVIEW_MODULES: "framing,functional" },
  },
});
