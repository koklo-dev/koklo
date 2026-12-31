import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { VERSIONS_CAST as cast } from "./cast.ts";
import { SHOTS_DIR, WEB_PORT } from "./constants.ts";
import { codeFor, latestMail, signInLinkFor } from "./mailbox.ts";
import { patternOf, textOf } from "./texts.ts";

/**
 * The versions journey of v0.2.0 against the real stack (KO-609), with the preview modules `framing`, `functional`,
 * `review` and `versions` turned on (`playwright.versions.config.ts`), in French. Koklo (the simulated AI) proposes the
 * Functional spec, Awa accepts it in the Review, freezes it and submits v0.1.0 to Marie, as the validation journey does
 * in more detail. Then: Awa opens v0.2.0 from `Toutes les versions` and plans a change of the SMS reminder in it, without
 * touching v0.1.0; Marie validates every group and signs v0.1.0; the worker's `version-tag` job sets `spec-v0.1.0` on
 * the local Git repository the stack uses; v0.2.0's Changes tab lists the reminder, modified; Awa freezes v0.2.0 and
 * submits it; Marie reads what changes and validates it, and may sign v0.2.0.
 */

const ORIGIN = `http://localhost:${WEB_PORT}`;
const AI_KEY = "sk-ant-api03-JOURNEY-0000-4f2a";
const NEED = "Les clientes du salon réservent en ligne au lieu de téléphoner.";
/** The groups the simulated AI proposes (`core/llm/src/testing/functional-answers.ts`). */
const GROUPS = [
  "Prestations",
  "Réservation d’un créneau",
  "Paiement de l’acompte",
  "Rappels",
  "Agenda du salon",
  "Connexion de l’équipe du salon",
];
/** The feature whose change is planned for v0.2.0, and its second criterion before and after. */
const REMINDER = { group: "Rappels", title: "Recevoir un rappel la veille" };
const C2_BEFORE = "Il permet d’annuler.";
const C2_AFTER = "Le SMS commence par le prénom de la cliente.";
const GOAL = "Des rappels plus personnels";

// Plural messages, which `textOf` does not fill, written out.
/** `review.group.accept`: `Accepter les N`, or `Accepter la proposition` when one is left. */
const ACCEPT_GROUP = /^Accepter (les \d+|la proposition)$/;
/** `versions.diff.summary` for one modified feature in the Functional spec. */
const ONE_CHANGE = /^1 changement dans 1 livrable : aucun nouveau, 1 modifié, aucun retiré\./;
/** `versions.diff.criteriaOf`: one criterion of two changed. */
const ONE_CRITERION = "1 critère sur 2";
/** `functional.changes.lead` with one change, waiting for her. */
const ONE_WAITING = /^1 changement dans la prochaine version\. Aucun validé, 1 attend votre avis\./;

const t = (key: string, params: Record<string, string | number> = {}) => textOf("fr", key, params);
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const startingWith = (text: string) => new RegExp(`^${escapeRe(text)}`);

