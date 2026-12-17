import { expect, type Page, test } from "@playwright/test";
import { mockApi, PROJECT_ID } from "./api-mock.ts";

/**
 * The organization's desktop in the production build (KO-105): the first day with no project, the swap once there is
 * one, the expired GitHub token in the bell, the keyboard and the phone. The API is mocked.
 */
const ORG = {
  id: "org-1",
  name: "Atelier Lumière",
  slug: "atelier",
  logo: null,
  logoColor: null,
  role: "owner",
  projectCount: 0,
  lastOpenedAt: null,
  hasAiKey: true,
};

const me = (projectCount: number) => ({
  user: { id: "user-1", name: "Awa Diallo", email: "awa@example.com", image: null },
  organizations: [{ ...ORG, projectCount }],
  activeOrganizationId: "org-1",
  preferences: { locale: null, timeZone: null, timeZoneAutomatic: true, formatRegion: null },
});

const PROJECT = {
  id: PROJECT_ID,
  name: "Portail de réservation",
  repoOwner: "atelier",
  repoName: "portail",
  branch: "main",
};

const TEAM = {
  count: 2,
  people: [
    { id: "u1", name: "Awa Diallo", role: "owner" },
    { id: "u2", name: "Moussa Keita", role: "dev" },
  ],
  clients: [],
  clientCount: 0,
};

const USAGE = {
  month: "2026-02",
  tokens: 0,
  inputTokens: 0,
  outputTokens: 0,
  calls: 0,
  costMicroUsd: 0,
  capMicroUsd: null,
  keyProvider: "anthropic",
  plannedTokens: null,
  leadingProject: null,
};

const github = (tokenExpiredAt: string | null, mode = "github") => ({
  mode,
  configured: true,
  installations: [
    {
      installationId: 4_242_001,
      accountLogin: "atelier-lumiere",
      accountType: "Organization",
      tokenExpiredAt,
    },
  ],
});

async function openDesktop(
  page: Page,
  options: {
    projects: readonly unknown[];
    expired?: boolean;
    mode?: string;
    notifications?: unknown;
  },
) {
  await mockApi(page, {
    answers: {
      "me/get": me(options.projects.length),
      "projects/list": options.projects,
      "team/summary": TEAM,
      "agent/monthlyUsage": USAGE,
      "settings/getGithub": github(
        options.expired ? "2026-02-12T09:02:00.000Z" : null,
        options.mode,
      ),
      ...(options.notifications ? { "notifications/list": options.notifications } : {}),
    },
  });
  await page.goto("/");
}

test("with no project, Getting started shows, then gives way to the projects' decisions", async ({
  page,
}) => {
  await openDesktop(page, { projects: [] });
  await expect(page.getByRole("region", { name: "Getting started" })).toBeVisible();
  await expect(page.getByRole("region", { name: "To decide in your projects" })).toHaveCount(0);
  const projects = page.getByRole("navigation", { name: "The organization’s projects" });
  await expect(projects.getByRole("button")).toHaveCount(1);
  await expect(projects.getByText("Start here")).toBeVisible();
  // No dock-less temporary page: the organization's dock is there.
  const dock = page.getByRole("navigation", { name: "Dock" });
  for (const name of ["Team", "Agents", "Activity", "Settings"])
    await expect(dock.getByRole("button", { name })).toBeVisible();

  // The first project exists: the card gives way.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await openDesktop(page, { projects: [PROJECT] });
  await expect(page.getByRole("region", { name: "To decide in your projects" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Getting started" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "The organization’s projects" })).toContainText(
    "Portail de réservation",
  );
});

test("an expired GitHub token is in the bell, and opens GitHub in Settings to renew it", async ({
  page,
}) => {
  await openDesktop(page, {
    projects: [PROJECT],
    expired: true,
    notifications: {
      items: [
        {
          id: "0d1e0000-0000-4000-8000-000000000103",
          app: "settings",
          path: "/github",
          projectId: null,
          message: { key: "kit.notification.githubExpired", params: {} },
          detail: { key: "kit.notification.detail.githubExpired", params: {} },
          createdAt: "2026-02-12T09:02:00.000Z",
          read: false,
        },
      ],
      unread: 1,
      hasMore: false,
    },
  });
  // The decision line says where to renew it.
  await expect(page.getByText("Reconnect GitHub", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Notifications/ }).click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await panel.getByRole("button", { name: /The GitHub token has expired/ }).click();
  const settings = page.getByRole("region", { name: "Settings", exact: true });
  await expect(settings.getByRole("heading", { name: "GitHub" })).toBeVisible();
  await expect(settings.getByText(/token expired/)).toBeVisible();
  await expect(settings.getByRole("button", { name: "Reconnect" })).toBeVisible();
});

test("without the GitHub app (local mode) there is no token to renew, as Settings says", async ({
  page,
}) => {
  await openDesktop(page, { projects: [PROJECT], expired: true, mode: "local" });
  const decide = page.getByRole("region", { name: "To decide in your projects" });
  await expect(decide).toBeVisible();
  await expect(decide.getByText("Reconnect GitHub", { exact: true })).toHaveCount(0);
});

test("by keyboard alone: a project tile opens its project, the breadcrumb comes back", async ({
  page,
}) => {
  await openDesktop(page, { projects: [PROJECT] });
  const tile = page
    .getByRole("navigation", { name: "The organization’s projects" })
    .getByRole("button", { name: /Portail de réservation/ });
  await tile.focus();
  await expect(tile).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`[?&]p=${PROJECT_ID}`));
  const crumb = page.getByRole("button", { name: "Atelier Lumière, organization’s desktop" });
  await crumb.focus();
  await page.keyboard.press("Enter");
  await expect(page).not.toHaveURL(/[?&]p=/);
  await expect(page.getByRole("region", { name: "To decide in your projects" })).toBeVisible();
});

test("on a phone the cards stack and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDesktop(page, { projects: [PROJECT] });
  const decide = page.getByRole("region", { name: "To decide in your projects" });
  const team = page.getByRole("region", { name: "Team" });
  await expect(decide).toBeVisible();
  await expect(team).toBeVisible();
  const [a, b] = await Promise.all([decide.boundingBox(), team.boundingBox()]);
  expect(b?.y ?? 0).toBeGreaterThan((a?.y ?? 0) + (a?.height ?? 0) - 1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  // The dock fits in the screen, with air on both sides.
  const dock = await page.getByRole("navigation", { name: "Dock" }).boundingBox();
  expect(dock?.x ?? -1).toBeGreaterThanOrEqual(4);
  expect((dock?.x ?? 0) + (dock?.width ?? 0)).toBeLessThanOrEqual(386);
});

test("inside a project, the organization's usage and GitHub are not asked for", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await openDesktop(page, { projects: [PROJECT] });
  await expect(page.getByRole("region", { name: "To decide in your projects" })).toBeVisible();
  expect(asked).toContain("/rpc/agent/monthlyUsage");
  asked.length = 0;
  await page.goto(`/?p=${PROJECT_ID}`);
  await expect(page.getByRole("navigation", { name: "Dock" })).toBeVisible();
  expect(asked.filter((path) => /monthlyUsage|getGithub/.test(path))).toEqual([]);
});
