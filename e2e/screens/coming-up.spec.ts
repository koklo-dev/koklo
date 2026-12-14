import { expect, test } from "@playwright/test";

/**
 * KO-012 acceptance: an app opens before its stage, on its coming-up screen, never behind a padlock. It runs on
 * `/dev/shell` (`?stage=idee`: a project whose idea is not published yet), with the demo modules of the boards.
 */

test("Tickets opens on its coming-up screen, with a button to Idea, in a project without a published idea", async ({
  page,
}) => {
  await page.goto("/dev/shell?stage=idee");
  await page
    .getByRole("navigation", { name: "Dock" })
    .getByRole("button", { name: "Tickets", exact: true })
    .click();
  const window = page.getByRole("region", { name: "Tickets", exact: true });
  await expect(window.getByText("Il faudra d’abord cadrer l’idée.")).toBeVisible();
  await expect(
    window.getByText("Ici, la version signée devient des tickets et des sprints."),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Dans Tickets" }).getByText("Après l’idée"),
  ).toBeVisible();

  // No padlock anywhere: the Material Symbols icons on the page are none of the lock family.
  const icons = await page.locator(".ko-icon").allTextContents();
  expect(icons.length).toBeGreaterThan(0);
  expect(icons.filter((name) => /^lock(_|$)/.test(name.trim()))).toEqual([]);

  await window.getByRole("button", { name: "Ouvrir l’Idée", exact: true }).click();
  await expect(page.getByRole("region", { name: "Idée", exact: true })).toBeVisible();
});

test("Tickets points to the next step once the idea is published", async ({ page }) => {
  await page.goto("/dev/shell");
  await page
    .getByRole("navigation", { name: "Dock" })
    .getByRole("button", { name: "Tickets", exact: true })
    .click();
  const window = page.getByRole("region", { name: "Tickets", exact: true });
  await expect(window.getByText("Il faudra d’abord que Marie signe la version.")).toBeVisible();
  await expect(window.getByText("Il faudra d’abord cadrer l’idée.")).toHaveCount(0);
});
