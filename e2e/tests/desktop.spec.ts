import { expect, type Locator, type Page, test } from "@playwright/test";
import { mockApi, PROJECT_ID } from "./api-mock.ts";

/**
 * The desktop in the production build (KO-010): the build used to lower the tokens' light-dark(), which left windows
 * transparent and the Koklo tile, the Koklo mark and the page dots without colour, in production only.
 */

/** A colour people can see: not `transparent`, and fully opaque. */
const OPAQUE = /^rgb\(/;

async function backgroundOf(locator: Locator, pseudo?: string): Promise<string> {
  return locator.evaluate(
    (element, after) => getComputedStyle(element, after).backgroundColor,
    pseudo ?? null,
  );
}

async function expectVisibleWindow(page: Page, name: string) {
  const window = page.getByRole("region", { name, exact: true });
  await expect(window).toBeVisible();
  const box = await window.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(300);
  expect(box?.height ?? 0).toBeGreaterThan(200);
  expect(await backgroundOf(window)).toMatch(OPAQUE);
  // Nothing of the desktop shows through or above it: its centre belongs to the window.
  const onTop = await window.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return hit !== null && element.contains(hit);
  });
  expect(onTop).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await mockApi(page);
});

test("a link with w and f opens its window", async ({ page }) => {
  await page.goto(`/?p=${PROJECT_ID}&w=features&f=features`);
  await expectVisibleWindow(page, "Features");
});

test("a link whose ampersands stayed escaped still opens its window", async ({ page }) => {
  await page.goto(`/?p=${PROJECT_ID}&amp;w=features&amp;f=features`);
  await expectVisibleWindow(page, "Features");
});

test("a desktop tile opens its window", async ({ page }) => {
  await page.goto(`/?p=${PROJECT_ID}`);
  await page
    .getByRole("main", { name: "Desktop" })
    .getByRole("button", { name: "Features" })
    .click();
  await expectVisibleWindow(page, "Features");
  await expect(page).toHaveURL(/[?&]w=features/);
});

test("the dock opens a window", async ({ page }) => {
  await page.goto(`/?p=${PROJECT_ID}`);
  await page
    .getByRole("navigation", { name: "Dock" })
    .getByRole("button", { name: "Features" })
    .click();
  await expectVisibleWindow(page, "Features");
});

test("the Koklo tile, the Koklo mark and the page dots are visible", async ({ page }) => {
  await page.goto(`/?p=${PROJECT_ID}`);
  const tile = page
    .getByRole("navigation", { name: "Dock" })
    .getByRole("button", { name: "Koklo", exact: true })
    .locator(".ko-shell-koklo-tile");
  await expect(tile).toHaveText("k");
  expect(await tile.evaluate((element) => getComputedStyle(element).backgroundImage)).toMatch(
    /gradient\(.*rgb/,
  );
  const mark = page.getByRole("button", { name: "Koklo, back to the desktop" });
  await expect(mark).toHaveText("k");
  expect(await backgroundOf(mark)).toMatch(OPAQUE);

  const dots = page.getByRole("tablist", { name: "Desktop pages" }).getByRole("tab");
  await expect(dots).toHaveCount(2);
  for (const dot of await dots.all()) expect(await backgroundOf(dot, "::after")).toMatch(OPAQUE);
  expect(await backgroundOf(dots.first(), "::after")).not.toBe(
    await backgroundOf(dots.last(), "::after"),
  );
});

test("the top bar shows the person's initials", async ({ page }) => {
  await page.goto(`/?p=${PROJECT_ID}`);
  const avatar = page.getByRole("button", { name: "josias-koffi, quick actions" });
  await expect(avatar.locator(".ko-shell-avatar")).toHaveText("JK");
  expect(await backgroundOf(avatar.locator(".ko-shell-avatar"))).toMatch(OPAQUE);
});
