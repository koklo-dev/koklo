import { expect, test } from "@playwright/test";

/**
 * Menus and confirmations are mounted in the shell's own root, among the windows, the bars and Koklo's panel: they must
 * paint above all of them. Each click here is a real mouse click, which fails when something covers its target.
 */

test("a member's menu and the confirmation to remove them are on top of the Team window", async ({
  page,
}) => {
  await page.goto("/dev/shell?view=org&open=team&team=full");
  const team = page.getByRole("region", { name: "Équipe", exact: true });
  const rows = team.getByRole("row");
  await expect(rows.first()).toBeVisible();
  // The last member of the table: not the person looking, who can only leave.
  await rows
    .last()
    .getByRole("button", { name: /^Actions pour / })
    .click();
  await page.getByRole("menuitem", { name: "Retirer de l’équipe" }).click();
  const dialog = page.getByRole("alertdialog", { name: /de l’équipe \?$/ });
  await dialog.getByRole("button", { name: /^Retirer / }).click();
  await expect(dialog).toBeHidden();
  // The demo's data does not change; the window says the removal went through.
  await expect(team.getByText(/ne fait plus partie de l’équipe\.$/)).toBeVisible();
});

test("a menu of the top bar is on top of the window in front", async ({ page }) => {
  await page.goto("/dev/shell?open=project-info");
  await page.getByRole("button", { name: /changer de projet$/ }).click();
  const item = page.getByRole("menu").getByRole("menuitem").first();
  await item.click();
  await expect(page.getByRole("menu")).toBeHidden();
});
