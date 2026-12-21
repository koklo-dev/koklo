import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/**
 * The privacy notice and the legal notice (KO-309), in the production build: public, stable addresses, French and
 * English, light and dark and on a phone, with axe (colour contrast included), and linked from the sign-in screens.
 */

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const FAILING = new Set(["serious", "critical"]);

async function seriousViolations(page: Page): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations
    .filter((violation) => FAILING.has(violation.impact ?? ""))
    .map((violation) => `${violation.impact} ${violation.id}: ${violation.help}`);
}

const PAGES = [
  { path: "/privacy", en: "Privacy notice", fr: "Politique de confidentialité" },
  { path: "/legal", en: "Legal notice", fr: "Mentions légales" },
] as const;

for (const { path, en, fr } of PAGES) {
  for (const [lang, title] of [
    ["en", en],
    ["fr", fr],
  ] as const) {
    test(`${path} in ${lang}: its title, its language and no serious accessibility violation`, async ({
      page,
    }) => {
      await page.goto(`${path}?lang=${lang}`);
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page).toHaveTitle(`${title} · Koklo`);
      // Nothing is claimed for the operator: its facts are placeholders and the page says so.
      await expect(page.getByRole("note")).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
    });
  }

  test(`${path}: dark mode and a phone have no serious violation and no sideways scroll`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      colorScheme: "dark",
      viewport: { width: 390, height: 844 },
      locale: "en-US",
    });
    const page = await context.newPage();
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: en })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await context.close();
  });
}

test("the browser's language picks the page's, and a link switches to the other one", async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: "fr-FR" });
  const page = await context.newPage();
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Politique de confidentialité");
  await page.getByRole("link", { name: "Read in English" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy notice");
  await expect(page).toHaveURL(/\/privacy\?lang=en$/);
  await page.getByRole("link", { name: "Legal notice" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Legal notice");
  await context.close();
});

test("the sign-in screen's footer links this Koklo's privacy notice, and the legal notice is one click further", async ({
  page,
}) => {
  await page.route("**/rpc/**", (route) =>
    route.fulfill({
      status: 401,
      json: {
        json: { defined: false, code: "UNAUTHORIZED", status: 401, message: "Unauthorized" },
      },
    }),
  );
  await page.route("**/api/health", (route) => route.fulfill({ json: { ok: true } }));
  await page.route("**/api/config", (route) =>
    route.fulfill({
      json: { login: { github: true, magicLink: true }, gitMode: "local", signup: "open" },
    }),
  );
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "About Koklo" });
  await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  await footer.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy notice" })).toBeVisible();
  // The legal notice is one click further, from the privacy page.
  await page
    .getByRole("navigation", { name: "Legal pages" })
    .getByRole("link", { name: "Legal notice" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Legal notice" })).toBeVisible();
});
