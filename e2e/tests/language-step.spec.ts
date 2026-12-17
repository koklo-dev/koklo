import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { mockApi } from "./api-mock.ts";

/**
 * "Langue et heure" in the agency owner's onboarding (KO-110), in the production build with the API mocked: Awa's
 * browser is French, in France, on Paris time. Everything is done with the keyboard alone, light, dark and on a phone.
 */

test.use({ locale: "fr-FR", timezoneId: "Europe/Paris" });

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const FAILING = new Set(["serious", "critical"]);
const AWA = { id: "awa", name: "Awa Diallo", email: "awa@atelier-lumiere.fr", image: null };

interface Saved {
  locale: string;
  timeZone: string;
  timeZoneAutomatic?: boolean;
  formatRegion?: string;
}

/** `me.get` for Awa with no organization; `account.setPreferences` saves what she confirms and `me.get` reports it. */
async function awaAtTheStep(page: Page) {
  const saved: Saved[] = [];
  let preferences: {
    locale: string | null;
    timeZone: string | null;
    timeZoneAutomatic: boolean;
    formatRegion: string | null;
  } = { locale: null, timeZone: null, timeZoneAutomatic: true, formatRegion: null };
  await mockApi(page);
  await page.route("**/rpc/me/get", (route) =>
    route.fulfill({
      json: {
        json: { user: AWA, organizations: [], activeOrganizationId: null, preferences },
        meta: [],
      },
    }),
  );
  await page.route("**/rpc/account/setPreferences", (route) => {
    const { json } = route.request().postDataJSON() as { json: Saved };
    saved.push(json);
    preferences = {
      locale: json.locale,
      timeZone: json.timeZone,
      timeZoneAutomatic: json.timeZoneAutomatic ?? true,
      formatRegion: json.formatRegion ?? null,
    };
    return route.fulfill({
      json: { json: { ...json, formatRegion: json.formatRegion ?? null }, meta: [] },
    });
  });
  return saved;
}

/** The step, reached from the welcome with the keyboard. */
async function openTheStep(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Bienvenue, Awa" })).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Langue et heure" })).toBeVisible();
}

const focusedTag = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return { tag: element?.tagName.toLowerCase(), role: element?.getAttribute("role") };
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

