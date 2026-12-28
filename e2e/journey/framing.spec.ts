import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { FRAMING_CAST as cast } from "./cast.ts";
import { SHOTS_DIR, WEB_PORT } from "./constants.ts";
import { signInLinkFor } from "./mailbox.ts";
import { textOf } from "./texts.ts";

/**
 * The framing journey of v0.2.0 against the real stack (KO-408), with the preview modules `framing` and `functional`
 * turned on (`playwright.framing.config.ts`), in French: Awa opens the Framing folder, writes a group and its features
 * by hand, plans one for v0.2.0, finds it, freezes the Functional spec of v0.1.0, sets Architecture aside, and her
 * desktop says that v0.1.0 waits to be submitted to Marie.
 */

const ORIGIN = `http://localhost:${WEB_PORT}`;
const AI_KEY = "sk-ant-api03-JOURNEY-0000-4f2a";
const GROUP = { title: "Réservation d’un créneau", line: "De la semaine au rendez-vous confirmé." };
const BOOK = { title: "Choisir un créneau", line: "Un clic réserve le créneau." };
const PAY = { title: "Payer un acompte en ligne", line: "La cliente paie 10 € en réservant." };

const t = (key: string, params: Record<string, string | number> = {}) => textOf("fr", key, params);

test("Awa frames v0.1.0 by hand, plans for v0.2.0, freezes and is told to submit", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const folder = join(SHOTS_DIR, "framing");
  mkdirSync(folder, { recursive: true });
  let shotNumber = 0;
  const shot = async (current: Page, name: string) => {
    shotNumber += 1;
    await current.screenshot({
      path: join(folder, `${String(shotNumber).padStart(2, "0")}-${name}.png`),
    });
  };
  const dock = () => page.getByRole("navigation", { name: t("shell.dock.label") });

  await test.step("Awa signs in, sets up her organization and creates the project", async () => {
    await page.goto("/");
    await page.getByLabel(t("web.signIn.emailLabel")).fill(cast.awa.email);
    await page.getByRole("button", { name: t("web.signIn.sendLink") }).click();
    await page.goto(await signInLinkFor(cast.awa.email));
    await page.getByRole("button", { name: t("web.welcome.start") }).click();
    await page.getByRole("button", { name: t("web.langStep.continue") }).click();
    await page.getByRole("textbox", { name: t("web.orgStep.nameLabel") }).fill(cast.organization);
    await expect(page.getByText(t("web.orgStep.slugFree"))).toBeAttached();
    await page.getByRole("button", { name: t("web.orgStep.continue") }).click();
    await page.getByLabel(t("web.aiStep.keyLabel", { provider: "Anthropic" })).fill(AI_KEY);
    await page.getByRole("button", { name: t("web.aiStep.verify") }).click();
    await expect(page.getByTestId("ai-key-hint")).toHaveText("4f2a");
    await page.getByRole("button", { name: t("web.aiStep.finish") }).click();
    await page.getByRole("button", { name: t("web.ready.open") }).click();
    await page
      .getByRole("navigation", { name: t("shell.projects.label") })
      .getByRole("button")
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(t("web.newProject.name")).fill(cast.project);
    await dialog.getByRole("button", { name: t("web.newProject.submit") }).click();
    await dialog.getByRole("button", { name: t("web.newProject.open") }).click({ timeout: 30_000 });
    await expect(page).toHaveURL(/[?&]p=[0-9a-f-]{36}/);
  });
  const projectUrl = page.url();
  const projectId = new URL(projectUrl).searchParams.get("p") as string;

  await test.step("Awa invites Marie, the client who will validate", async () => {
    await page
      .getByRole("button", { name: new RegExp(`^${cast.project}, `) })
      .first()
      .click();
    await page
      .getByRole("button", { name: new RegExp(`^${t("web.apps.projectInfo.people")}`) })
      .click();
    await page.getByRole("button", { name: t("web.projectInfo.people.invite") }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(t("web.projectInfo.invite.name")).fill(cast.marie.name);
    await dialog.getByLabel(t("web.projectInfo.invite.email")).fill(cast.marie.email);
    await dialog.getByLabel(t("web.projectInfo.invite.company")).fill(cast.marie.company);
    await dialog.getByRole("button", { name: t("web.projectInfo.invite.send") }).click();
    await expect(page.getByText(cast.marie.email)).toBeVisible();
  });

  const openFunctional = async () => {
    await page.goto(projectUrl);
    await dock()
      .getByRole("button", { name: t("framing.app.title") })
      .click();
    await expect(
      page.getByRole("heading", { name: t("framing.folder.title", { version: "0.1.0" }) }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: new RegExp(`^${t("framing.deliverable.functional")}`) })
      .click();
  };

  await test.step("she opens the Framing folder and writes a group and two features by hand", async () => {
    await openFunctional();
    await expect(page.getByRole("heading", { name: t("functional.empty.title") })).toBeVisible();
    await shot(page, "functional-empty");
    await page.getByRole("button", { name: t("functional.empty.write") }).click();
    const group = page.getByRole("dialog", { name: t("functional.form.newGroup") });
    await group.getByLabel(t("functional.form.title")).fill(GROUP.title);
    await group.getByLabel(t("functional.form.description")).fill(GROUP.line);
    await group.getByRole("button", { name: t("functional.form.create") }).click();
    for (const feature of [BOOK, PAY]) {
      await page.getByRole("button", { name: t("functional.group.add") }).click();
      const dialog = page.getByRole("dialog", { name: t("functional.form.newFeature") });
      await dialog.getByLabel(t("functional.form.title")).fill(feature.title);
      await dialog.getByLabel(t("functional.form.summary")).fill(feature.line);
      await dialog.getByRole("button", { name: t("functional.form.create") }).click();
      // The new feature opens: check it, then go back to its group for the next one.
      await expect(page.getByRole("textbox", { name: t("functional.feature.title") })).toHaveValue(
        feature.title,
      );
      await page.getByRole("button", { name: t("functional.feature.back") }).click();
    }
    for (const feature of [BOOK, PAY])
      await expect(page.getByRole("table")).toContainText(feature.title);
    await shot(page, "group-written");
  });

  await test.step("v0.2.0 is opened (no screen for it yet) and the deposit is planned for it", async () => {
    const made = await page.request.post("/rpc/versions/create", {
      data: { json: { projectId, title: "Payer en ligne" } },
      headers: { origin: ORIGIN },
    });
    expect(made.ok(), await made.text()).toBe(true);
    await openFunctional();
    await page
      .getByRole("button", { name: new RegExp(GROUP.title) })
      .first()
      .click();
    await page
      .getByRole("row", { name: new RegExp(PAY.title) })
      .getByRole("button")
      .first()
      .click();
    const planned = page.getByRole("combobox", { name: t("functional.feature.plannedFor") });
    await planned.selectOption({ label: "v0.2.0" });
    await expect(page.getByText(t("functional.save.saved")).first()).toBeVisible();
    await expect(planned).toHaveValue("0.2.0");
    await shot(page, "planned-for-v020");
  });

  await test.step("she finds it by searching", async () => {
    await openFunctional();
    await page
      .getByRole("radio", { name: t("functional.version.all") })
      .or(page.getByRole("button", { name: t("functional.version.all") }))
      .click();
    await page.getByRole("searchbox", { name: t("functional.search.label") }).fill("acompte");
    const results = page.getByRole("table", { name: t("functional.search.table") });
    await expect(results).toContainText(PAY.title);
    await expect(results).toContainText("v0.2.0");
    await expect(results).not.toContainText(BOOK.title);
    await shot(page, "search");
  });

  await test.step("she freezes the Functional spec of v0.1.0", async () => {
    await openFunctional();
    await page
      .getByRole("button", { name: t("functional.freeze.button", { version: "0.1.0" }) })
      .click();
    await expect(page.getByText(t("functional.freeze.title", { version: "0.1.0" }))).toBeVisible();
    await shot(page, "frozen");
  });

  await test.step("she sets Architecture aside", async () => {
    await page.getByRole("button", { name: t("functional.freeze.seeFraming") }).click();
    await page
      .getByRole("button", { name: new RegExp(`^${t("framing.deliverable.architecture")}`) })
      .click();
    await page.getByRole("button", { name: t("framing.dismiss.button") }).click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("textbox", { name: t("framing.dismiss.reason") })
      .fill("Un seul serveur et une base");
    await dialog.getByRole("button", { name: t("framing.dismiss.confirm"), exact: true }).click();
    await expect(
      page.getByRole("heading", { name: t("framing.dismiss.heading", { version: "0.1.0" }) }),
    ).toBeVisible();
    await shot(page, "architecture-set-aside");
  });

  await test.step("back on the desktop, v0.1.0 waits to be submitted to Marie", async () => {
    await dock()
      .getByRole("button", { name: t("shell.dock.desktop") })
      .click();
    await expect(page.getByText(t("framing.decide.title")).first()).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: new RegExp(t("framing.decide.submit", { version: "0.1.0", client: "Marie" })),
      }),
    ).toBeVisible();
    await shot(page, "desktop-to-decide");
  });
});
