import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { VALIDATION_CAST as cast } from "./cast.ts";
import { SHOTS_DIR, WEB_PORT } from "./constants.ts";
import { codeFor, latestMail, signInLinkFor } from "./mailbox.ts";
import { elideOf, patternOf, textOf } from "./texts.ts";

/**
 * The validation journey of v0.2.0 against the real stack (KO-509), with the preview modules `framing`, `functional`,
 * `review` and `versions` turned on (`playwright.validation.config.ts`), in French: Awa publishes the idea, Koklo (the
 * simulated AI) proposes the Functional spec, she reviews it in the Review app (one proposal accepted, one modified, a
 * group accepted at once, then the others), freezes it and submits v0.1.0 to Marie. Marie validates a group, asks for a
 * change on another; Awa answers from "Chez Marie"; Marie reads the answer and validates the group.
 */

const ORIGIN = `http://localhost:${WEB_PORT}`;
const AI_KEY = "sk-ant-api03-JOURNEY-0000-4f2a";
const NEED = "Les clientes du salon réservent en ligne au lieu de téléphoner.";
/** The groups the simulated AI proposes (`core/llm/src/testing/functional-answers.ts`), and the ones the journey uses. */
const GROUPS = [
  "Prestations",
  "Réservation d’un créneau",
  "Paiement de l’acompte",
  "Rappels",
  "Agenda du salon",
  "Connexion de l’équipe du salon",
];
const REVIEWED_ONE_BY_ONE = "Réservation d’un créneau";
const MODIFIED_TITLE = "Voir les créneaux libres de la semaine";
const VALIDATED = "Prestations";
const CHANGED = "Rappels";
const HER_WORDS = "J’aimerais aussi un rappel par SMS, pas seulement par e-mail.";
const AWA_ANSWER =
  "Bonne idée : on le prévoit pour la prochaine version, je vous tiens au courant.";

// Plural and select messages, which `textOf` does not fill, written out.
/** `review.page.counts` before the review of the 11 proposals of the simulated AI. */
const WAITING = "0 relue sur 11";
/** `review.group.accept`: `Accepter les N`, or `Accepter la proposition` when one is left. */
const ACCEPT_GROUP = /^Accepter (les \d+|la proposition)$/;
/** `review.done.title`: one proposal modified, the ten others accepted as they were. */
const ALL_REVIEWED = "Les 11 propositions sont relues : 10 acceptées telles quelles, 1 modifiée.";
/** `review.done.open` for the Functional spec. */
const OPEN_FUNCTIONAL = "Ouvrir le Fonctionnel";
/** `versions.progress.groups` once she validated two groups of six. */
const TWO_VALIDATED = "2 groupes sur 6 validés";

const t = (key: string, params: Record<string, string | number> = {}) => textOf("fr", key, params);
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const startingWith = (text: string) => new RegExp(`^${escapeRe(text)}`);

