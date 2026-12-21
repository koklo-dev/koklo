import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Route, test } from "@playwright/test";
import { mockApi, PROJECT_ID } from "./api-mock.ts";

/**
 * The new project window in the production build (KO-106): opened from the desktop's tile, driven by the keyboard,
 * following the worker's steps up to "Open the project", and flagging a failed step with a way to try again. The API
 * is mocked: the creation's own behaviour is tested against a real worker, GitHub fake and database in `apps/worker`.
 */
const me = {
  user: { id: "user-1", name: "Awa Diallo", email: "awa@example.com", image: null },
  organizations: [
    {
      id: "org-1",
      name: "Atelier Lumière",
      slug: "atelier",
      logo: null,
      logoColor: null,
      role: "owner",
      projectCount: 0,
      lastOpenedAt: null,
      hasAiKey: true,
    },
  ],
  activeOrganizationId: "org-1",
  preferences: { locale: null, timeZone: null, timeZoneAutomatic: true, formatRegion: null },
};

const PROJECT = {
  id: PROJECT_ID,
  name: "Portail de réservation",
  repoOwner: "atelier",
  repoName: "portail-de-reservation",
  branch: "main",
  description: null,
  contentLocale: "fr",
};

const steps = (states: readonly [string, string, string]) => [
  { id: "project", state: "done" },
  { id: "repository", state: states[0] },
  { id: "spec", state: states[1] },
  { id: "client", state: states[2] },
];

const statusOf = (state: "running" | "failed" | "done", client = false) => ({
  projectId: PROJECT_ID,
  name: PROJECT.name,
  state,
  steps:
    state === "done"
      ? steps(["done", "done", "done"])
      : state === "failed"
        ? steps(["failed", "waiting", "waiting"])
        : steps(["running", "waiting", "waiting"]),
  failure: state === "failed" ? { step: "repository", code: "unavailable" } : null,
  repo: { owner: "atelier", name: "portail-de-reservation", branch: "main" },
  mode: "create",
  idea: false,
  client: client ? { name: "Marie Lefèvre", email: "marie@example.com", invited: true } : null,
});

const json = (route: Route, body: unknown) => route.fulfill({ json: { json: body, meta: [] } });

/** The desktop with no project yet; `phases` are what `projects.creationStatus` answers, one per call, the last for good. */
async function openDesktop(
  page: Page,
  phases: readonly ReturnType<typeof statusOf>[],
  onRetry?: () => void,
  mode: "local" | "github" = "local",
) {
  await mockApi(page, {
    answers: {
      "me/get": me,
      "projects/list": [],
      "team/summary": { count: 1, people: [], clients: [], clientCount: 0 },
      "agent/monthlyUsage": {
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
      },
      "settings/getGithub":
        mode === "local"
          ? { mode, configured: false, installations: [] }
          : {
              mode,
              configured: true,
              installations: [{ installationId: 1, accountLogin: "atelier" }],
            },
      "projects/people": {
        agency: [{ id: "u1", name: "Awa Diallo", role: "owner" }],
        clients: [],
      },
    },
  });
  let calls = 0;
  await page.route("**/rpc/projects/create", (route) => json(route, PROJECT));
  await page.route("**/rpc/projects/creationStatus", (route) => {
    const phase = phases[Math.min(calls, phases.length - 1)];
    calls += 1;
    return json(route, phase);
  });
  await page.route("**/rpc/projects/retryCreation", (route) => {
    onRetry?.();
    return json(route, { queued: true });
  });
  await page.goto("/");
}

const tile = (page: Page) =>
  page.getByRole("navigation", { name: "The organization’s projects" }).getByRole("button");

async function seriousViolations(page: Page): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  return violations
    .filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))
    .map(
      (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(", ")}`,
    );
}

test("the keyboard opens the window on the name, walks the form in order and Escape gives focus back", async ({
  page,
}) => {
  await openDesktop(page, [statusOf("running")]);
  await tile(page).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog.getByLabel("Project name")).toBeFocused();
  expect(await seriousViolations(page)).toEqual([]);

  const order = [
    dialog.getByLabel(/^The idea in one sentence/),
    dialog.getByLabel(/^The client/),
    dialog.getByLabel("Client email"),
    dialog.getByRole("radio", { name: /^Create/ }),
    dialog.getByRole("button", { name: "Cancel" }),
    dialog.getByRole("button", { name: "Create the project" }),
    dialog.getByRole("button", { name: "Close" }),
  ];
  for (const field of order) {
    await page.keyboard.press("Tab");
    await expect(field).toBeFocused();
  }

  // Nothing typed: the first field says what is missing and takes the keyboard back.
  await dialog.getByRole("button", { name: "Create the project" }).click();
  await expect(dialog.getByText("Give the project a name.")).toBeVisible();
  await expect(dialog.getByLabel("Project name")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(tile(page)).toBeFocused();
});

test("creating a project follows the steps, then opens the project on its people when no client was named", async ({
  page,
}) => {
  await openDesktop(page, [statusOf("running"), statusOf("running"), statusOf("done")]);
  await tile(page).click();
  await page.getByLabel("Project name").fill("Portail de réservation");
  await page.keyboard.press("Enter");
  // The window's name follows its title: "New project", then "Creating the project".
  const dialog = page.getByRole("dialog");

  await expect(page).toHaveURL(new RegExp(`np=${PROJECT_ID}`));
  await expect(dialog.getByRole("heading", { name: "Creating the project" })).toBeFocused();
  await expect(dialog.getByRole("list", { name: "Creation steps" })).toBeVisible();
  const ready = dialog.getByRole("button", { name: "Open the project" });
  await expect(
    dialog.getByRole("heading", { name: "Portail de réservation is ready" }),
  ).toBeVisible({
    timeout: 10_000,
  });
  await expect(ready).toBeFocused();
  expect(await seriousViolations(page)).toEqual([]);

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`p=${PROJECT_ID}`));
  await expect(page).not.toHaveURL(/np=/);
  // No client was named: the project opens on its people, where one can be invited later.
  await expect(page.getByRole("heading", { name: "Project people" })).toBeVisible();
  await expect(page.getByText("No client on this project yet.")).toBeVisible();
});

test("a failed step is flagged with Try again, and nothing is lost", async ({ page }) => {
  let retried = 0;
  await openDesktop(
    page,
    [statusOf("failed"), statusOf("done")],
    () => {
      retried += 1;
    },
    "github",
  );
  await page.goto(`/?np=${PROJECT_ID}`);
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Portail de réservation is not ready yet" }),
  ).toBeVisible();
  await expect(dialog.getByText("GitHub is not answering. Nothing is lost.")).toBeVisible();
  const retry = dialog.getByRole("button", { name: "Try again" });
  await expect(retry).toBeFocused();
  expect(await seriousViolations(page)).toEqual([]);

  await retry.click();
  await expect(dialog.getByRole("button", { name: "Open the project" })).toBeVisible();
  expect(retried).toBe(1);
});

test("with repositories on the disk, a failed step does not name GitHub", async ({ page }) => {
  await openDesktop(page, [statusOf("failed")]);
  await page.goto(`/?np=${PROJECT_ID}`);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("The disk is not answering. Nothing is lost.")).toBeVisible();
  await expect(dialog.getByRole("list", { name: "Creation steps" })).not.toContainText("GitHub");
});

test("on a phone the window fits the screen and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDesktop(page, [statusOf("running")]);
  await tile(page).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  await expect(dialog.getByRole("button", { name: "Create the project" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