test("Awa opens v0.2.0 and plans a change in it, Marie signs v0.1.0, then validates what changes", async ({
  browser,
}, info) => {
  test.setTimeout(420_000);
  const folder = join(SHOTS_DIR, "versions");
  mkdirSync(folder, { recursive: true });
  let shotNumber = 0;
  const shot = async (current: Page, name: string) => {
    shotNumber += 1;
    await current.screenshot({
      path: join(folder, `${String(shotNumber).padStart(2, "0")}-${name}.png`),
    });
  };
  const person = async (from: Browser): Promise<Page> =>
    (await from.newContext(info.project.use)).newPage();

  const awa = await person(browser);
  const dock = () => awa.getByRole("navigation", { name: t("shell.dock.label") });

  // ---- Up to v0.1.0 with Marie, as the validation journey does it ---------------------------------------------------
  await test.step("Awa signs in, sets up her organization and creates the project", async () => {
    await awa.goto("/");
    await awa.getByLabel(t("web.signIn.emailLabel")).fill(cast.awa.email);
    await awa.getByRole("button", { name: t("web.signIn.sendLink") }).click();
    await awa.goto(await signInLinkFor(cast.awa.email));
    const named = await awa.request.post("/api/auth/update-user", {
      data: { name: cast.awa.name },
      headers: { origin: ORIGIN },
    });
    expect(named.ok()).toBe(true);
    await awa.reload();
    await awa.getByRole("button", { name: t("web.welcome.start") }).click();
    await awa.getByRole("button", { name: t("web.langStep.continue") }).click();
    await awa.getByRole("textbox", { name: t("web.orgStep.nameLabel") }).fill(cast.organization);
    await expect(awa.getByText(t("web.orgStep.slugFree"))).toBeAttached();
    await awa.getByRole("button", { name: t("web.orgStep.continue") }).click();
    await awa.getByLabel(t("web.aiStep.keyLabel", { provider: "Anthropic" })).fill(AI_KEY);
    await awa.getByRole("button", { name: t("web.aiStep.verify") }).click();
    await expect(awa.getByTestId("ai-key-hint")).toHaveText("4f2a");
    await awa.getByRole("button", { name: t("web.aiStep.finish") }).click();
    await awa.getByRole("button", { name: t("web.ready.open") }).click();
    await awa
      .getByRole("navigation", { name: t("shell.projects.label") })
      .getByRole("button")
      .click();
    const dialog = awa.getByRole("dialog");
    await dialog.getByLabel(t("web.newProject.name")).fill(cast.project);
    await dialog.getByRole("button", { name: t("web.newProject.submit") }).click();
    await dialog.getByRole("button", { name: t("web.newProject.open") }).click({ timeout: 30_000 });
    await expect(awa).toHaveURL(/[?&]p=[0-9a-f-]{36}/);
  });
  // The project's desktop, no window open: where each step starts from.
  const projectUrl = awa.url();
  const projectId = new URL(projectUrl).searchParams.get("p") as string;

  await test.step("she writes the need and publishes the idea", async () => {
    await awa.getByRole("button", { name: t("idea.app.title"), exact: true }).click();
    await awa.getByRole("textbox", { name: t("idea.page.besoinTitle") }).fill(NEED);
    await expect(awa.getByText(t("idea.save.saved")).first()).toBeVisible();
    await awa.getByRole("button", { name: t("idea.publish.button") }).click();
    await expect(awa.getByRole("status").filter({ hasText: /./ }).first()).toBeVisible();
  });

  await test.step("she invites Marie, the client who validates", async () => {
    await awa.goto(projectUrl);
    await awa
      .getByRole("button", { name: new RegExp(`^${escapeRe(cast.project)}, `) })
      .first()
      .click();
    await awa.getByRole("button", { name: startingWith(t("web.apps.projectInfo.people")) }).click();
    await awa.getByRole("button", { name: t("web.projectInfo.people.invite") }).click();
    const dialog = awa.getByRole("dialog");
    await dialog.getByLabel(t("web.projectInfo.invite.name")).fill(cast.marie.name);
    await dialog.getByLabel(t("web.projectInfo.invite.email")).fill(cast.marie.email);
    await dialog.getByLabel(t("web.projectInfo.invite.company")).fill(cast.marie.company);
    await dialog.getByRole("button", { name: t("web.projectInfo.invite.send") }).click();
    await expect(awa.getByText(cast.marie.email)).toBeVisible();
  });

  const marie = await person(browser);
  await test.step("Marie opens her invitation and her desktop", async () => {
    const mail = await latestMail(cast.marie.email, /\/invitation\//);
    await marie.goto(mail.match(/https?:\/\/\S+\/invitation\/\S+/)?.[0] as string);
    await marie.getByRole("button", { name: t("web.client.getCode") }).click();
    const boxes = marie.getByLabel(patternOf("fr", "web.signIn.codeDigit", { position: 1 }));
    await expect(boxes).toBeVisible();
    await boxes.click();
    await marie.keyboard.type(await codeFor(cast.marie.email));
    await marie.getByRole("button", { name: t("web.signIn.codeContinue") }).click();
    await marie.getByRole("button", { name: t("web.client.openProject") }).click();
    await marie.getByRole("button", { name: t("web.langStep.continueClient") }).click();
    await marie.getByRole("button", { name: t("web.client.openProject") }).click();
    await expect(
      marie.getByRole("heading", { name: t("web.clientDesktop.greeting", { firstName: "Marie" }) }),
    ).toBeVisible();
  });

  const openFunctional = async () => {
    await awa.goto(projectUrl);
    await dock()
      .getByRole("button", { name: t("framing.app.title") })
      .click();
    await awa
      .getByRole("button", { name: startingWith(t("framing.deliverable.functional")) })
      .click();
  };
  const openVersions = async () => {
    await awa.goto(projectUrl);
    await dock()
      .getByRole("button", { name: t("versions.app.title") })
      .click();
  };
  const versions = awa.getByRole("region", { name: t("versions.app.title"), exact: true });
  const versionsSidebar = () =>
    versions.getByRole("navigation", {
      name: t("shell.sidebar.label", { app: t("versions.app.title") }),
    });

  await test.step("Koklo proposes the Functional spec, Awa accepts it in the Review and freezes it", async () => {
    await openFunctional();
    await awa.getByRole("button", { name: t("functional.empty.propose") }).click();
    const dialog = awa.getByRole("dialog", { name: t("functional.propose.title") });
    await dialog.getByRole("button", { name: t("functional.propose.run") }).click();
    await expect(awa.getByRole("button", { name: t("functional.review.open") })).toBeVisible({
      timeout: 60_000,
    });
    await awa.getByRole("button", { name: t("shell.koklo.close") }).click();
    await awa.getByRole("button", { name: t("functional.review.open") }).click();
    const review = awa.getByRole("region", { name: t("review.app.title") });
    const sidebar = review.getByRole("navigation", {
      name: t("shell.sidebar.label", { app: t("review.app.title") }),
    });
    for (const group of GROUPS) {
      await sidebar
        .getByRole("list", { name: t("review.deliverable.functional") })
        .getByRole("button", { name: startingWith(group) })
        .click();
      await expect(review.getByRole("heading", { level: 1, name: group })).toBeVisible();
      const accept = review.getByRole("button", { name: ACCEPT_GROUP });
      await accept.click();
      await expect(accept).toHaveCount(0);
    }
    await openFunctional();
    await awa
      .getByRole("button", { name: t("functional.freeze.button", { version: "0.1.0" }) })
      .click();
    await expect(awa.getByText(t("functional.freeze.title", { version: "0.1.0" }))).toBeVisible();
  });

  const submit = async (version: string) => {
    await openVersions();
    await expect(versions.getByText(t("versions.ready.title", { client: "Marie" }))).toBeVisible();
    await versions
      .getByRole("button", { name: t("versions.ready.submit", { client: "Marie" }) })
      .click();
    const dialog = awa.getByRole("dialog", {
      name: t("versions.submit.title", { version, client: "Marie" }),
    });
    await dialog
      .getByRole("button", { name: t("versions.submit.send", { client: "Marie" }) })
      .click();
    await expect(dialog).toHaveCount(0);
    await expect(
      awa.getByText(t("versions.submit.done", { version, client: "Marie" })),
    ).toBeVisible();
  };

  await test.step("she submits v0.1.0 to Marie", async () => {
    await submit("0.1.0");
  });

  // ---- v0.2.0 opened beside v0.1.0 ------------------------------------------------------------------------------------
  await test.step("Awa opens v0.2.0 from Toutes les versions, with the number Koklo proposes", async () => {
    await openVersions();
    await versionsSidebar()
      .getByRole("button", { name: startingWith(t("versions.sidebar.all")) })
      .click();
    await expect(
      versions.getByRole("heading", { level: 1, name: t("versions.all.title") }),
    ).toBeVisible();
    await versions.getByRole("button", { name: t("versions.all.create") }).click();
    const dialog = awa.getByRole("dialog", { name: t("versions.create.title") });
    await expect(
      dialog.getByRole("textbox", { name: startingWith(t("versions.create.number")) }),
    ).toHaveValue(/^v?0\.2\.0$/);
    await dialog.getByRole("textbox", { name: startingWith(t("versions.create.goal")) }).fill(GOAL);
    await shot(awa, "new-version");
    await dialog.getByRole("button", { name: t("versions.create.submit") }).click();
    await expect(dialog).toHaveCount(0);
    // The new version's page opens.
    await expect(versions.getByRole("heading", { level: 1, name: "v0.2.0" })).toBeVisible();
    await expect(versions.getByText(GOAL).first()).toBeVisible();
    await shot(awa, "v020-opened");
  });

  let reminderId = "";
  await test.step("she plans the reminder's change in v0.2.0 from its sheet; v0.1.0 keeps it as it is", async () => {
    await openFunctional();
    await awa
      .getByRole("button", { name: startingWith(REMINDER.group) })
      .first()
      .click();
    await awa
      .getByRole("row", { name: new RegExp(escapeRe(REMINDER.title)) })
      .getByRole("button")
      .first()
      .click();
    // v0.1.0 is frozen: its sheet reads, without fields.
    await expect(awa.getByRole("heading", { level: 1, name: REMINDER.title })).toBeVisible();
    reminderId = /F-\d{3}/.exec(await awa.locator("body").innerText())?.[0] ?? "";
    expect(reminderId).not.toBe("");
    await awa.getByRole("button", { name: t("functional.feature.planChange") }).click();
    // The sheet as v0.2.0 will hold it, nothing changed yet: edits write v0.2.0's planned change.
    await expect(
      awa.getByText(t("functional.feature.changeFor", { version: "0.2.0" })),
    ).toBeVisible();
    await expect(
      awa.getByText(t("functional.feature.changeNone", { version: "0.2.0" })),
    ).toBeVisible();
    const c2 = awa.getByRole("textbox", { name: t("functional.feature.criterion", { id: "C2" }) });
    await expect(c2).toHaveValue(C2_BEFORE);
    // The save line reads "saved" before the first save too: wait for the save itself.
    const saved = awa.waitForResponse(
      (response) => response.url().includes("updateFeature") && response.ok(),
    );
    await c2.fill(C2_AFTER);
    await saved;
    await expect(awa.getByText(t("functional.save.saved")).first()).toBeVisible();
    await shot(awa, "change-planned");
    // Back on the sheet as v0.1.0 holds it: the old criterion, and the change planned in v0.2.0.
    await openFunctional();
    await awa
      .getByRole("button", { name: startingWith(REMINDER.group) })
      .first()
      .click();
    await awa
      .getByRole("row", { name: new RegExp(escapeRe(REMINDER.title)) })
      .getByRole("button")
      .first()
      .click();
    await expect(
      awa.getByText(t("functional.feature.plannedChange"), { exact: true }),
    ).toBeVisible();
    await expect(awa.getByText(C2_BEFORE)).toBeVisible();
    await shot(awa, "v010-unchanged");
  });

  // ---- Marie validates and signs v0.1.0 -------------------------------------------------------------------------------
  const herWindow = marie.getByRole("region", { name: t("web.clientDesktop.label"), exact: true });
  const openHerSpec = async () => {
    await marie.goto("/");
    await marie
      .getByRole("button", { name: startingWith(t("web.clientDesktop.label")) })
      .first()
      .click();
    await expect(
      marie.getByRole("heading", { level: 1, name: t("functional.client.group") }),
    ).toBeVisible();
  };

  await test.step("Marie validates every group of v0.1.0", async () => {
    await openHerSpec();
    for (const group of GROUPS) {
      await marie
        .getByRole("button", { name: startingWith(group) })
        .first()
        .click();
      await expect(marie.getByRole("heading", { level: 1, name: group })).toBeVisible();
      await marie.getByRole("button", { name: t("functional.client.validate") }).click();
      await expect(
        marie.getByText(patternOf("fr", "functional.client.validatedMine")),
      ).toBeVisible();
    }
  });

  await test.step("she signs v0.1.0, what v0.2.0 holds named in the dialog", async () => {
    await openHerSpec();
    await expect(herWindow.getByText(t("functional.client.signReady"))).toBeVisible();
    await shot(marie, "marie-all-validated");
    await herWindow.getByRole("button", { name: t("functional.client.sign") }).click();
    const dialog = marie.getByRole("dialog", {
      name: t("functional.client.signTitle", { version: "0.1.0" }),
    });
    await expect(dialog).toContainText(t("functional.client.signNext"));
    const sign = dialog.getByRole("button", { name: t("functional.client.sign") });
    await expect(sign).toBeDisabled();
    await dialog.getByRole("checkbox").check();
    await shot(marie, "marie-signs");
    await sign.click();
    await expect(dialog).toHaveCount(0);
    await expect(
      marie.getByText(t("functional.client.signedNow", { version: "0.1.0" })).first(),
    ).toBeVisible();
    await shot(marie, "marie-signed");
  });

  // ---- The tag on the repository ---------------------------------------------------------------------------------------
  await test.step("the version-tag job sets spec-v0.1.0 on the repository; v0.1.0's page says so", async () => {
    await openVersions();
    await versionsSidebar()
      .getByRole("button", { name: /^v0\.1\.0/ })
      .click();
    await expect(
      versions.getByRole("heading", {
        name: patternOf("fr", "versions.signed.title", { client: "Marie" }),
      }),
    ).toBeVisible();
    await expect(
      versions.getByText(t("versions.signed.lead", { version: "0.1.0", next: "0.2.0" })),
    ).toBeVisible();
    // The job waits for the sync to commit what she signed, then tags that commit: reload until the line says it.
    await expect(async () => {
      await awa.reload();
      await expect(versions.getByText("spec-v0.1.0", { exact: true })).toBeVisible({
        timeout: 3000,
      });
    }).toPass({ timeout: 90_000 });
    await expect(versions).toContainText(t("versions.signed.tagSet", { tag: "spec-v0.1.0" }));
    await shot(awa, "v010-tagged");
  });

  // ---- What changes in v0.2.0 ----------------------------------------------------------------------------------------
  await test.step("v0.2.0 moves from the ideas to framing (an operation without a screen yet, KO-602)", async () => {
    const moved = await awa.request.post("/rpc/versions/update", {
      data: { json: { projectId, version: "0.2.0", state: "framing" } },
      headers: { origin: ORIGIN },
    });
    expect(moved.ok(), await moved.text()).toBe(true);
  });

  await test.step("its Changes tab lists the reminder, modified, and its before and after", async () => {
    await openVersions();
    await versionsSidebar()
      .getByRole("button", { name: /^v0\.2\.0/ })
      .click();
    await versions
      .getByRole("tab", { name: t("versions.tabs.changes", { version: "0.1.0" }) })
      .click();
    await expect(versions.getByText(ONE_CHANGE)).toBeVisible();
    const table = versions.getByRole("table", {
      name: t("versions.diff.label", { from: "0.1.0", version: "0.2.0" }),
    });
    const row = table.getByRole("row", { name: new RegExp(escapeRe(REMINDER.title)) });
    await expect(row).toContainText(reminderId);
    await expect(row).toContainText(t("versions.diff.modified"));
    await expect(row).toContainText(ONE_CRITERION);
    await shot(awa, "v020-changes");
    // The row's button names the group, then the number.
    await row.getByRole("button", { name: new RegExp(`, ${reminderId}$`) }).click();
    await expect(
      versions.getByRole("heading", {
        name: t("versions.diff.heading", { id: reminderId, title: REMINDER.title }),
      }),
    ).toBeVisible();
    await expect(versions).toContainText(C2_BEFORE);
    await expect(versions).toContainText(C2_AFTER);
    await shot(awa, "v020-change");
  });

  // ---- v0.2.0 frozen and submitted -------------------------------------------------------------------------------------
  await test.step("Awa freezes the Functional spec of v0.2.0 and submits it to Marie", async () => {
    await openFunctional();
    await awa
      .getByRole("button", { name: t("functional.freeze.button", { version: "0.2.0" }) })
      .click();
    await expect(awa.getByText(t("functional.freeze.title", { version: "0.2.0" }))).toBeVisible();
    await submit("0.2.0");
    await shot(awa, "v020-with-marie");
  });

  // ---- Marie validates what changes --------------------------------------------------------------------------------------
  await test.step("Marie reads what changes in v0.2.0 and validates the reminder's change", async () => {
    await openHerSpec();
    await marie
      .getByRole("button", { name: startingWith(t("functional.changes.title")) })
      .first()
      .click();
    await expect(
      marie.getByRole("heading", { level: 1, name: t("functional.changes.title") }),
    ).toBeVisible();
    await expect(marie.getByText(ONE_WAITING)).toBeVisible();
    const cards = marie.getByRole("list", { name: t("functional.changes.list") });
    await expect(cards).toContainText(t("functional.changes.modified"));
    await expect(cards).toContainText(REMINDER.title);
    // No number of the agency is shown to her.
    expect(await marie.locator("body").innerText()).not.toMatch(/\bF-\d{3}\b|\bC\d\b/);
    await shot(marie, "marie-what-changes");
    await cards
      .getByRole("button", {
        name: startingWith(t("functional.changes.see", { group: REMINDER.group })),
      })
      .click();
    await marie.getByRole("button", { name: t("functional.changes.validate") }).click();
    await expect(marie.getByText(t("functional.changes.validatedOn"))).toBeVisible();
    await shot(marie, "marie-validated-the-change");
  });

  await test.step("everything validated, she may sign v0.2.0", async () => {
    await openHerSpec();
    await expect(herWindow.getByText(t("functional.client.signReady"))).toBeVisible();
    await expect(
      herWindow.getByText(t("functional.client.signReadyLead", { version: "0.2.0" })),
    ).toBeVisible();
    await shot(marie, "marie-may-sign-v020");
  });
});
