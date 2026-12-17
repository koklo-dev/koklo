import { expect, type Locator, type Page, test } from "@playwright/test";

/**
 * The desktop with the keyboard alone (KO-025), on the demo desktop of /dev/shell (French, as the boards). Idea is a
 * demo module there: its window holds a page to write the idea on.
 */

type Zone = "skip" | "top" | "left" | "desktop" | "window" | "dock" | "other";

/** Which part of the desktop has keyboard focus. */
function zoneOfFocus(page: Page): Promise<Zone> {
  return page.evaluate(() => {
    const active = document.activeElement;
    if (!active) return "other";
    if (active.closest(".ko-shell-skip")) return "skip";
    if (active.closest(".ko-shell-top-bar")) return "top";
    if (active.closest(".ko-shell-left-bar")) return "left";
    if (active.closest(".ko-shell-desktop")) return "desktop";
    if (active.closest(".ko-shell-window")) return "window";
    if (active.closest(".ko-shell-dock")) return "dock";
    return "other";
  });
}

/** Presses Tab (Shift+Tab backward) until the target has focus; returns the parts of the desktop crossed. */
async function tabTo(page: Page, target: Locator, backward = false): Promise<Zone[]> {
  const zones: Zone[] = [];
  for (let step = 0; step < 80; step++) {
    if (await target.evaluate((element) => element === document.activeElement)) return zones;
    await page.keyboard.press(backward ? "Shift+Tab" : "Tab");
    const zone = await zoneOfFocus(page);
    if (zones.at(-1) !== zone) zones.push(zone);
  }
  throw new Error("Tab never reached the target");
}

const dock = (page: Page) => page.getByRole("navigation", { name: "Dock" });
const desktop = (page: Page) => page.getByRole("main", { name: "Bureau" });
const windowOf = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/dev/shell");
  await dock(page).waitFor();
});

test("a person opens Idea, writes, closes it and is back on its tile, with the keyboard alone", async ({
  page,
}) => {
  const tile = desktop(page).getByRole("button", { name: "Idée", exact: true });
  await tabTo(page, tile);
  await page.keyboard.press("Enter");

  const idea = windowOf(page, "Idée");
  await expect(idea).toBeVisible();
  await expect(idea).toBeFocused();
  const text = idea.getByRole("textbox", { name: "Votre idée" });
  await tabTo(page, text);
  await page.keyboard.type("Réserver un soin en ligne, sans appeler le salon.");
  await expect(text).toHaveValue("Réserver un soin en ligne, sans appeler le salon.");

  await tabTo(page, idea.getByRole("button", { name: "Fermer", exact: true }), true);
  await page.keyboard.press("Enter");
  await expect(idea).toHaveCount(0);
  await expect(tile).toBeFocused();
});

test("Tab goes from Skip to content and the top bar, to the desktop, then to the dock", async ({
  page,
}) => {
  await page.keyboard.press("Tab");
  const skip = page.getByRole("button", { name: "Aller au contenu" });
  await expect(skip).toBeFocused();
  // Hidden until it has focus, then shown.
  expect((await skip.boundingBox())?.width ?? 0).toBeGreaterThan(40);
  const zones = await tabTo(page, dock(page).getByRole("button", { name: "Koklo", exact: true }));
  expect(zones).toEqual(["top", "desktop", "dock"]);
});

test("Skip to content goes straight to the desktop, or to the window in front", async ({
  page,
}) => {
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(desktop(page)).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await zoneOfFocus(page)).toBe("desktop");

  await dock(page).getByRole("button", { name: "Versions", exact: true }).click();
  await page.getByRole("button", { name: "Koklo, revenir au bureau" }).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(windowOf(page, "Versions")).toBeFocused();
});

test("⌘K opens search and Escape closes it; ⌘J opens Koklo and Escape closes it, focus back", async ({
  page,
}) => {
  const tile = desktop(page).getByRole("button", { name: "Idée", exact: true });
  await tabTo(page, tile);
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: "Rechercher" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("combobox", { name: "Rechercher" })).toHaveCount(0);
  await expect(tile).toBeFocused();

  await page.keyboard.press("Control+j");
  const koklo = page.getByRole("complementary", { name: "Koklo" });
  await expect(koklo).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(koklo).toHaveCount(0);
  await expect(tile).toBeFocused();
});

