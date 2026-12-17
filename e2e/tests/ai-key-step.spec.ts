import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { mockApi } from "./api-mock.ts";

/**
 * The AI key step and the ready screen (KO-104), in the production build with the API mocked: Awa has just created her
 * organization. Everything is done with the keyboard alone, light, dark and on a phone; the key is checked by a fake
 * provider (a key that contains `refused` is refused), and the test reads what was sent to the API.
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
const REFUSED =
  "Anthropic refuse cette clé. Vérifiez qu’elle est copiée en entier, ou créez-en une nouvelle.";
const GOOD_KEY = "sk-ant-api03-GOODKEY-0000-4f2a";

interface Sent {
  provider: string;
  apiKey: string;
  defaultModel: string | null;
  baseUrl: string | null;
}

/** Awa has no organization; creating one gives her one without a key; the fake provider answers `setAiKey`. */
async function awaCreatingHerOrganization(page: Page, options: { slowCheck?: boolean } = {}) {
  const sent: Sent[] = [];
  let organizations: unknown[] = [];
  let hasAiKey = false;
  await mockApi(page);
  await page.route("**/rpc/me/get", (route) =>
    route.fulfill({
      json: {
        json: {
          user: AWA,
          organizations: organizations.map((org) => ({ ...(org as object), hasAiKey })),
          activeOrganizationId: organizations.length > 0 ? "new-org" : null,
          preferences: CONFIRMED,
        },
        meta: [],
      },
    }),
  );
  await page.route("**/rpc/team/checkSlug", (route) => {
    const { json } = route.request().postDataJSON() as { json: { slug: string } };
    return route.fulfill({
      json: { json: { slug: json.slug, status: "free", suggestion: null }, meta: [] },
    });
  });
  await page.route("**/rpc/team/createOrganization", (route) => {
    const { json } = route.request().postDataJSON() as { json: { name: string; slug: string } };
    organizations = [
      {
        id: "new-org",
        name: json.name,
        slug: json.slug,
        logo: null,
        logoColor: null,
        role: "owner",
        projectCount: 0,
        lastOpenedAt: null,
      },
    ];
    return route.fulfill({ json: { json: { id: "new-org", ...json }, meta: [] } });
  });
  await page.route("**/rpc/settings/setAiKey", async (route) => {
    const { json } = route.request().postDataJSON() as { json: Sent };
    sent.push(json);
    if (options.slowCheck) await new Promise((resolve) => setTimeout(resolve, 600));
    if (json.apiKey.includes("refused")) {
      return route.fulfill({
        json: { json: { ok: false, reason: "refused", message: REFUSED }, meta: [] },
      });
    }
    if (json.apiKey.includes("down")) {
      return route.fulfill({
        status: 503,
        json: { json: { defined: false, code: "SERVICE_UNAVAILABLE", status: 503, message: "x" } },
      });
    }
    hasAiKey = true;
    return route.fulfill({
      json: {
        json: {
          ok: true,
          model: "claude-sonnet-5-5",
          sentence: "I am ready to help.",
          credential: {
            provider: json.provider,
            hint: json.apiKey.slice(-4),
            defaultModel: json.defaultModel,
            baseUrl: json.baseUrl,
            invalidated: false,
            updatedAt: "2026-03-03T14:30:00.000Z",
          },
        },
        meta: [],
      },
    });
  });
  return { sent };
}

/** Welcome, then the organization step, then the key step, all with the keyboard. */
async function openTheStep(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Bienvenue, Awa" })).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Votre organisation" })).toBeFocused();
  await page.getByRole("textbox", { name: "Nom de l’organisation" }).fill("Atelier Lumière");
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { name: "Une clé d’IA pour Koklo" })).toBeFocused();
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

const keyField = (page: Page) => page.getByLabel("Clé API Anthropic");

