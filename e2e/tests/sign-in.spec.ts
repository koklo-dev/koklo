import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/**
 * Sign in with an email link or GitHub (KO-101), in the production build with the API mocked: the address, the
 * "Vérifiez votre boîte mail" screen, the code typed by hand, the expired link, GitHub's cancelled and error states,
 * in light, dark and on a phone, with axe (colour contrast included: this is a real browser).
 */

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const FAILING = new Set(["serious", "critical"]);

interface Calls {
  readonly links: Record<string, unknown>[];
  readonly codes: Record<string, unknown>[];
  readonly social: Record<string, unknown>[];
}

async function signedOut(
  page: Page,
  otp: { status: number; body: unknown } = { status: 400, body: { code: "INVALID_OTP" } },
) {
  const calls: Calls = { links: [], codes: [], social: [] };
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
  await page.route("**/api/auth/sign-in/magic-link", (route) => {
    calls.links.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: true } });
  });
  await page.route("**/api/auth/sign-in/email-otp", (route) => {
    calls.codes.push(route.request().postDataJSON());
    return route.fulfill({ status: otp.status, json: otp.body });
  });
  await page.route("**/api/auth/sign-in/social", (route) => {
    calls.social.push(route.request().postDataJSON());
    return route.fulfill({
      json: { url: `${new URL(route.request().url()).origin}/github-login`, redirect: true },
    });
  });
  await page.route("**/github-login", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>GitHub</title><h1>GitHub</h1>" }),
  );
  return calls;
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

test("a person without GitHub gets a link, then types the code from her phone", async ({
  page,
}) => {
  const calls = await signedOut(page, { status: 200, body: { token: "t", user: {} } });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Koklo" })).toBeVisible();
  // The address comes first, GitHub second.
  const form = await page.getByLabel("Your email address").boundingBox();
  const github = await page.getByRole("button", { name: "Continue with GitHub" }).boundingBox();
  expect(form?.y).toBeLessThan(github?.y ?? 0);
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByLabel("Your email address").fill("awa@atelier-lumiere.fr");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your mailbox" })).toBeVisible();
  expect(calls.links).toEqual([
    { email: "awa@atelier-lumiere.fr", callbackURL: "/", errorCallbackURL: "/" },
  ]);
  await expect(page.getByRole("button", { name: /^Resend in \d+ s$/ })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  // Typing six digits, one after the other, fills the boxes, then the code goes to the server.
  await page.getByLabel("Digit 1 of 6").focus();
  await page.keyboard.type("271604");
  await expect(page.getByLabel("Digit 6 of 6")).toHaveValue("4");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect.poll(() => calls.codes.length).toBe(1);
  expect(calls.codes[0]).toEqual({ email: "awa@atelier-lumiere.fr", otp: "271604" });
});

test("a wrong code is said, and the boxes show it", async ({ page }) => {
  await signedOut(page);
  await page.goto("/");
  await page.getByLabel("Your email address").fill("awa@example.com");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.getByLabel("Digit 1 of 6").focus();
  await page.keyboard.type("482931");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toContainText("2 tries are left");
  await expect(page.getByLabel("Digit 1 of 6")).toHaveAttribute("aria-invalid", "true");
  expect(await seriousViolations(page)).toEqual([]);
});

test("Change address brings the form back", async ({ page }) => {
  await signedOut(page);
  await page.goto("/");
  await page.getByLabel("Your email address").fill("awa@example.com");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  // The keyboard lands in the first code box, then back in the address box.
  await expect(page.getByLabel("Digit 1 of 6")).toBeFocused();
  await page.getByRole("button", { name: "Change address" }).click();
  await expect(page.getByLabel("Your email address")).toBeFocused();
});

test("a link used twice or too late shows 'This link has expired' and a way to get another", async ({
  page,
}) => {
  const calls = await signedOut(page);
  await page.addInitScript(() =>
    window.localStorage.setItem("koklo.signIn.email", "awa@atelier-lumiere.fr"),
  );
  await page.goto("/?error=INVALID_TOKEN");
  await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Get a new link" })).toBeFocused();
  await expect(page.getByText("awa@atelier-lumiere.fr")).toBeVisible();
  // The reason is read once: the address is clean again.
  await expect.poll(() => new URL(page.url()).search).toBe("");
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByRole("button", { name: "Get a new link" }).click();
  await expect(page.getByRole("heading", { name: "Check your mailbox" })).toBeVisible();
  expect(calls.links).toHaveLength(1);
});

test("GitHub: cancelled comes back with a sentence and a retry that opens GitHub", async ({
  page,
}) => {
  const calls = await signedOut(page);
  await page.goto("/?error=access_denied");
  await expect(page.getByRole("status")).toContainText("Sign-in cancelled at GitHub.");
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole("button", { name: "Continue with GitHub" }).click();
  await expect(page).toHaveURL(/\/github-login$/);
  expect(calls.social).toEqual([{ provider: "github", callbackURL: "/", errorCallbackURL: "/" }]);
});

test("GitHub: an error says so and offers to try again", async ({ page }) => {
  await signedOut(page);
  await page.goto("/?error=unable_to_get_user_info");
  await expect(page.getByRole("alert")).toContainText("GitHub is not answering.");
  await expect(page.getByRole("button", { name: "Try GitHub again" })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});

test.describe("dark", () => {
  test.use({ colorScheme: "dark" });
  test("follows the system and passes the contrast checks", async ({ page }) => {
    await signedOut(page);
    await page.goto("/?error=access_denied");
    await expect(page.getByRole("status")).toBeVisible();
    const background = await page
      .locator(".signin-card")
      .evaluate((card) => getComputedStyle(card).backgroundColor);
    expect(background).toBe("rgb(27, 26, 34)");
    expect(await seriousViolations(page)).toEqual([]);
    await page.getByLabel("Your email address").fill("awa@example.com");
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(page.getByRole("heading", { name: "Check your mailbox" })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });

  test("the switch in the corner changes the theme and remembers it", async ({ page }) => {
    await signedOut(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Switch to the light theme" }).click();
    await expect(page.locator(".signin-card")).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await page.reload();
    await expect(page.getByRole("button", { name: "Switch to the dark theme" })).toBeVisible();
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("every state fits the width, with targets of 24 px or more", async ({ page }) => {
    await signedOut(page);
    const fits = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      );
      for (const control of await page.locator("main button, main input, main a").all()) {
        const box = await control.boundingBox();
        if (box) expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
      }
    };
    await page.goto("/");
    await fits();
    expect(await seriousViolations(page)).toEqual([]);
    await page.getByLabel("Your email address").fill("awa@atelier-lumiere.fr");
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(page.getByLabel("Digit 6 of 6")).toBeVisible();
    await fits();
    expect(await seriousViolations(page)).toEqual([]);
    await page.goto("/?error=INVALID_TOKEN");
    await fits();
  });
});