test("Awa finds French, Paris and France selected, and Continuer saves them", async ({ page }) => {
  const saved = await awaAtTheStep(page);
  await openTheStep(page);
  // The title has the focus when the step opens.
  await expect(page.getByRole("heading", { name: "Langue et heure" })).toBeFocused();
  await expect(page.getByText("Étape 2 sur 4 · le compte est fait")).toBeVisible();
  await expect(page.getByLabel("Langue de Koklo")).toHaveValue("fr");
  await expect(page.getByText("Votre navigateur", { exact: true })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Automatique" })).toBeChecked();
  await expect(page.getByRole("button", { name: /Fuseau horaire/ })).toContainText("Paris");
  await expect(page.getByRole("button", { name: /Fuseau horaire/ })).toContainText("UTC+1");
  await expect(page.getByLabel("Région et formats")).toHaveValue("FR");
  await expect(page.getByText(/mardi 3 mars 2026 à 14:30/)).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  // Language, switch, time zone, region, then the button: five tab stops from the title.
  for (const _ of [1, 2, 3, 4]) await page.keyboard.press("Tab");
  await expect(page.getByLabel("Région et formats")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Continuer" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect
    .poll(() => saved)
    .toEqual([
      { locale: "fr-FR", timeZone: "Europe/Paris", timeZoneAutomatic: true, formatRegion: "FR" },
    ]);
  // Her choices are saved, so the onboarding goes on with the organization, and the focus follows.
  await expect(page.getByRole("button", { name: "Créer l'organisation" })).toBeVisible();
  expect(await focusedTag(page)).toMatchObject({ tag: "input" });
});

test("searching lom and picking Lomé turns the switch off and stores Africa/Lome", async ({
  page,
}) => {
  const saved = await awaAtTheStep(page);
  await openTheStep(page);
  await page.keyboard.press("Tab"); // language
  await page.keyboard.press("Tab"); // switch
  await page.keyboard.press("Tab"); // time zone
  const trigger = page.getByRole("button", { name: /Fuseau horaire/ });
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  const search = page.getByRole("combobox", { name: "Chercher une ville ou un pays" });
  await expect(search).toBeFocused();
  await page.keyboard.type("lom");
  await expect(page.getByRole("status").filter({ hasText: "2 résultats" })).toBeVisible();
  const options = page.getByRole("listbox", { name: "Fuseaux horaires" }).getByRole("option");
  await expect(options).toHaveText([/Lomé.*Togo · UTC\+0/, /Colombo.*Sri Lanka · UTC\+5:30/]);
  expect(await seriousViolations(page)).toEqual([]);
  await page.keyboard.press("Enter");

  // The list closes, the focus comes back to the field, which shows Lomé, and the switch is off.
  await expect(trigger).toBeFocused();
  await expect(trigger).toContainText("Lomé");
  await expect(page.getByRole("switch", { name: "Automatique" })).not.toBeChecked();
  await page.getByRole("button", { name: "Continuer" }).press("Enter");
  await expect
    .poll(() => saved)
    .toEqual([
      { locale: "fr-FR", timeZone: "Africa/Lome", timeZoneAutomatic: false, formatRegion: "FR" },
    ]);
});

test("the arrow keys keep the active option inside the list, which scrolls", async ({ page }) => {
  await awaAtTheStep(page);
  await openTheStep(page);
  await page.getByRole("button", { name: /Fuseau horaire/ }).click();
  await page.keyboard.type("a");
  const list = page.getByRole("listbox", { name: "Fuseaux horaires" });
  await expect(page.getByRole("status").filter({ hasText: "Plus de 50 résultats" })).toBeVisible();
  const inside = async () => {
    const boxes = await page.evaluate(() => {
      const box = (element: Element | null | undefined) => element?.getBoundingClientRect();
      const listbox = document.querySelector('[role="listbox"]');
      const option = document.getElementById(
        document.querySelector('[role="combobox"]')?.getAttribute("aria-activedescendant") ?? "",
      );
      return { list: box(listbox), option: box(option), scroll: listbox?.scrollTop ?? 0 };
    });
    expect(boxes.option && boxes.list).toBeTruthy();
    expect(boxes.option?.top).toBeGreaterThanOrEqual((boxes.list?.top ?? 0) - 1);
    expect(boxes.option?.bottom).toBeLessThanOrEqual((boxes.list?.bottom ?? 0) + 1);
    return boxes.scroll;
  };
  await inside();
  for (let step = 0; step < 30; step += 1) await page.keyboard.press("ArrowDown");
  expect(await inside()).toBeGreaterThan(0);
  await page.keyboard.press("End");
  await inside();
  await page.keyboard.press("Home");
  expect(await inside()).toBe(0);
  await expect(list.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
});

test("a search with no match says so and Tab clears the search", async ({ page }) => {
  await awaAtTheStep(page);
  await openTheStep(page);
  const trigger = page.getByRole("button", { name: /Fuseau horaire/ });
  await trigger.click();
  const search = page.getByRole("combobox", { name: "Chercher une ville ou un pays" });
  await expect(search).toHaveAttribute("placeholder", /Ville, pays ou décalage/);
  await page.keyboard.type("zzzqq");
  await expect(page.getByText(/Aucun fuseau pour « zzzqq »/)).toBeVisible();
  // The footer stays under the card while the list is open.
  const footer = page.getByRole("link", { name: "Code source sur GitHub" });
  await expect(footer).toBeVisible();
  const [card, link] = await Promise.all([
    page.locator("section.signin-card").boundingBox(),
    footer.boundingBox(),
  ]);
  expect(link?.y ?? 0).toBeGreaterThanOrEqual((card?.y ?? 0) + (card?.height ?? 0));
  await page.keyboard.press("Tab");
  await expect(trigger).toBeVisible();
  await trigger.click();
  await expect(search).toHaveValue("");
});

test("an offset finds its zones, Escape closes the list and automatic restores the browser's zone", async ({
  page,
}) => {
  await awaAtTheStep(page);
  await openTheStep(page);
  const trigger = page.getByRole("button", { name: /Fuseau horaire/ });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.type("UTC+5:30");
  await expect(page.getByRole("listbox").getByRole("option").first()).toContainText("UTC+5:30");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  // Escape picked nothing.
  await expect(trigger).toContainText("Paris");
  await page.keyboard.press("Enter");
  await page.keyboard.type("lom");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(trigger).toContainText("Colombo");
  const automatic = page.getByRole("switch", { name: "Automatique" });
  await expect(automatic).not.toBeChecked();
  await automatic.focus();
  await page.keyboard.press("Space");
  await expect(automatic).toBeChecked();
  await expect(trigger).toContainText("Paris");
});

test("changing the language re-renders the step at once", async ({ page }) => {
  await awaAtTheStep(page);
  await openTheStep(page);
  await page.getByLabel("Langue de Koklo").selectOption("en");
  await expect(page.getByRole("heading", { name: "Language and time" })).toBeVisible();
  await expect(page.getByText("Step 2 of 4 · your account is ready")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en-FR");
  await expect(page.getByText("Your browser", { exact: true })).toHaveCount(0);
});

test("closing the tab keeps the detected values and the step shows again at the next sign-in", async ({
  page,
}) => {
  const saved = await awaAtTheStep(page);
  await openTheStep(page);
  await page.getByLabel("Langue de Koklo").selectOption("en");
  await page.reload();
  // Nothing was saved: the welcome comes back, in the browser's language, then the step with the detected values.
  expect(saved).toEqual([]);
  await expect(page.getByRole("heading", { name: "Bienvenue, Awa" })).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Langue de Koklo")).toHaveValue("fr");
  await expect(page.getByRole("button", { name: /Fuseau horaire/ })).toContainText("Paris");
});

test("a failed save is said and the button works again", async ({ page }) => {
  await awaAtTheStep(page);
  await page.route("**/rpc/account/setPreferences", (route) =>
    route.fulfill({
      status: 500,
      json: { json: { defined: false, code: "INTERNAL_SERVER_ERROR" } },
    }),
  );
  await openTheStep(page);
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("alert")).toContainText("Impossible d’enregistrer");
  await expect(page.getByRole("button", { name: "Continuer" })).toBeVisible();
});

test.describe("on a phone, in light and dark", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`fits 390 px in ${scheme}, with the list open too`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await awaAtTheStep(page);
      await page.emulateMedia({ colorScheme: scheme });
      await openTheStep(page);
      const fits = async () => {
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
      };
      await fits();
      expect(await seriousViolations(page)).toEqual([]);
      await page.getByRole("button", { name: /Fuseau horaire/ }).click();
      await page.keyboard.type("lom");
      await fits();
      expect(await seriousViolations(page)).toEqual([]);
      expect(await focusedTag(page)).toMatchObject({ tag: "input", role: "combobox" });
    });
  }
});
