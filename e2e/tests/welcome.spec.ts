import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { mockApi } from "./api-mock.ts";

/**
 * The first screens once signed in (KO-102), in the production build with the API mocked: the welcome of a person with
 * no organization, the pick of a person in two, the straight landing of a person in one. Light, dark and phone, axe
 * included (colour contrast too: this is a real browser).
 */

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const FAILING = new Set(["serious", "critical"]);

const AWA = { id: "awa", name: "Awa Diallo", email: "awa@atelier-lumiere.fr", image: null };
const LUMIERE = { id: "lumiere", name: "Atelier Lumière", slug: "lumiere", role: "owner" };
const NORD = { id: "nord", name: "Studio Nord", slug: "nord", role: "dev" };
const YESTERDAY = new Date(Date.now() - 24 * 3_600_000).toISOString();

/** The element that has the focus, as a role and a name a person would hear. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return {
      tag: element?.tagName.toLowerCase() ?? null,
      text: element?.getAttribute("aria-label") ?? element?.textContent?.slice(0, 60) ?? null,
      name: element?.getAttribute("name") ?? null,
    };
  });

async function seriousViolations(page: Page): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations
    .filter((violation) => FAILING.has(violation.impact ?? ""))
    .map(
      (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(", ")}`,
    );
}

/** No horizontal scroll and the card inside the screen: what a phone needs. */
async function fitsTheScreen(page: Page) {
  const { scroll, width, card } = await page.evaluate(() => {
    const box = document.querySelector("section.signin-card")?.getBoundingClientRect();
    return {
      scroll: document.documentElement.scrollWidth,
      width: window.innerWidth,
      card: box ? { left: box.left, right: box.right } : null,
    };
  });
  expect(scroll).toBeLessThanOrEqual(width);
  expect(card?.left).toBeGreaterThanOrEqual(0);
  expect(card?.right).toBeLessThanOrEqual(width);
}

/** `me.get` as a person in these organizations, who has picked none yet; the pick is remembered. */
async function inOrganizations(
  page: Page,
  organizations: (typeof LUMIERE)[],
  picked?: string,
  openedAt: Record<string, string> = {},
) {
  const picks: unknown[] = [];
  let active: string | null = picked ?? null;
  await mockApi(page);
  await page.route("**/rpc/me/get", (route) =>
    route.fulfill({
      json: {
        json: {
          user: AWA,
          organizations: organizations.map((org, index) => ({
            ...org,
            projectCount: index === 0 ? 3 : 1,
            lastOpenedAt: openedAt[org.id] ?? null,
          })),
          activeOrganizationId: active,
          preferences: {
            locale: null,
            timeZone: null,
            timeZoneAutomatic: true,
            formatRegion: null,
          },
        },
        meta: [],
      },
    }),
  );
  await page.route("**/rpc/team/setActiveOrganization", (route) => {
    const { json } = route.request().postDataJSON() as { json: { organizationId: string } };
    picks.push(json);
    active = json.organizationId;
    return route.fulfill({ json: { json: { activeOrganizationId: active }, meta: [] } });
  });
  return picks;
}

test("a person with no organization is welcomed and told what comes next", async ({ page }) => {
  await inOrganizations(page, []);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome, Awa" })).toBeVisible();
  await expect(page.getByText("Account created with awa@atelier-lumiere.fr")).toBeVisible();
  const steps = page.getByRole("listitem");
  await expect(steps).toHaveText([
    /Your account.*done/,
    /Language and time.*step 2/,
    /Your organization.*step 3/,
    /An AI key for Koklo.*step 4/,
  ]);
  expect(await seriousViolations(page)).toEqual([]);

  // The keyboard starts at the title, reaches the button with Tab, and Enter lands on the title of the next step,
  // "Language and time" (KO-110, whose own tests go on to the organization).
  expect(await focused(page)).toMatchObject({
    tag: "h1",
    text: expect.stringContaining("Welcome"),
  });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Start setting up" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Language and time" })).toBeVisible();
  expect(await focused(page)).toMatchObject({
    tag: "h1",
    text: expect.stringContaining("Language"),
  });
});

test("a person in two organizations picks one, which opens on its desktop", async ({ page }) => {
  const picks = await inOrganizations(page, [NORD, LUMIERE], undefined, {
    lumiere: YESTERDAY,
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome back, Awa" })).toBeVisible();
  expect(await focused(page)).toMatchObject({ tag: "h1" });
  // The one opened last comes first, with when.
  await expect(
    page.getByRole("list", { name: "Your organizations" }).getByRole("button"),
  ).toHaveText([/Atelier Lumière.*opened yesterday/, /Studio Nord/]);
  await expect(page.getByRole("button", { name: /Atelier Lumière/ })).toContainText(
    "Owner · 1 project",
  );
  await expect(page.getByRole("button", { name: /Studio Nord/ })).toContainText(
    "Developer · 3 projects",
  );
  expect(await seriousViolations(page)).toEqual([]);

  // By keyboard only: Tab reaches the rows in order, Enter picks, and the desktop landmark takes the focus.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /Studio Nord/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => picks).toEqual([{ organizationId: "nord" }]);
  await expect(page.getByRole("heading", { name: "Welcome back, Awa" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Dock" })).toBeVisible();
  await expect
    .poll(() => focused(page))
    .toMatchObject({ tag: "main", text: expect.stringContaining("Desktop") });
});

test("a person in a single organization lands straight on its desktop", async ({ page }) => {
  await inOrganizations(page, [LUMIERE], "lumiere");
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Dock" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Welcome/ })).toHaveCount(0);
});

test("a person in a single organization who has picked none is not asked", async ({ page }) => {
  const picks = await inOrganizations(page, [NORD]);
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Dock" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Welcome back/ })).toHaveCount(0);
  expect(picks).toEqual([]);
});

for (const [name, setup] of [
  ["welcome", []],
  ["pick", [LUMIERE, NORD]],
] as const) {
  test.describe(`${name} on a phone and in dark`, () => {
    test("fits a 390 px phone, in light and dark, with no serious violation", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await inOrganizations(page, [...setup]);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto("/");
        await expect(page.locator("section.signin-card")).toBeVisible();
        await fitsTheScreen(page);
        expect(await seriousViolations(page)).toEqual([]);
      }
    });
  });
}