test("Koklo proposes, Awa reviews and submits v0.1.0, Marie validates and asks for a change", async ({
  browser,
}, info) => {
  test.setTimeout(300_000);
  const folder = join(SHOTS_DIR, "validation");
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

  // ---- Awa: sign-in, organization, project, idea ------------------------------------------------------------------
  await test.step("Awa signs in, sets up her organization and creates the project", async () => {
    await awa.goto("/");
    await awa.getByLabel(t("web.signIn.emailLabel")).fill(cast.awa.email);
    await awa.getByRole("button", { name: t("web.signIn.sendLink") }).click();
    await awa.goto(await signInLinkFor(cast.awa.email));
    // Email sign-in creates a person without a name: set it, so that her answer to Marie is signed "Awa".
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
  const projectUrl = awa.url();

  await test.step("she writes the need and publishes the idea", async () => {
    await awa.getByRole("button", { name: t("idea.app.title"), exact: true }).click();
    await awa.getByRole("textbox", { name: t("idea.page.besoinTitle") }).fill(NEED);
    await expect(awa.getByText(t("idea.save.saved")).first()).toBeVisible();
    await awa.getByRole("button", { name: t("idea.publish.button") }).click();
    await expect(awa.getByRole("status").filter({ hasText: /./ }).first()).toBeVisible();
    await shot(awa, "idea-published");
  });

  // ---- Marie: invited, signs in with her code ----------------------------------------------------------------------
  await test.step("Awa invites Marie, the client who will validate", async () => {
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
  await test.step("Marie opens her invitation, signs in with the code read in the mailbox", async () => {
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

  // ---- Koklo proposes the Functional spec ----------------------------------------------------------------------------
  const openFunctional = async () => {
    await awa.goto(projectUrl);
    await dock()
      .getByRole("button", { name: t("framing.app.title") })
      .click();
    await awa
      .getByRole("button", { name: startingWith(t("framing.deliverable.functional")) })
      .click();
  };

  await test.step("Koklo proposes the essential Functional spec, group by group", async () => {
    await openFunctional();
    await awa.getByRole("button", { name: t("functional.empty.propose") }).click();
    const dialog = awa.getByRole("dialog", { name: t("functional.propose.title") });
    await dialog.getByRole("button", { name: t("functional.propose.run") }).click();
    // The worker writes the six groups one after the other; the banner sends the team to the Review.
    await expect(awa.getByRole("button", { name: t("functional.review.open") })).toBeVisible({
      timeout: 60_000,
    });
    for (const group of GROUPS) await expect(awa.getByRole("table").first()).toContainText(group);
    await shot(awa, "koklo-proposed");
    // Koklo opened as a side panel over the window to tell how the run went: she closes it.
    await awa.getByRole("button", { name: t("shell.koklo.close") }).click();
  });

  // ---- The Review app --------------------------------------------------------------------------------------------
  const win = awa.getByRole("region", { name: t("review.app.title") });
  await test.step("the Review app lists what waits for the team", async () => {
    await awa.getByRole("button", { name: t("functional.review.open") }).click();
    await expect(win.getByRole("table", { name: t("review.groups.table") })).toBeVisible();
    await expect(win).toContainText(WAITING);
    await shot(awa, "review-functional");
  });

  // The Review's sidebar lists the Functional spec and its groups, whatever page the window shows.
  const sidebar = () =>
    win.getByRole("navigation", { name: t("shell.sidebar.label", { app: t("review.app.title") }) });
  const openGroup = async (group: string) => {
    await sidebar()
      .getByRole("list", { name: t("review.deliverable.functional") })
      .getByRole("button", { name: startingWith(group) })
      .click();
    await expect(win.getByRole("heading", { level: 1, name: group })).toBeVisible();
  };
  const backToFunctional = async () => {
    await sidebar()
      .getByRole("button", { name: startingWith(t("review.deliverable.functional")) })
      .first()
      .click();
    await expect(win.getByRole("table", { name: t("review.groups.table") })).toBeVisible();
  };

  await test.step("Awa accepts one proposal, then modifies the next one", async () => {
    await openGroup(REVIEWED_ONE_BY_ONE);
    const proposals = win.getByRole("table", { name: t("review.group.table") });
    await proposals.getByRole("row").nth(1).getByRole("button").first().click();
    await expect(win.getByText(t("review.proposal.why"))).toBeVisible();
    await shot(awa, "review-proposal");
    const first = await win.getByRole("heading", { level: 1 }).last().innerText();
    await win.getByRole("button", { name: t("review.proposal.accept"), exact: true }).click();
    // Accepting opens the next proposal still to review in the group.
    await expect(win.getByRole("heading", { level: 1 }).last()).not.toHaveText(first);
    await win.getByRole("button", { name: t("review.proposal.modify"), exact: true }).click();
    const title = win.getByRole("textbox", { name: t("review.form.title") });
    await title.fill(MODIFIED_TITLE);
    await shot(awa, "review-modify");
    await win.getByRole("button", { name: t("review.form.save") }).click();
    // Saved, it counts as modified and the last proposal of the group opens.
    await expect(
      win.getByText(
        t("review.proposal.position", { index: 3, total: 3, group: REVIEWED_ONE_BY_ONE }),
      ),
    ).toBeVisible();
  });

  await test.step("she accepts the rest of the group at once, then every other group", async () => {
    for (const group of GROUPS) {
      await openGroup(group);
      const accept = win.getByRole("button", { name: ACCEPT_GROUP });
      await accept.click();
      await expect(accept).toHaveCount(0);
      if (group === REVIEWED_ONE_BY_ONE) {
        const proposals = win.getByRole("table", { name: t("review.group.table") });
        await expect(proposals).toContainText(t("review.state.modified"));
        await expect(proposals).toContainText(MODIFIED_TITLE);
        await shot(awa, "review-group-accepted");
      }
    }
    await backToFunctional();
    await expect(win).toContainText(ALL_REVIEWED);
    await shot(awa, "review-done");
  });

  // ---- Freeze, submit -----------------------------------------------------------------------------------------------
  await test.step("she freezes the Functional spec of v0.1.0", async () => {
    await awa.getByRole("button", { name: OPEN_FUNCTIONAL }).click();
    await awa
      .getByRole("button", { name: t("functional.freeze.button", { version: "0.1.0" }) })
      .click();
    await expect(awa.getByText(t("functional.freeze.title", { version: "0.1.0" }))).toBeVisible();
    await shot(awa, "frozen");
  });

  await test.step("she submits v0.1.0 to Marie from the Versions app; Marie gets one e-mail", async () => {
    await awa.goto(projectUrl);
    await dock()
      .getByRole("button", { name: t("versions.app.title") })
      .click();
    await expect(awa.getByText(t("versions.ready.title", { client: "Marie" }))).toBeVisible();
    await shot(awa, "versions-ready");
    await awa
      .getByRole("button", { name: t("versions.ready.submit", { client: "Marie" }) })
      .click();
    const dialog = awa.getByRole("dialog", {
      name: t("versions.submit.title", { version: "0.1.0", client: "Marie" }),
    });
    await expect(dialog).toContainText(t("versions.submit.allReviewed"));
    await shot(awa, "versions-submit");
    await dialog
      .getByRole("button", { name: t("versions.submit.send", { client: "Marie" }) })
      .click();
    // The dialog closes; the card says where the version is and that the e-mail left.
    await expect(dialog).toHaveCount(0);
    await expect(
      awa.getByText(t("versions.submit.done", { version: "0.1.0", client: "Marie" })),
    ).toBeVisible();
    await expect(
      awa.getByRole("heading", {
        name: startingWith(t("versions.client.titleUndated", { client: "Marie" })),
      }),
    ).toBeVisible();
    const mail = await latestMail(cast.marie.email, /0\.1\.0/);
    expect(mail).toContain(
      t("versions.mail.submittedSubject", { project: cast.project, version: "0.1.0" }),
    );
    await shot(awa, "versions-with-marie");
  });

  // ---- Marie validates, asks for a change ---------------------------------------------------------------------------
  const openHerSpec = async () => {
    await marie.goto("/");
    await marie
      .getByRole("button", { name: startingWith(t("web.clientDesktop.label")) })
      .first()
      .click();
  };
  const openHerGroup = async (group: string) => {
    await marie
      .getByRole("button", { name: startingWith(group) })
      .first()
      .click();
    await expect(marie.getByRole("heading", { level: 1, name: group })).toBeVisible();
  };

  await test.step("Marie reads what her site will do and validates a group", async () => {
    await openHerSpec();
    await expect(marie.getByRole("table", { name: t("functional.client.table") })).toContainText(
      GROUPS[0] as string,
    );
    await shot(marie, "marie-spec");
    // No number of the agency is shown to her.
    expect(await marie.locator("body").innerText()).not.toMatch(/\bF-\d{3}\b|\bC\d\b/);
    await openHerGroup(VALIDATED);
    await marie.getByRole("button", { name: t("functional.client.validate") }).click();
    await expect(marie.getByRole("button", { name: t("functional.client.validate") })).toHaveCount(
      0,
    );
    await expect(marie.getByText(patternOf("fr", "functional.client.validatedMine"))).toBeVisible();
    await shot(marie, "marie-validated");
  });

  await test.step("she asks for a change on another group", async () => {
    await openHerGroup(CHANGED);
    await marie
      .getByRole("button", { name: t("functional.client.requestChange") })
      .first()
      .click();
    const dialog = marie.getByRole("dialog", { name: t("functional.change.title") });
    await expect(dialog).toContainText(
      t("functional.change.note", { agency: cast.organization, elide: elideOf(cast.organization) }),
    );
    const send = dialog.getByRole("button", { name: t("functional.change.send") });
    await expect(send).toBeDisabled();
    await dialog.getByRole("textbox", { name: t("functional.change.label") }).fill(HER_WORDS);
    await shot(marie, "marie-change");
    await send.click();
    await expect(dialog).toHaveCount(0);
    const exchange = marie.getByRole("region", { name: t("functional.change.exchange") });
    await expect(exchange).toContainText(HER_WORDS);
    await shot(marie, "marie-change-sent");
  });

  // ---- Awa answers from "Chez Marie" ---------------------------------------------------------------------------------
  await test.step("Awa reads the request in Chez Marie and answers it", async () => {
    await awa.reload();
    const changes = awa.getByRole("list", {
      name: t("versions.changes.label", { client: "Marie" }),
    });
    await expect(changes).toContainText(HER_WORDS);
    await expect(awa.getByText(t("versions.progress.functional")).first()).toBeVisible();
    await awa.getByRole("button", { name: t("versions.changes.reply") }).click();
    const dialog = awa.getByRole("dialog", {
      name: t("versions.answer.title", { client: "Marie" }),
    });
    await dialog.getByRole("textbox", { name: t("versions.answer.label") }).fill(AWA_ANSWER);
    await shot(awa, "awa-answers");
    await dialog.getByRole("button", { name: t("versions.answer.send") }).click();
    await expect(dialog).toHaveCount(0);
    await expect(awa.getByText(t("versions.answer.done", { client: "Marie" }))).toBeVisible();
    await expect(changes).toContainText(
      patternOf("fr", "versions.changes.answered", { person: "Awa" }),
    );
    await expect(awa.getByRole("button", { name: t("versions.changes.reply") })).toHaveCount(0);
    await shot(awa, "awa-answered");
  });

  // ---- Marie reads the answer and validates -----------------------------------------------------------------------
  await test.step("Marie reads Awa's answer on the group and validates it", async () => {
    await openHerSpec();
    await openHerGroup(CHANGED);
    const exchange = marie.getByRole("region", { name: t("functional.change.exchange") });
    await expect(exchange).toContainText(HER_WORDS);
    await expect(exchange).toContainText(AWA_ANSWER);
    await expect(exchange).toContainText("Awa");
    await shot(marie, "marie-reads-the-answer");
    await marie.getByRole("button", { name: t("functional.client.validate") }).click();
    await expect(marie.getByRole("button", { name: t("functional.client.validate") })).toHaveCount(
      0,
    );
    await shot(marie, "marie-validated-after-the-answer");
  });

  await test.step("Chez Marie counts her two groups validated", async () => {
    await awa.reload();
    await expect(awa.getByText(TWO_VALIDATED)).toBeVisible();
    await shot(awa, "awa-sees-two-validated");
  });
});
