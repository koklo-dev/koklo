import { defineConfig, devices } from "@playwright/test";
import { WEB_PORT } from "./journey/constants.ts";

/**
 * The first journey against the real stack (`journey/stack.ts`): real API, worker and database, no mock in the page.
 * Needs the production build (`pnpm build`) and an empty Postgres database (see README.md).
 */
export default defineConfig({
  testDir: "journey",
  // The framing journey of v0.2.0 runs on its own, with its preview modules (`playwright.framing.config.ts`).
  testMatch: "journey.spec.ts",
  // One journey on one database: tests share the state they build.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "journey-report" }]]
    : "list",
  outputDir: "journey-results",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // The same journey twice on one database, each with its own cast (`journey/cast.ts`): first with an English browser in
  // Toronto (acceptance criterion of KO-309: every screen in English, with local times), then in French in Paris.
  projects: [
    {
      name: "english-toronto",
      use: { locale: "en-CA", timezoneId: "America/Toronto" },
    },
    {
      name: "french",
      use: { locale: "fr-FR", timezoneId: "Europe/Paris" },
    },
  ],
  webServer: {
    command: "node journey/stack.ts",
    url: `http://localhost:${WEB_PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: "pipe",
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  },
});
