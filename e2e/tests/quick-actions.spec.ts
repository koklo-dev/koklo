import { expect, type Page, test } from "@playwright/test";
import { CLIENT_DESKTOP, mockApi, PROJECT_ID } from "./api-mock.ts";

/**
 * The avatar's quick actions and the notification banner in the production build (KO-011): Do not disturb shows a
 * moon on the avatar and holds banners back; a client's panel has neither Organization nor My agents.
 */

const NOTIFICATION_ID = "0d1e0000-0000-4000-8000-000000000101";
const BANNER_TITLE = "Conflict to resolve on F-003";

/** One unread notification, announced on `/events` as soon as the desktop opens. */
const arriving = {
  answers: {
    "notifications/list": {
      items: [
        {
          id: NOTIFICATION_ID,
          app: "sync",
          path: null,
          projectId: null,
          message: { key: "kit.notification.syncConflict", params: { item: "F-003" } },
          detail: null,
          createdAt: new Date().toISOString(),
          read: false,
        },
      ],
      unread: 1,
      hasMore: false,
    },
  },
  events: [{ type: "notification.created", notificationId: NOTIFICATION_ID }],
};

const banner = (page: Page) => page.getByRole("status").filter({ hasText: BANNER_TITLE });

test("a new notification shows a banner", async ({ page }) => {
  await mockApi(page, arriving);
  await page.goto(`/?p=${PROJECT_ID}`);
  await expect(banner(page)).toBeVisible();
});

test("Do not disturb puts a moon on the avatar and shows no banner", async ({ page }) => {
  await mockApi(page, arriving);
  await page.goto(`/?p=${PROJECT_ID}`);
  await expect(banner(page)).toBeVisible();
  await page.getByRole("button", { name: "Close the notification" }).click();

  await page.getByRole("button", { name: "josias-koffi, quick actions" }).click();
  await page.getByRole("switch", { name: "Do not disturb" }).click();
  await page.keyboard.press("Escape");
  const avatar = page.getByRole("button", {
    name: "josias-koffi, quick actions, do not disturb on",
  });
  await expect(avatar).toBeVisible();
  await expect(avatar.locator(".ko-shell-avatar__moon")).toBeVisible();

  // The same notification arrives again once the setting is on: the bell counts it, no banner shows.
  await page.reload();
  await expect(page.getByRole("button", { name: "Notifications, 1 unread" })).toBeVisible();
  await expect(avatar.locator(".ko-shell-avatar__moon")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(banner(page)).toHaveCount(0);
});

test("a client's quick actions have neither Organization nor My agents", async ({ page }) => {
  await mockApi(page, {
    answers: {
      "desktop/get": CLIENT_DESKTOP,
      "me/get": {
        user: { id: "user-2", name: "Marie Lefèvre", email: "marie@example.com", image: null },
        organizations: [{ id: "org-1", name: "Salon Lumière", slug: "salon", role: "client" }],
        activeOrganizationId: "org-1",
        preferences: { locale: null, timeZone: null, timeZoneAutomatic: true, formatRegion: null },
      },
    },
  });
  await page.goto(`/?p=${PROJECT_ID}`);
  await page.getByRole("button", { name: "Marie Lefèvre, quick actions" }).click();
  const panel = page.getByRole("dialog", { name: "Quick actions" });
  await expect(panel.getByRole("button", { name: "My account" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(panel.getByRole("group", { name: "Organization" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "My agents" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Settings" })).toHaveCount(0);
});
