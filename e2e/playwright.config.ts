import { defineConfig, devices } from "@playwright/test";

const port = 4173;

/**
 * Browser tests against the production build of the web app (`pnpm build` first): `vite dev` serves the CSS as
 * written, so it cannot catch what the build changes. The API is mocked in each test.
 */
export default defineConfig({
  testDir: "tests",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `pnpm --filter @koklo/web exec vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
  },
});
