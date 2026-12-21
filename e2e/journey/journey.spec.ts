import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { CASTS } from "./cast.ts";
import { SHOTS_DIR, WEB_PORT } from "./constants.ts";
import { codeFor, latestMail, signInLinkFor } from "./mailbox.ts";
import { elideOf, type Language, patternOf, textOf } from "./texts.ts";
import { isLocalTime, todayPattern } from "./time.ts";

/**
 * The journey of version 0.1.0 against the real stack (API, worker, database, production build; no mock in the page, see
 * `stack.ts`), run twice on one database: with an English browser in `America/Toronto` (every screen in English, with
 * local times) and in French in `Europe/Paris`, each with its own cast (`cast.ts`).
 *
 * Awa signs in with an email link, sets up her organization and AI key, creates a project, writes the idea with Koklo
 * (the simulated AI), publishes it, invites Léa (designer) and Marie (client). Léa arrives. Marie signs in with the code
 * read in the stub mailbox, reads the idea and comments on "Who for"; Awa answers, and Marie sees the answer signed
 * with Awa's name. A screenshot is kept at each step, see README.md.
 */

const ORIGIN = `http://localhost:${WEB_PORT}`;
const AI_KEY = "sk-ant-api03-JOURNEY-0000-4f2a";
/** What the people write, in their language (the simulated AI's own texts are French in both runs). */
const WORDS: Record<Language, { need: string; comment: string; reply: string }> = {
  en: {
    need: "Salon clients book online instead of phoning.",
    comment: "Could we also cover my two employees?",
    reply: "Yes: the two employees see the day's planning.",
  },
  fr: {
    need: "Les clientes du salon réservent en ligne au lieu de téléphoner.",
    comment: "Pourrait-on aussi prévoir mes deux employées ?",
    reply: "Oui : vos deux employées voient le planning du jour.",
  },
};
/** Words of the interface in the other language: none may show on a screen (the simulated AI's French texts are content). */
const OTHER_LANGUAGE_WORDS: Record<Language, RegExp> = {
  en: /(?<!\p{L})(Votre|Continuer|Envoyer|Annuler|Fermer|Bienvenue|Connexion|Commentaire|Publier|Inviter|Bonjour|Équipe)(?!\p{L})/u,
  fr: /(?<!\p{L})(Your|Continue|Send|Cancel|Close|Welcome|Publish|Invite|Hello|Team)(?!\p{L})/u,
};

