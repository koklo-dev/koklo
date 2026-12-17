import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { mockApi } from "./api-mock.ts";

/**
 * The organization step of the onboarding (KO-103), in the production build with the API mocked: Awa has confirmed her
 * language and time zone and has no organization yet. Everything is done with the keyboard alone, light, dark and on a
 * phone.
 */

test.use({ locale: "fr-FR", timezoneId: "Europe/Paris" });

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const FAILING = new Set(["serious", "critical"]);
const AWA = { id: "awa", name: "Awa Diallo", email: "awa@atelier-lumiere.fr", image: null };
const CONFIRMED = {
  locale: "fr-FR",
  timeZone: "Europe/Paris",
  timeZoneAutomatic: true,
  formatRegion: "FR",
};
/** A 4 × 4 red PNG: the logo's colour is then known. */
const RED_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEklEQVR4nGP4z8DwHxkzkC4AADxAH+HggXe0AAAAAElFTkSuQmCC",
  "base64",
);

interface Created {
  name: string;
  slug: string;
  defaultLocale?: string;
  logo?: string;
  logoColor?: string;
}

/** Awa with no organization; `atelier-lumiere` is taken (suggestion `atelier-lumiere-paris`); creation is recorded. */
async function awaAtTheStep(page: Page, options: { raceOnCreate?: boolean } = {}) {
  const created: Created[] = [];
  const checked: string[] = [];
  let organizations: unknown[] = [];
  let preferences: object = CONFIRMED;
  await mockApi(page);
  await page.route("**/rpc/me/get", (route) =>
    route.fulfill({
      json: {
        json: {
          user: AWA,
          organizations,
          activeOrganizationId: organizations.length > 0 ? "new-org" : null,
          preferences,
        },
        meta: [],
      },
    }),
  );
  await page.route("**/rpc/account/setPreferences", (route) => {
    const { json } = route.request().postDataJSON() as { json: object };
    preferences = json;
    return route.fulfill({ json: { json: { ...json, formatRegion: "FR" }, meta: [] } });
  });
  await page.route("**/rpc/team/checkSlug", (route) => {
    const { json } = route.request().postDataJSON() as { json: { slug: string } };
    checked.push(json.slug);
    const taken = json.slug === "atelier-lumiere";
    return route.fulfill({
      json: {
        json: {
          slug: json.slug,
          status: taken ? "taken" : "free",
          suggestion: taken ? "atelier-lumiere-paris" : null,
        },
        meta: [],
      },
    });
  });
  await page.route("**/rpc/team/createOrganization", (route) => {
    const { json } = route.request().postDataJSON() as { json: Created };
    if (options.raceOnCreate && json.slug === "atelier-nord") {
      return route.fulfill({
        status: 409,
        json: {
          json: {
            defined: true,
            code: "CONFLICT",
            status: 409,
            message: "taken",
            data: { key: "kit.error.slugTaken" },
          },
          meta: [],
        },
      });
    }
    created.push(json);
    organizations = [
      {
        id: "new-org",
        name: json.name,
        slug: json.slug,
        logo: json.logo ?? null,
        logoColor: json.logoColor ?? null,
        role: "owner",
        projectCount: 0,
        lastOpenedAt: null,
        hasAiKey: false,
      },
    ];
    return route.fulfill({
      json: {
        json: {
          id: "new-org",
          name: json.name,
          slug: json.slug,
          defaultLocale: json.defaultLocale ?? "fr-FR",
          defaultTimeZone: "Europe/Paris",
        },
        meta: [],
      },
    });
  });
  return { created, checked };
}

/** The step, reached from the welcome with the keyboard (her language and time zone are already confirmed). */
async function openTheStep(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Bienvenue, Awa" })).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Votre organisation" })).toBeFocused();
}

