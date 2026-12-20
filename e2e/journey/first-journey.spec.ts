import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { MAIL_LOG } from "./constants.ts";

/**
 * Sprint 1's journey as Awa, against the real API, worker and database (no mock in the page, see `stack.ts`): she
 * asks for a sign-in link, reads it in the stub mailbox (the worker's terminal), confirms her language, creates her
 * organization, adds an AI key (checked by the simulated provider), creates her first project (a real bare
 * repository, made by the worker in `GIT_MODE=local`) and lands on its desktop.
 */
const EMAIL = "awa@atelier-lumiere.test";
const AI_KEY = "sk-ant-api03-JOURNEY-0000-4f2a";

/** The latest sign-in link sent to `email`: Koklo's emails are printed by the worker, one block each. */
async function signInLinkFor(email: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      () => {
        const blocks = readFileSync(MAIL_LOG, "utf8")
          .split("✉️")
          .filter((b) => b.includes(email));
        link = blocks.at(-1)?.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)?.[0];
        return link;
      },
      { message: `no sign-in email for ${email}`, timeout: 20_000 },
    )
    .toBeDefined();
  return link as string;
}

test("Awa signs in, sets up her organization and AI key, creates a project and lands on its desktop", async ({
  page,
}) => {
  test.setTimeout(90_000);

  // Sign in with an email link.
  await page.goto("/");
  await page.getByLabel("Your email address").fill(EMAIL);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your mailbox" })).toBeVisible();
  await page.goto(await signInLinkFor(EMAIL));

  // Welcome, then language and time (step 2).
  await expect(page.getByRole("heading", { name: /^Welcome/ })).toBeVisible();
  await page.getByRole("button", { name: "Start setting up" }).click();
  await expect(page.getByRole("heading", { name: "Language and time" })).toBeVisible();
  await expect(page.getByLabel("Koklo language")).toHaveValue("en");
  await page.getByRole("button", { name: "Continue" }).click();

  // Organization (step 3).
  await expect(page.getByRole("heading", { name: "Your organization" })).toBeVisible();
  await page.getByRole("textbox", { name: "Organization name" }).fill("Atelier Lumière");
  await expect(page.getByText("This address is free.")).toBeAttached();
  await page.getByRole("button", { name: "Continue" }).click();

  // AI key (step 4): checked by the simulated provider, saved encrypted, only its last four characters come back.
  await expect(page.getByRole("heading", { name: "An AI key for Koklo" })).toBeVisible();
  await page.getByLabel("Anthropic API key").fill(AI_KEY);
  await page.getByRole("button", { name: "Check the key" }).click();
  await expect(page.getByTestId("ai-key-hint")).toHaveText("4f2a");
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "Atelier Lumière is ready" })).toBeVisible();
  await page.getByRole("button", { name: "Open my desktop" }).click();

  // The organization's desktop on its first day, then the first project.
  await expect(page.getByRole("navigation", { name: "Dock" })).toBeVisible();
  await page
    .getByRole("navigation", { name: "The organization’s projects" })
    .getByRole("button")
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Project name").fill("Booking portal");
  await dialog.getByRole("button", { name: "Create the project" }).click();
  await expect(dialog.getByRole("heading", { name: "Booking portal is ready" })).toBeVisible({
    timeout: 30_000,
  });
  await dialog.getByRole("button", { name: "Open the project" }).click();

  // The project desktop, on its people (no client was named).
  await expect(page).toHaveURL(/[?&]p=[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: "Project people" })).toBeVisible();
  await expect(page.getByText("No client on this project yet.")).toBeVisible();

  // The Idea app is on the built desktop (modules are bundled, not only found in development) and opens on its need.
  await page.getByRole("button", { name: "Idea", exact: true }).click();
  await expect(page.getByRole("heading", { name: "The need" })).toBeVisible();
});