test("Awa sets up Koklo and invites her team and her client; Marie comments, Awa answers", async ({
  browser,
}, info) => {
  test.setTimeout(240_000);
  const run = info.project.name;
  const cast = CASTS[run];
  if (!cast) throw new Error(`No cast for the project ${run}`);
  const language: Language = run === "french" ? "fr" : "en";
  const timeZone = info.project.use.timezoneId ?? "UTC";
  const words = WORDS[language];
  const city = language === "fr" ? "Paris" : "Toronto";
  const t = (key: string, params: Record<string, string | number> = {}) =>
    textOf(language, key, params);
  const re = (key: string, params: Record<string, string | number> = {}) =>
    patternOf(language, key, params);
  const folder = join(SHOTS_DIR, run);
  mkdirSync(folder, { recursive: true });
  let shotNumber = 0;
  const shot = async (page: Page, name: string) => {
    shotNumber += 1;
    await page.screenshot({
      path: join(folder, `${String(shotNumber).padStart(2, "0")}-${name}.png`),
    });
  };
  const person = async (): Promise<Page> => (await browser.newContext(info.project.use)).newPage();
  /** Every screen is in the browser's language: the document says so and no interface word of the other one shows. */
  const inLanguage = async (page: Page) => {
    await expect(page.locator("html")).toHaveAttribute("lang", new RegExp(`^${language}`));
    await expect(page.locator("body")).not.toContainText(OTHER_LANGUAGE_WORDS[language]);
  };
  const withMyName = async (page: Page) => {
    // Email sign-in creates a person without a name (GitHub brings one) and v0.1.0 has no screen to set it: the journey
    // sets Awa's through Better Auth, so her replies are signed "Awa Diallo".
    const response = await page.request.post("/api/auth/update-user", {
      data: { name: cast.awa.name },
      headers: { origin: ORIGIN },
    });
    expect(response.ok()).toBe(true);
  };

  // ---- Awa: sign-in, onboarding -------------------------------------------------------------------------------
  const awa = await person();
  await test.step("Awa signs in with an email link read in the stub mailbox", async () => {
    await awa.goto("/");
    await awa.getByLabel(t("web.signIn.emailLabel")).fill(cast.awa.email);
    await shot(awa, "sign-in");
    await awa.getByRole("button", { name: t("web.signIn.sendLink") }).click();
    await expect(awa.getByRole("heading", { name: t("web.signIn.sentTitle") })).toBeVisible();
    await shot(awa, "sign-in-check-your-mailbox");
    await awa.goto(await signInLinkFor(cast.awa.email));
    await withMyName(awa);
    await awa.reload();
  });

  await test.step("welcome, language and time (in Toronto, or Paris), organization, AI key", async () => {
    await expect(awa.getByRole("heading", { name: re("web.welcome.title") })).toBeVisible();
    await shot(awa, "welcome");
    await awa.getByRole("button", { name: t("web.welcome.start") }).click();
    await expect(awa.getByRole("heading", { name: t("web.langStep.title") })).toBeVisible();
    await expect(awa.getByLabel(t("web.langStep.languageLabel"))).toHaveValue(language);
    // The time zone is the browser's, and the clock beside it is the local one.
    await expect(
      awa.getByRole("button", { name: new RegExp(`^${t("web.langStep.timeZoneLabel")}`) }),
    ).toContainText(city);
    await inLanguage(awa);
    await shot(awa, "language-and-time");
    await awa.getByRole("button", { name: t("web.langStep.continue") }).click();

    await expect(awa.getByRole("heading", { name: t("web.orgStep.title") })).toBeVisible();
    await awa.getByRole("textbox", { name: t("web.orgStep.nameLabel") }).fill(cast.organization);
    await expect(awa.getByText(t("web.orgStep.slugFree"))).toBeAttached();
    await shot(awa, "organization");
    await awa.getByRole("button", { name: t("web.orgStep.continue") }).click();

    await expect(awa.getByRole("heading", { name: t("web.aiStep.title") })).toBeVisible();
    await awa.getByLabel(t("web.aiStep.keyLabel", { provider: "Anthropic" })).fill(AI_KEY);
    await awa.getByRole("button", { name: t("web.aiStep.verify") }).click();
    await expect(awa.getByTestId("ai-key-hint")).toHaveText("4f2a");
    await shot(awa, "ai-key");
    await awa.getByRole("button", { name: t("web.aiStep.finish") }).click();
    await expect(awa.getByRole("heading", { name: re("web.ready.title") })).toBeVisible();
    await shot(awa, "ready");
    await awa.getByRole("button", { name: t("web.ready.open") }).click();
    await expect(awa.getByRole("navigation", { name: t("shell.dock.label") })).toBeVisible();
    await shot(awa, "organization-desktop");
  });

  // ---- Awa: a project, the idea with Koklo, its publication -------------------------------------------------
  let projectUrl = "";
  await test.step("Awa creates the project (a real repository made by the worker)", async () => {
    await awa
      .getByRole("navigation", { name: t("shell.projects.label") })
      .getByRole("button")
      .click();
    const dialog = awa.getByRole("dialog");
    await dialog.getByLabel(t("web.newProject.name")).fill(cast.project);
    await shot(awa, "new-project");
    await dialog.getByRole("button", { name: t("web.newProject.submit") }).click();
    await dialog.getByRole("button", { name: t("web.newProject.open") }).click({ timeout: 30_000 });
    await expect(awa).toHaveURL(/[?&]p=[0-9a-f-]{36}/);
    projectUrl = awa.url();
    await shot(awa, "project-ready");
  });

  await test.step("Awa writes the need and Koklo proposes the other pages, which she keeps", async () => {
    await awa.getByRole("button", { name: t("idea.app.title"), exact: true }).click();
    const need = awa.getByRole("textbox", { name: t("idea.page.besoinTitle") });
    await need.fill(words.need);
    await expect(awa.getByText(t("idea.save.saved")).first()).toBeVisible();
    await shot(awa, "idea-need");
    await awa.getByRole("button", { name: t("idea.page.proposeWithKoklo") }).click();
    const dialog = awa.getByRole("dialog", { name: t("web.propose.title") });
    await dialog.getByRole("button", { name: t("web.propose.run"), exact: true }).click();
    // The simulated AI proposes four pages (who for, what must change, what will wait, competition).
    await expect(dialog.getByRole("article")).toHaveCount(4);
    await shot(awa, "koklo-proposals");
    await dialog.getByRole("button", { name: /\b4\b/ }).click();
    await expect(dialog.getByText(t("web.propose.accepted"))).toHaveCount(4);
    await shot(awa, "koklo-proposals-kept");
    await dialog.getByRole("button", { name: t("web.propose.close") }).click();
    await awa.getByRole("button", { name: t("idea.sidebar.pourQui") }).click();
    await expect(awa.getByRole("textbox", { name: t("idea.page.pourQuiTitle") })).toContainText(
      "Les clientes du salon",
    );
    await awa.getByRole("button", { name: t("idea.sidebar.besoin") }).click();
  });

  await test.step("Awa publishes the idea, dated in local time", async () => {
    await awa.getByRole("button", { name: t("idea.publish.button") }).click();
    const done = awa.getByRole("status").filter({ hasText: re("idea.publish.done") });
    await expect(done).toBeVisible();
    await expect(done).toContainText(todayPattern(language, timeZone));
    await shot(awa, "idea-published");
  });

  // ---- Awa invites Léa (designer) ------------------------------------------------------------------------------
  await test.step("Awa invites Léa as a designer from the Team app", async () => {
    await awa
      .getByRole("button", { name: new RegExp(`^${cast.organization}`) })
      .first()
      .click();
    await awa.getByRole("button", { name: t("web.apps.team.title"), exact: true }).click();
    await awa.getByRole("button", { name: t("team.members.invite"), exact: true }).click();
    const dialog = awa.getByRole("dialog");
    const box = dialog.getByRole("textbox", { name: t("team.invite.addresses") });
    await box.fill(cast.lea.email);
    await box.press("Enter");
    const roleName = t("team.invite.roleOf", { email: cast.lea.email, role: "@@" }).split("@@")[0];
    await dialog
      .getByRole("combobox", { name: new RegExp(`^${roleName}`) })
      .selectOption({ label: t("team.role.designer") });
    await shot(awa, "invite-lea");
    await dialog
      .getByRole("button", {
        name: language === "fr" ? "Envoyer 1 invitation" : "Send 1 invitation",
      })
      .click();
    await awa.getByRole("button", { name: new RegExp(t("team.sidebar.invitations")) }).click();
    const row = awa.getByRole("row", { name: new RegExp(cast.lea.email) });
    await expect(row).toContainText(t("team.role.designer"));
    // Valid for 7 days, shown as a date in her time zone.
    await expect(row).toContainText(
      todayPattern(language, timeZone, new Date(Date.now() + 7 * 24 * 3600 * 1000)),
    );
    await shot(awa, "invitations");
  });

  const lea = await person();
  await test.step("Léa opens the invitation, signs in with the link, confirms her language and lands on her desktop", async () => {
    const mail = await latestMail(cast.lea.email, /\/invitation\//);
    await lea.goto(mail.match(/https?:\/\/\S+\/invitation\/\S+/)?.[0] as string);
    await expect(
      lea.getByRole("heading", {
        name: re("web.invitation.joinTitle", { organization: cast.organization }),
      }),
    ).toBeVisible();
    await inLanguage(lea);
    await shot(lea, "lea-invitation");
    await lea
      .getByRole("button", { name: re("web.invitation.join", { organization: cast.organization }) })
      .click();
    await expect(lea.getByRole("heading", { name: t("web.signIn.sentTitle") })).toBeVisible();
    await lea.goto(await signInLinkFor(cast.lea.email));
    await expect(lea.getByRole("heading", { name: re("web.langStep.greeting") })).toBeVisible();
    await shot(lea, "lea-language-and-time");
    await lea.getByRole("button", { name: t("web.langStep.continueMember") }).click();
    await expect(
      lea.getByRole("heading", { name: re("web.invitation.arrivalTitle") }),
    ).toBeVisible();
    await expect(
      lea.getByText(t("web.invitation.arrivalText", { organization: cast.organization })),
    ).toBeVisible();
    await shot(lea, "lea-arrival");
    await lea.getByRole("button", { name: t("web.invitation.openDesktop") }).click();
    await expect(lea.getByRole("navigation", { name: t("shell.dock.label") })).toBeVisible();
    await shot(lea, "lea-desktop");
  });

  await test.step("Léa appears among the members, as a designer", async () => {
    // The members window does not follow arrivals live: she opens it again.
    await awa.reload();
    await awa.getByRole("button", { name: new RegExp(t("team.sidebar.members")) }).click();
    await expect(awa.getByRole("row", { name: new RegExp(cast.lea.email) })).toContainText(
      t("team.role.designer"),
    );
    await shot(awa, "members");
  });

  // ---- Awa invites Marie (client) ------------------------------------------------------------------------------
  await test.step("Awa invites Marie, the client of Salon Lumière, from the project's people", async () => {
    await awa.goto(projectUrl);
    await awa
      .getByRole("button", { name: new RegExp(`^${cast.project}, `) })
      .first()
      .click();
    await awa
      .getByRole("button", { name: new RegExp(`^${t("web.apps.projectInfo.people")}`) })
      .click();
    await awa.getByRole("button", { name: t("web.projectInfo.people.invite") }).click();
    const dialog = awa.getByRole("dialog");
    await dialog.getByLabel(t("web.projectInfo.invite.name")).fill(cast.marie.name);
    await dialog.getByLabel(t("web.projectInfo.invite.email")).fill(cast.marie.email);
    await dialog.getByLabel(t("web.projectInfo.invite.company")).fill(cast.marie.company);
    await shot(awa, "invite-client");
    await dialog.getByRole("button", { name: t("web.projectInfo.invite.send") }).click();
    await expect(awa.getByText(cast.marie.email)).toBeVisible();
    await shot(awa, "client-invited");
  });

  // ---- Marie: the code, the idea, a comment ------------------------------------------------------------------
  const marie = await person();
  await test.step("Marie opens her invitation and signs in with the code read in the stub mailbox", async () => {
    const mail = await latestMail(cast.marie.email, /\/invitation\//);
    await marie.goto(mail.match(/https?:\/\/\S+\/invitation\/\S+/)?.[0] as string);
    await expect(marie.getByRole("heading", { name: t("web.client.welcomeTitle") })).toBeVisible();
    // The client side has no technical footer: only the privacy and legal notices.
    const footer = marie.getByRole("navigation", { name: t("web.signIn.footerLabel") });
    await expect(footer.getByRole("link")).toHaveText([
      t("web.signIn.footerPrivacy"),
      t("web.legal.link.legal"),
    ]);
    await inLanguage(marie);
    await shot(marie, "marie-invitation");
    await marie.getByRole("button", { name: t("web.client.getCode") }).click();
    const boxes = marie.getByLabel(re("web.signIn.codeDigit", { position: 1 }));
    await expect(boxes).toBeVisible();
    await boxes.click();
    await marie.keyboard.type(await codeFor(cast.marie.email));
    await shot(marie, "marie-code");
    await marie.getByRole("button", { name: t("web.signIn.codeContinue") }).click();
    await marie.getByRole("button", { name: t("web.client.openProject") }).click();
    await expect(marie.getByRole("heading", { name: re("web.langStep.greeting") })).toBeVisible();
    await shot(marie, "marie-language-and-time");
    await marie.getByRole("button", { name: t("web.langStep.continueClient") }).click();
    await marie.getByRole("button", { name: t("web.client.openProject") }).click();
  });

  await test.step("Marie's desktop: her project, and no team dock, no version, no sprint", async () => {
    await expect(
      marie.getByRole("heading", { name: t("web.clientDesktop.greeting", { firstName: "Marie" }) }),
    ).toBeVisible();
    await expect(
      marie.getByRole("button", { name: t("web.apps.team.title"), exact: true }),
    ).toHaveCount(0);
    expect(await marie.locator("body").innerText()).not.toMatch(/\bv\d+\.\d+\.\d+\b|sprint/i);
    // The idea is published: her first step is done, with the date in her time zone.
    await expect(marie.getByRole("list", { name: t("web.clientDesktop.journey") })).toContainText(
      todayPattern(language, timeZone),
    );
    await inLanguage(marie);
    await shot(marie, "marie-desktop");
  });

  await test.step('Marie reads the idea and comments on "Who for": the team receives her request', async () => {
    await marie
      .getByRole("button", { name: new RegExp(`^${t("web.clientDesktop.label")}`) })
      .first()
      .click();
    await marie.getByRole("button", { name: t("idea.sidebar.pourQui") }).click();
    await expect(
      marie.getByRole("heading", { level: 1, name: t("idea.page.pourQuiTitle") }),
    ).toBeVisible();
    await expect(marie.getByText("Les clientes du salon")).toBeVisible();
    await shot(marie, "marie-idea-who-for");
    await marie.getByRole("button", { name: t("idea.client.comment"), exact: true }).click();
    const dialog = marie.getByRole("dialog");
    await expect(dialog).toContainText(
      t("idea.client.toTeam", { agency: cast.organization, elide: elideOf(cast.organization) }),
    );
    await dialog.getByRole("textbox", { name: t("idea.client.commentLabel") }).fill(words.comment);
    await shot(marie, "marie-comment");
    await dialog.getByRole("button", { name: t("idea.client.send") }).click();
    await expect(marie.getByText(t("idea.client.sentStatus"))).toBeVisible();
    const comments = marie.getByRole("region", { name: t("idea.comments.title") });
    await expect(comments).toContainText(words.comment);
    // Her comment carries the time it was sent, in her time zone.
    const sentAt = await comments.locator("time").first().innerText();
    expect(isLocalTime(sentAt, new Date(), timeZone)).toBe(true);
    await shot(marie, "marie-comment-sent");
  });

  // ---- Awa answers, Marie reads the answer ------------------------------------------------------------------
  await test.step("Awa gets a notification, sees the comment on the page and answers it", async () => {
    await awa
      .getByRole("button", { name: re("shell.notifications.label") })
      .first()
      .click();
    // "Marie Lefèvre commented on Who it is for", in the bell's panel.
    await expect(awa.getByRole("dialog", { name: t("shell.notifications.label") })).toContainText(
      cast.marie.name,
    );
    await shot(awa, "awa-notification");
    await awa.keyboard.press("Escape");
    await awa
      .getByRole("button", { name: t("idea.app.title"), exact: true })
      .first()
      .click();
    await awa.getByRole("button", { name: t("idea.sidebar.pourQui") }).click();
    const comments = awa.getByRole("region", { name: t("idea.comments.title") });
    await expect(comments).toContainText(cast.marie.name);
    await expect(comments).toContainText(words.comment);
    await shot(awa, "awa-sees-the-comment");
    await awa
      .getByRole("button", { name: t("idea.comments.reply", { person: cast.marie.name }) })
      .click();
    await awa.getByRole("textbox", { name: t("idea.comments.replyLabel") }).fill(words.reply);
    await awa.getByRole("button", { name: t("idea.comments.sendReply") }).click();
    await expect(comments.getByText(t("idea.comments.answered")).first()).toBeVisible();
    await expect(comments).toContainText(words.reply);
    await shot(awa, "awa-replied");
  });

  await test.step("Marie sees the answer signed Awa, and the idea waits for her opinion", async () => {
    await marie.goto("/");
    await expect(
      marie.getByRole("region", { name: t("web.clientDesktop.waiting.title") }),
    ).toContainText(t("idea.client.waitingBy", { name: "Awa" }));
    await shot(marie, "marie-desktop-answer-waiting");
    await marie.getByRole("button", { name: t("idea.client.waitingBy", { name: "Awa" }) }).click();
    await marie.getByRole("button", { name: t("idea.sidebar.pourQui") }).click();
    const comments = marie.getByRole("region", { name: t("idea.comments.title") });
    await expect(comments).toContainText(words.reply);
    await expect(comments).toContainText("Awa Diallo");
    expect(
      isLocalTime(await comments.locator("time").last().innerText(), new Date(), timeZone),
    ).toBe(true);
    await inLanguage(marie);
    await shot(marie, "marie-sees-the-answer");
  });

  // ---- The legal pages are one click away from the client side ---------------------------------------------
  await test.step("Marie reads the privacy notice from her account menu", async () => {
    await marie
      .getByRole("button", { name: new RegExp(`${cast.marie.name}.*`) })
      .first()
      .click();
    await marie.getByRole("link", { name: t("web.legal.link.privacy") }).click();
    await expect(
      marie.getByRole("heading", { level: 1, name: t("web.legal.privacy.title") }),
    ).toBeVisible();
    await inLanguage(marie);
    await shot(marie, "marie-privacy-notice");
  });
});