test("Ctrl+` brings the next window to the front and focuses it", async ({ page }) => {
  await dock(page).getByRole("button", { name: "Idée", exact: true }).click();
  await dock(page).getByRole("button", { name: "Versions", exact: true }).click();
  await expect(windowOf(page, "Versions")).toBeFocused();
  await page.keyboard.press("Control+Backquote");
  await expect(windowOf(page, "Idée")).toBeFocused();
  await expect(windowOf(page, "Idée")).toHaveClass(/is-focused/);
  await page.keyboard.press("Control+Backquote");
  await expect(windowOf(page, "Versions")).toBeFocused();
});

test("in full screen, the dock comes back when keyboard focus reaches it", async ({ page }) => {
  await dock(page).getByRole("button", { name: "Versions", exact: true }).click();
  await page.getByRole("button", { name: "Plein écran", exact: true }).click();
  const hint = page.getByRole("button", { name: "Compris" });
  if (await hint.isVisible()) await hint.click();
  await page.mouse.move(720, 450);
  await windowOf(page, "Versions").focus();
  await expect(dock(page)).toHaveAttribute("data-state", "hidden");
  await tabTo(page, dock(page).getByRole("button", { name: "Koklo", exact: true }));
  await expect(dock(page)).toHaveAttribute("data-state", "shown");
});

for (const [theme, ring] of [
  ["light", "rgb(91, 63, 217)"],
  ["dark", "rgb(155, 135, 255)"],
] as const) {
  test(`keyboard focus is drawn in the ring colour in ${theme} mode`, async ({ page }) => {
    await page.goto(`/dev/shell?theme=${theme}`);
    await dock(page).waitFor();
    for (const target of [
      desktop(page).getByRole("button", { name: "Idée", exact: true }),
      dock(page).getByRole("button", { name: "Koklo", exact: true }),
      page.getByRole("button", { name: "Koklo, revenir au bureau" }),
    ]) {
      await tabTo(page, target);
      const outline = await target.evaluate((element) => {
        const style = getComputedStyle(element);
        return { style: style.outlineStyle, width: style.outlineWidth, color: style.outlineColor };
      });
      expect(outline).toEqual({ style: "solid", width: "2px", color: ring });
    }
  });
}

test.describe("the organization's desktop (KO-105)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dev/shell?view=org");
    await dock(page).waitFor();
  });

  test("a card's button opens its app by keyboard; the window takes focus and closing it gives it back", async ({
    page,
  }) => {
    const invite = page.getByRole("region", { name: "Équipe" }).getByRole("button", {
      name: "Inviter",
    });
    await tabTo(page, invite);
    await page.keyboard.press("Enter");
    // The Team app is coming: its window says so, and holds focus.
    // The card of the same name is a region too: the window is the only one with the window's frame.
    const team = page.locator(".ko-shell-window");
    await expect(team).toBeVisible();
    await expect(team).toBeFocused();
    await expect(
      team.getByText("Cette app arrive dans une prochaine version de Koklo."),
    ).toBeVisible();
    await tabTo(page, team.getByRole("button", { name: "Fermer", exact: true }), true);
    await page.keyboard.press("Enter");
    await expect(team).toHaveCount(0);
    await expect(invite).toBeFocused();
  });

  test("the project icons and the new project tile are reached by Tab, in order", async ({
    page,
  }) => {
    const projects = page.getByRole("navigation", { name: "Projets de l’organisation" });
    const buttons = projects.getByRole("button");
    await tabTo(page, buttons.first());
    for (let index = 1; index < (await buttons.count()); index++) {
      await page.keyboard.press("Tab");
      await expect(buttons.nth(index)).toBeFocused();
    }
    await expect(buttons.last()).toContainText("Nouveau projet");
  });
});
