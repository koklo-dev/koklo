import { defineConfig, devices } from "@playwright/test";
import { CAPTURE_BROWSER_ARGS } from "./screens/screens-index.ts";

const port = 4173;
/** The screen comparison's own build: the production build plus the development pages (`/dev/shell`, KO-014). */
const screensPort = 4174;

/**
 * Browser tests against the production build of the web app (`pnpm build` first): `vite dev` serves the CSS as
 * written, so it cannot catch what the build changes. The API is mocked in each test.
 *
 * The `screens` project compares each built screen with its board (`docs/screens`, KO-014). It runs on a second
 * production build that also holds the development pages, built in `dist-screens` so the deployed build never has
 * them.
 */
export default defineConfig({
  globalSetup: "./screens/global-setup.ts",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "app",
      testDir: "tests",
      use: { baseURL: `http://localhost:${port}` },
    },
    {
      name: "screens",
      testDir: "screens",
      testMatch: "*.spec.ts",
      // A screenshot taken twice is the same screenshot: a retry would only hide a flaky screen.
      retries: 0,
      use: {
        baseURL: `http://localhost:${screensPort}`,
        deviceScaleFactor: 1,
        locale: "fr-FR",
        timezoneId: "Africa/Lome",
        reducedMotion: "reduce",
        // Text drawn the same on every machine, as in the board exports (see CAPTURE_BROWSER_ARGS).
        launchOptions: { args: [...CAPTURE_BROWSER_ARGS] },
      },
    },
    {
      // Keyboard and screen readers (KO-025): axe on every board state, and the desktop by keyboard alone, on the
      // demo desktop of the screens build.
      name: "a11y",
      testDir: "a11y",
      use: {
        baseURL: `http://localhost:${screensPort}`,
        locale: "fr-FR",
        timezoneId: "Africa/Lome",
        reducedMotion: "reduce",
      },
    },
  ],
  webServer: [
    {
      command: `pnpm --filter @koklo/web exec vite preview --port ${port} --strictPort`,
      url: `http://localhost:${port}`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `pnpm --filter @koklo/web exec vite build --outDir dist-screens --emptyOutDir --logLevel error && pnpm --filter @koklo/web exec vite preview --outDir dist-screens --port ${screensPort} --strictPort --bypass-lock`,
      env: { VITE_KOKLO_DEV_PAGES: "1" },
      url: `http://localhost:${screensPort}/dev/shell`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