test("a good key is checked and saved with the keyboard, then the ready screen opens the desktop", async ({
  page,
}) => {
  const { sent } = await awaCreatingHerOrganization(page);
  await openTheStep(page);
  await expect(page.getByText("Étape 4 sur 4")).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  // The providers are one stop (the chosen one), the key, then Plus tard and Vérifier la clé.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("radio", { name: /Anthropic/ })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(keyField(page)).toBeFocused();
  await page.keyboard.type(GOOD_KEY);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Plus tard" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Vérifier la clé" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect
    .poll(() => sent)
    .toEqual([{ provider: "anthropic", apiKey: GOOD_KEY, defaultModel: null, baseUrl: null }]);
  // Saved: only the last four characters remain on the screen, and the focus is on what comes next.
  await expect(
    page.getByText("Koklo a pu écrire une phrase de test avec cette clé."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Terminer" })).toBeFocused();
  await expect(page.getByTestId("ai-key-hint")).toHaveText("4f2a");
  await expect(keyField(page)).toHaveAccessibleDescription(/Se termine par 4f2a/);
  expect(await page.content()).not.toContain("GOODKEY");
  await expect(page.getByText("claude-sonnet-5-5", { exact: true })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Atelier Lumière est prête" })).toBeFocused();
  await expect(page.getByText("awa@atelier-lumiere.fr")).toBeVisible();
  await expect(page.getByText("Français · Paris")).toBeVisible();
  await expect(page.getByText("atelier-lumiere", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Anthropic", { exact: true })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Ouvrir mon bureau" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("navigation", { name: "Dock" })).toBeVisible();
  await expect(page.locator("main[tabindex='-1']")).toBeFocused();
});

test("a refused key shows the plain sentence on the key, saves nothing and can be retried", async ({
  page,
}) => {
  const { sent } = await awaCreatingHerOrganization(page);
  await openTheStep(page);
  await keyField(page).fill("sk-ant-refused-0000-4f2a");
  await page.getByRole("button", { name: "Vérifier la clé" }).click();

  await expect(page.getByText(REFUSED)).toBeVisible();
  await expect(keyField(page)).toBeFocused();
  await expect(keyField(page)).toHaveAttribute("aria-invalid", "true");
  // Still the step with its two ways out: no Terminer, no ready screen.
  await expect(page.getByRole("button", { name: "Terminer" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Plus tard" })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  // Typing again clears the sentence; a good key then passes.
  await page.keyboard.press("Control+A");
  await page.keyboard.type(GOOD_KEY);
  await expect(page.getByText(REFUSED)).toBeHidden();
  await page.getByRole("button", { name: "Vérifier la clé" }).click();
  await expect(page.getByRole("button", { name: "Terminer" })).toBeFocused();
  expect(sent.map((call) => call.apiKey)).toEqual(["sk-ant-refused-0000-4f2a", GOOD_KEY]);
});

test("an empty key is said and takes the focus; the API is not called", async ({ page }) => {
  const { sent } = await awaCreatingHerOrganization(page);
  await openTheStep(page);
  await page.getByRole("button", { name: "Vérifier la clé" }).click();
  await expect(page.getByText("Collez votre clé pour la vérifier.")).toBeVisible();
  await expect(keyField(page)).toBeFocused();
  expect(sent).toEqual([]);
});

test("when the check cannot happen, she is told to retry and keeps what she typed", async ({
  page,
}) => {
  await awaCreatingHerOrganization(page);
  await openTheStep(page);
  await keyField(page).fill("sk-ant-down-0000-4f2a");
  await page.getByRole("button", { name: "Vérifier la clé" }).click();
  await expect(
    page.getByText("La vérification n’a pas pu avoir lieu. Réessayez dans un instant."),
  ).toBeVisible();
  await expect(keyField(page)).toBeFocused();
  await expect(keyField(page)).toHaveValue("sk-ant-down-0000-4f2a");
});

test("Plus tard lands on the desktop, and Koklo says it needs a key when it is opened", async ({
  page,
}) => {
  const { sent } = await awaCreatingHerOrganization(page);
  await openTheStep(page);
  await page.getByRole("button", { name: "Plus tard" }).click();
  await expect(page.getByRole("navigation", { name: "Dock" })).toBeVisible();
  await expect(page.locator("main[tabindex='-1']")).toBeFocused();
  expect(sent).toEqual([]);

  await page
    .getByRole("navigation", { name: "Dock" })
    .getByRole("button", { name: "Koklo", exact: true })
    .click();
  const panel = page.getByRole("complementary", { name: "Koklo" });
  await expect(
    panel.getByText("Koklo a besoin d’une clé d’IA pour écrire avec vous."),
  ).toBeVisible();
  await expect(panel.getByRole("button", { name: "Ajouter une clé d’IA" })).toBeVisible();
});

test("a member without the right is told whom to ask, not offered the key", async ({ page }) => {
  await mockApi(page, {
    answers: {
      "me/get": {
        user: AWA,
        organizations: [
          {
            id: "org-1",
            name: "Atelier Lumière",
            slug: "atelier-lumiere",
            logo: null,
            logoColor: null,
            role: "dev",
            projectCount: 1,
            lastOpenedAt: null,
            hasAiKey: false,
          },
        ],
        activeOrganizationId: "org-1",
        preferences: CONFIRMED,
      },
    },
  });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Dock" })
    .getByRole("button", { name: "Koklo", exact: true })
    .click();
  const panel = page.getByRole("complementary", { name: "Koklo" });
  await expect(panel.getByText("Demandez à un propriétaire ou à un administrateur")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Ajouter une clé d’IA" })).toHaveCount(0);
});

test("Koklo's panel keeps its place when the organization has a key", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Dock" })
    .getByRole("button", { name: "Koklo", exact: true })
    .click();
  await expect(
    page.getByRole("complementary", { name: "Koklo" }).getByText("Koklo a besoin d’une clé d’IA"),
  ).toHaveCount(0);
});

test("a server of her own asks for its address and a model, and sends them with the key", async ({
  page,
}) => {
  const { sent } = await awaCreatingHerOrganization(page);
  await openTheStep(page);
  await page.locator("label", { hasText: "Votre serveur" }).click();
  await expect(page.getByRole("radio", { name: /Votre serveur/ })).toBeChecked();
  await page.getByRole("button", { name: "Vérifier la clé" }).click();
  await expect(page.getByText("Collez votre clé pour la vérifier.")).toBeVisible();
  await page.getByLabel("Clé d’accès de votre serveur").fill("local-key-0000-9999");
  await page.getByRole("button", { name: "Vérifier la clé" }).click();
  await expect(page.getByText("Donnez l’adresse du serveur et le nom du modèle.")).toBeVisible();
  await expect(page.getByLabel("Adresse du serveur")).toBeFocused();
  expect(sent).toEqual([]);
  await page.getByLabel("Adresse du serveur").fill("https://llm.example.test/v1");
  await page.getByLabel("Modèle", { exact: true }).fill("local-1");
  await page.getByRole("button", { name: "Vérifier la clé" }).click();
  await expect(page.getByRole("button", { name: "Terminer" })).toBeFocused();
  expect(sent).toEqual([
    {
      provider: "openai_compatible",
      apiKey: "local-key-0000-9999",
      defaultModel: "local-1",
      baseUrl: "https://llm.example.test/v1",
    },
  ]);
});

test("choosing another provider with the arrow keys clears the key and changes its label", async ({
  page,
}) => {
  await awaCreatingHerOrganization(page);
  await openTheStep(page);
  await keyField(page).fill("typed-for-anthropic");
  await page.getByRole("radio", { name: /Anthropic/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "OpenAI", exact: true })).toBeChecked();
  await expect(page.getByLabel("Clé API OpenAI")).toHaveValue("");
});

test("dark and on a phone, the step and the ready screen stay readable without scrolling sideways", async ({
  page,
}) => {
  await awaCreatingHerOrganization(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openTheStep(page);
  await keyField(page).fill("sk-ant-refused-0000-4f2a");
  await page.getByRole("button", { name: "Vérifier la clé" }).click();
  await expect(page.getByText(REFUSED)).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expect(page.getByRole("button", { name: "Vérifier la clé" })).toBeInViewport();

  await keyField(page).fill(GOOD_KEY);
  await page.getByRole("button", { name: "Vérifier la clé" }).click();
  await expect(page.getByRole("button", { name: "Terminer" })).toBeVisible();
  // The last four characters are in view on a phone, inside the key's box (no scrolling value).
  const hint = page.getByTestId("ai-key-hint");
  await expect(hint).toHaveText("4f2a");
  await expect(hint).toBeInViewport({ ratio: 1 });
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Terminer" }).click();
  await expect(page.getByRole("heading", { name: "Atelier Lumière est prête" })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("a server of her own: the card grows the page and the footer follows it, never overlapping", async ({
  page,
}) => {
  await awaCreatingHerOrganization(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTheStep(page);
  await page.locator("label", { hasText: "Votre serveur" }).click();
  await expect(page.getByLabel("Adresse du serveur")).toBeVisible();
  const card = await page.locator(".aistep-card").boundingBox();
  const footer = await page.locator(".signin-foot").boundingBox();
  if (!card || !footer) throw new Error("card or footer not found");
  expect(footer.y).toBeGreaterThanOrEqual(card.y + card.height);
});
