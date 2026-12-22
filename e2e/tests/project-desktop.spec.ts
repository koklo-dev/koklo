import { expect, type Page, test } from "@playwright/test";
import { CLIENT_DESKTOP, mockApi, PROJECT_ID } from "./api-mock.ts";

/**
 * The project desktop in the production build (KO-107): the project's name opens Project info on its overview, the
 * version badge follows it for the agency only, the window's sidebar says what the project is and how many people are on it,
 * and the dock keeps no tile for a window that has none. The API is mocked; the real one is checked by the API's own
 * tests and by hand on the seeded stack.
 */
const ME = (role: string) => ({
  user: { id: "user-1", name: "josias-koffi", email: "josias@example.com", image: null },
  organizations: [
    {
      id: "org-1",
      name: "Koklo",
      slug: "koklo",
      logo: null,
      logoColor: null,
      role,
      projectCount: 1,
      lastOpenedAt: null,
      hasAiKey: true,
    },
  ],
  activeOrganizationId: "org-1",
  preferences: { locale: null, timeZone: null, timeZoneAutomatic: true, formatRegion: null },
});

const crumbs = (page: Page) => page.getByRole("navigation", { name: "Where you are" });

test("a click on the project's name opens Project info on its overview, and again after another page", async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(`/?p=${PROJECT_ID}`);
  await crumbs(page).getByRole("button", { name: "Koklo spec, project info" }).click();
  const info = page.getByRole("region", { name: "Project info", exact: true });
  await expect(info).toBeVisible();
  await expect(info.getByRole("heading", { name: "Project overview" })).toBeVisible();
  await expect(info.getByText("Specs written with Koklo")).toBeVisible();
  await expect(page).toHaveURL(/[?&]w=project-info/);

  // The window had been left on another page: the name leads back to the overview, not to where it was.
  await page.getByRole("button", { name: /^People\b/ }).click();
  await expect(info.getByRole("heading", { name: "Project people" })).toBeVisible();
  await crumbs(page).getByRole("button", { name: "Koklo spec, project info" }).click();
  await expect(info.getByRole("heading", { name: "Project overview" })).toBeVisible();
});

test("the badge says the version and the stage, the window's sidebar its subtitle and the people count", async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(`/?p=${PROJECT_ID}&w=project-info&f=project-info`);
  await expect(crumbs(page)).toContainText("v0.1.0 · in framing");
  const bar = page.getByRole("navigation", { name: "In Project info" });
  await expect(bar.getByText("The project at a glance")).toBeVisible();
  await expect(bar.getByRole("button", { name: /^People\b/ })).toContainText("2");
  // Project info has no tile in the dock while its window is up.
  await expect(
    page.getByRole("navigation", { name: "Dock" }).getByRole("button", { name: "Project info" }),
  ).toHaveCount(0);
});

test("the client side sees no version, no stage and no Project info", async ({ page }) => {
  await mockApi(page, {
    answers: {
      "me/get": ME("client"),
      "desktop/get": CLIENT_DESKTOP,
      "projects/list": [
        {
          id: PROJECT_ID,
          name: "Koklo spec",
          repoOwner: "koklo-dev",
          repoName: "spec",
          branch: "main",
          description: null,
          contentLocale: "en",
          color: "#5b3fd9",
          version: null,
          stage: null,
        },
      ],
    },
  });
  await page.goto(`/?p=${PROJECT_ID}`);
  await expect(crumbs(page).getByText("Koklo spec")).toBeVisible();
  await expect(crumbs(page)).not.toContainText("v0.1.0");
  await expect(crumbs(page).getByRole("button", { name: /project info/i })).toHaveCount(0);
  await expect(page.getByRole("main", { name: "Desktop" })).not.toContainText(/framing|v0\.1/);
});

test("an Owner renames the project from the overview, and the top bar follows", async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(`/?p=${PROJECT_ID}&w=project-info&f=project-info`);
  const info = page.getByRole("region", { name: "Project info", exact: true });
  await info.getByRole("button", { name: "Edit" }).click();
  const name = info.getByRole("textbox", { name: "Project name" });
  await expect(name).toBeFocused();
  await name.fill("Koklo specs");
  const renamed = {
    id: PROJECT_ID,
    name: "Koklo specs",
    repoOwner: "koklo-dev",
    repoName: "spec",
    branch: "main",
    description: "Specs written with Koklo",
    contentLocale: "en",
    color: "#5b3fd9",
    version: "0.1.0",
    stage: "framing",
  };
  await page.route("**/rpc/projects/update", (route) =>
    route.fulfill({ json: { json: renamed, meta: [] } }),
  );
  await page.route("**/rpc/projects/list", (route) =>
    route.fulfill({ json: { json: [renamed], meta: [] } }),
  );
  await page.route("**/rpc/projects/get", (route) =>
    route.fulfill({ json: { json: renamed, meta: [] } }),
  );
  await info.getByRole("button", { name: "Save" }).click();
  await expect(info.getByRole("status")).toHaveText("Changes saved.");
  await expect(info.getByRole("button", { name: "Edit" })).toBeFocused();
  await expect(
    crumbs(page).getByRole("button", { name: "Koklo specs, project info" }),
  ).toBeVisible();
});

test("by keyboard: the name opens Project info, the badge's arrow opens the project menu and Escape comes back to it", async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(`/?p=${PROJECT_ID}`);
  const name = crumbs(page).getByRole("button", { name: "Koklo spec, project info" });
  const arrow = crumbs(page).getByRole("button", {
    name: "v0.1.0 · in framing, Koklo spec, switch project",
  });
  await expect(arrow).toContainText("v0.1.0 · in framing");
  await name.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Project info", exact: true })).toBeVisible();
  await arrow.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Koklo spec" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem", { name: "Koklo spec" })).toHaveCount(0);
  await expect(arrow).toBeFocused();
});