async function seriousViolations(page: Page): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations
    .filter((violation) => FAILING.has(violation.impact ?? ""))
    .map(
      (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(", ")}`,
    );
}

const address = (page: Page) => page.getByRole("textbox", { name: /^Adresse/ });

test("the address follows the name, and a free one creates the organization with the keyboard", async ({
  page,
}) => {
  const { created } = await awaAtTheStep(page);
  await openTheStep(page);
  await expect(page.getByText("Étape 3 sur 4")).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  // Logo button, name, address, language, then Retour and Continuer: the focus starts at the title.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Ajouter le logo" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("textbox", { name: "Nom de l’organisation" })).toBeFocused();
  await page.keyboard.type("Atelier Nord");
  await expect(address(page)).toHaveValue("atelier-nord");
  await page.keyboard.press("Tab");
  await expect(address(page)).toBeFocused();
  await expect(page.getByText("Cette adresse est libre.")).toBeAttached();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Langue des projets")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Retour" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Continuer" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect.poll(() => created).toEqual([{ name: "Atelier Nord", slug: "atelier-nord" }]);
  // The organization exists: the onboarding goes on with the AI key (KO-104), its title takes the focus.
  await expect(page.getByRole("heading", { name: "Une clé d’IA pour Koklo" })).toBeFocused();
});

test("an address already taken is flagged with a suggestion that one key press accepts", async ({
  page,
}) => {
  const { created } = await awaAtTheStep(page);
  await openTheStep(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Atelier Lumière");
  await expect(address(page)).toHaveValue("atelier-lumiere");
  await expect(page.getByText("Cette adresse est déjà prise.")).toBeVisible();
  await expect(address(page)).toHaveAttribute("aria-invalid", "true");
  const suggestion = page.getByRole("button", { name: "Utiliser atelier-lumiere-paris" });
  await expect(suggestion).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  // Continuer does not create while the address is taken: the focus goes to the address.
  await page.getByRole("button", { name: "Continuer" }).press("Enter");
  await expect(address(page)).toBeFocused();
  expect(created).toEqual([]);

  await page.keyboard.press("Tab");
  await expect(suggestion).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(address(page)).toHaveValue("atelier-lumiere-paris");
  await expect(address(page)).toBeFocused();
  await expect(page.getByText("Cette adresse est déjà prise.")).toBeHidden();
  // Continuer waits for the check of the new address.
  await expect(page.getByText("Cette adresse est libre.")).toBeAttached();
  await page.getByRole("button", { name: "Continuer" }).press("Enter");
  await expect
    .poll(() => created)
    .toEqual([{ name: "Atelier Lumière", slug: "atelier-lumiere-paris" }]);
});

test("an address taken between the check and the creation is flagged again", async ({ page }) => {
  await awaAtTheStep(page, { raceOnCreate: true });
  await openTheStep(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Atelier Nord");
  await expect(page.getByText("Cette adresse est libre.")).toBeAttached();
  await page.getByRole("button", { name: "Continuer" }).press("Enter");
  await expect(address(page)).toBeFocused();
  await expect(page.getByRole("heading", { name: "Votre organisation" })).toBeVisible();
});

test("a missing name is said and takes the focus", async ({ page }) => {
  const { created } = await awaAtTheStep(page);
  await openTheStep(page);
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByText("Donnez un nom à votre organisation.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nom de l’organisation" })).toBeFocused();
  expect(created).toEqual([]);
  await page.keyboard.type("A");
  await expect(page.getByText("Donnez un nom à votre organisation.")).toBeHidden();
  await address(page).fill("-");
  await address(page).blur();
  await expect(page.getByText(/Utilisez de 2 à 40 lettres minuscules/)).toBeVisible();
});

test("the project language and a logo go with the creation, the mark takes the logo's colour", async ({
  page,
}) => {
  const { created } = await awaAtTheStep(page);
  await openTheStep(page);
  await page.getByRole("textbox", { name: "Nom de l’organisation" }).fill("Studio Sud");
  await page.getByLabel("Langue des projets").selectOption("en");
  await page.getByTestId("logo-file").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: RED_PNG,
  });
  await expect(page.getByRole("button", { name: "Changer le logo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retirer le logo" })).toBeVisible();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect.poll(() => created.length).toBe(1);
  expect(created[0]).toMatchObject({
    name: "Studio Sud",
    slug: "studio-sud",
    defaultLocale: "en",
    logoColor: "#ff0000",
  });
  expect(created[0]?.logo).toMatch(/^data:image\/(webp|png|jpeg);base64,/);
});

test("a file that is not a picture is refused in words, and a logo can be removed", async ({
  page,
}) => {
  await awaAtTheStep(page);
  await openTheStep(page);
  await page.getByTestId("logo-file").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a picture"),
  });
  await expect(page.getByText("Choisissez une image PNG, JPEG ou WebP.")).toBeVisible();
  await page.getByTestId("logo-file").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: RED_PNG,
  });
  await page.getByRole("button", { name: "Retirer le logo" }).click();
  await expect(page.getByRole("button", { name: "Ajouter le logo" })).toBeFocused();
});

test("Retour reopens the language step and the organization comes back as it was typed", async ({
  page,
}) => {
  await awaAtTheStep(page);
  await openTheStep(page);
  await page.getByRole("textbox", { name: "Nom de l’organisation" }).fill("Studio Sud");
  await page.getByRole("button", { name: "Retour" }).click();
  await expect(page.getByRole("heading", { name: "Langue et heure" })).toBeFocused();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { name: "Votre organisation" })).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Nom de l’organisation" })).toHaveValue(
    "Studio Sud",
  );
  await expect(address(page)).toHaveValue("studio-sud");
});

test("dark and on a phone, the step stays readable, without scrolling sideways", async ({
  page,
}) => {
  await awaAtTheStep(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openTheStep(page);
  await page.getByRole("textbox", { name: "Nom de l’organisation" }).fill("Atelier Lumière");
  await expect(page.getByText("Cette adresse est déjà prise.")).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.getByRole("button", { name: "Continuer" })).toBeInViewport();
});

test("on a phone, the invalid address message keeps its icon beside the text", async ({ page }) => {
  await awaAtTheStep(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openTheStep(page);
  await address(page).fill("a");
  await address(page).blur();
  await page.evaluate(() => document.fonts.ready);
  const problem = page.locator(".orgstep-live .orgstep-problem");
  await expect(problem).toBeVisible();
  const icon = await problem.locator(".ko-icon").boundingBox();
  const text = await problem.locator(".orgstep-problem-text").boundingBox();
  const box = await problem.boundingBox();
  if (!icon || !text || !box) throw new Error("The message has no box");
  // Same line, the icon before the sentence, and the whole message inside the card.
  expect(icon.x + icon.width).toBeLessThanOrEqual(text.x + 1);
  expect(icon.y).toBeGreaterThanOrEqual(text.y - 1);
  expect(icon.y).toBeLessThan(text.y + 18);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  // The buttons are stacked in the focus order: Back above Continue.
  const back = await page.getByRole("button", { name: "Retour" }).boundingBox();
  const next = await page.getByRole("button", { name: "Continuer" }).boundingBox();
  if (!back || !next) throw new Error("The buttons have no box");
  expect(back.y).toBeLessThan(next.y);
});
