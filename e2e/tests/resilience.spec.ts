import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Route, test } from "@playwright/test";
import { mockApi, PROJECT_ID } from "./api-mock.ts";

/**
 * The desktop keeps standing (KO-028): an app that fails shows the shared error state in its own window, and a lost
 * connection shows a banner that goes by itself when the API is back, with what the person typed still there.
 */

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const FAILING = new Set(["serious", "critical"]);

async function seriousViolations(page: Page): Promise<string[]> {
  // Icons are font ligatures: until their font has loaded, axe reads "home" as visible text inside a labelled
  // button and reports label-content-name-mismatch at random.
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations
    .filter((violation) => FAILING.has(violation.impact ?? ""))
    .map(
      (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(", ")}`,
    );
}

const localGit = { "settings/getGithub": { mode: "local", configured: false, installations: [] } };

test("an app whose screen cannot load fails in its window only", async ({ page }) => {
  await mockApi(page, { answers: localGit });
  // The Features screen's code never arrives, as with a broken community app.
  await page.route("**/assets/features-window-*.js", (route) => route.abort("failed"));
  await page.goto(`/?p=${PROJECT_ID}&w=features&f=features`);

  const window = page.getByRole("region", { name: "Features", exact: true });
  const alert = window.getByRole("alert");
  await expect(alert.getByRole("heading", { name: "Features ran into a problem" })).toBeVisible();
  await expect(alert.getByText(/^Code: [0-9A-F]{4}-[0-9A-F]{4}$/)).toBeVisible();
  await expect(alert.getByRole("button", { name: "Reload the app" })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  // The rest of the desktop keeps working: another app opens from the dock and shows its screen.
  await page
    .getByRole("navigation", { name: "Dock" })
    .getByRole("button", { name: "Settings" })
    .click();
  const settings = page.getByRole("region", { name: "Settings", exact: true });
  await expect(settings).toBeVisible();
  await expect(window).toBeAttached();
});

test("the API stopped for 10 s: the banner comes, then goes by itself, and what was typed stays", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await mockApi(page, { answers: localGit });
  // A live event stream that the browser reopens every half second, as it does after each drop.
  let down = false;
  const stopped = (route: Route) => (down ? route.abort("connectionrefused") : route.fallback());
  await page.route("**/rpc/**", stopped);
  await page.route("**/api/health", stopped);
  await page.route("**/events?**", (route) =>
    down
      ? route.abort("connectionrefused")
      : route.fulfill({ status: 200, contentType: "text/event-stream", body: "retry: 500\n\n" }),
  );
  await page.goto(`/?p=${PROJECT_ID}&w=projects&f=projects`);
  const name = page.getByRole("textbox", { name: "Project name" });
  await name.fill("Salon Lumière");
  const banner = page.getByText("Connection lost, trying again…", { exact: true });
  await expect(banner).toBeHidden();

  down = true;
  const stoppedAt = Date.now();
  await expect(banner).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText("What you are typing is kept.", { exact: true })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  await page.waitForTimeout(Math.max(0, 10_000 - (Date.now() - stoppedAt)));
  await expect(banner).toBeVisible();
  down = false;
  await expect(banner).toBeHidden({ timeout: 15_000 });
  await expect(name).toHaveValue("Salon Lumière");
});
