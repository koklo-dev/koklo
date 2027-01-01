import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { MOCKUPS_CAST as cast } from "./cast.ts";
import { API_PORT, SHOTS_DIR, WEB_PORT } from "./constants.ts";
import { codeFor, latestMail, signInLinkFor } from "./mailbox.ts";
import { patternOf, textOf } from "./texts.ts";

/**
 * The mockups journey of sprint 8 against the real stack (KO-811), with the preview modules `framing`, `functional`,
 * `design` and `mockups` turned on (`playwright.mockups.config.ts`), in French. As the design journey does in short, Awa
 * sets up the project, Koklo (the simulated AI) proposes the Functional spec, the charte (which Marie validates) and the
 * list of screens, which Awa validates. Then a local agent draws S-05 "Vos coordonnées": `koklo design pull S-05` with
 * a personal agent token writes the brief and the drawing instructions, the agent writes `phone.html` and
 * `desktop.html` beside them, and `koklo design push S-05` sends them and prints Koklo's check. Awa reads the check in
 * the Mockups app and sends the screen to Marie. Marie pins a word on the button; Awa answers it and Marie reads the
 * answer. Marie asks a change; Awa retouches the button by hand (version 2) and sends it again; Marie validates it. The
 * other screens of v0.1.0 are drawn, sent and validated over `/rpc`, S-05's sheet in the Design shows its mockup, and Awa
 * freezes the Design for v0.1.0.
 */

const ORIGIN = `http://localhost:${WEB_PORT}`;
const AI_KEY = "sk-ant-api03-JOURNEY-0000-4f2a";
const NEED = "Les clientes du salon réservent en ligne au lieu de téléphoner.";
const RESERVER = "Réserver";
/** The screen the local agent draws; it serves F-007, the reminder the day before, whose two criteria it marks. */
const S05 = { id: "S-05", title: "Vos coordonnées" };
const BUTTON = { before: "Continuer vers le paiement", after: "Payer l’acompte" };
const WORD = `Pourquoi pas « ${BUTTON.after} » sur le bouton ?`;
const ANSWER = "Bonne idée, on le change.";
const CHANGE = `Le bouton devrait dire « ${BUTTON.after} ».`;
const CLI = fileURLToPath(new URL("../../apps/cli/src/main.ts", import.meta.url));

const t = (key: string, params: Record<string, string | number> = {}) => textOf("fr", key, params);
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const startingWith = (text: string) => new RegExp(`^${escapeRe(text)}`);

/**
 * S-05 as the agent draws it, in the simulated charte (Prune, Rose poudré, Crème, Encre; Fraunces and Inter): the
 * fields, the SMS reminder and its cancel note marked as F-007's two criteria, and the button to S-06.
 */
function documentOf(width: number): string {
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=${width}"><title>${S05.title}</title>
<style>
:root { --prune: #4A2545; --rose: #F3D9D6; --creme: #FBF6F1; --encre: #1D1B1F; }
body { margin: 0; background: var(--creme); color: var(--encre); font-family: "Inter", sans-serif; }
main { box-sizing: border-box; max-width: 460px; margin: 0 auto; padding: 32px 20px; display: flex; flex-direction: column; gap: 16px; }
h1 { margin: 0; font-family: "Fraunces", serif; font-size: 30px; font-weight: 500; }
label { display: block; margin-bottom: 6px; font-size: 14px; font-weight: 600; }
.field { box-sizing: border-box; width: 100%; height: 44px; padding: 0 12px; border: 1px solid var(--rose); border-radius: 10px; background: #FFFFFF; font-size: 15px; line-height: 44px; }
.note { margin: 0; font-size: 13px; }
.cta { height: 52px; border: 0; border-radius: 12px; background: var(--prune); color: var(--creme); font-family: "Inter", sans-serif; font-size: 16px; font-weight: 600; }
</style></head>
<body><main>
<h1 data-k="title">${S05.title}</h1>
<div data-k="name"><label>Prénom et nom</label><div class="field">Inès Martin</div></div>
<div data-k="phone"><label>Téléphone</label><div class="field">06 12 34 56 78</div></div>
<p class="note" data-k="reminder" data-criterion="F-007.1">Me rappeler par SMS la veille</p>
<p class="note" data-k="cancel" data-criterion="F-007.2">Le SMS permet d’annuler.</p>
<button class="cta" data-k="cta" data-component="Bouton principal" data-goto="S-06">${BUTTON.before}</button>
</main></body></html>
`;
}

test("a local agent draws S-05, Marie pins a word, asks a change and validates, the Design freezes", async ({
  browser,
}, info) => {
  test.setTimeout(480_000);
  const folder = join(SHOTS_DIR, "mockups");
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
  /** An operation over `/rpc`, as `page`'s person; fails the journey on a refusal. */
  const rpc = async <T>(page: Page, operation: string, input: Record<string, unknown>) => {
    const response = await page.request.post(`/rpc/${operation.replace(".", "/")}`, {
      data: { json: input },
      headers: { origin: ORIGIN },
    });
    expect(response.ok(), `${operation}: ${await response.text()}`).toBe(true);
    return ((await response.json()) as { json: T }).json;
  };

  const awa = await person(browser);
  const dock = () => awa.getByRole("navigation", { name: t("shell.dock.label") });

  // ---- The agency, the project and its client, as the other journeys set them up -------------------------------------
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
  const projectId = new URL(awa.url()).searchParams.get("p") as string;
  const projectUrl = `/?p=${projectId}`;

  await test.step("she writes the need, publishes the idea and invites Marie", async () => {
    await awa.getByRole("button", { name: t("idea.app.title"), exact: true }).click();
    await awa.getByRole("textbox", { name: t("idea.page.besoinTitle") }).fill(NEED);
    await expect(awa.getByText(t("idea.save.saved")).first()).toBeVisible();
    await awa.getByRole("button", { name: t("idea.publish.button") }).click();
    await expect(awa.getByRole("status").filter({ hasText: /./ }).first()).toBeVisible();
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

  // ---- What the screens are drawn from: the Functional spec, the charte, the list -------------------------------------
  const openFraming = async () => {
    await awa.goto(projectUrl);
    await dock()
      .getByRole("button", { name: t("framing.app.title") })
      .click();
  };

  await test.step("Koklo proposes the Functional spec: F-007 is the reminder the day before", async () => {
    await openFraming();
    await awa
      .getByRole("button", { name: startingWith(t("framing.deliverable.functional")) })
      .click();
    await awa.getByRole("button", { name: t("functional.empty.propose") }).click();
    const dialog = awa.getByRole("dialog", { name: t("functional.propose.title") });
    await dialog.getByRole("button", { name: t("functional.propose.run") }).click();
    await expect(awa.getByRole("table").first()).toContainText("Rappels", { timeout: 60_000 });
    const feature = await rpc<{ feature: { criteria: unknown[] } }>(awa, "functional.get", {
      projectId,
      feature: "F-007",
    });
    expect(feature.feature.criteria).toHaveLength(2);
  });

  const design = awa.getByRole("region", { name: t("design.app.title"), exact: true });
  const designSidebar = () =>
    design.getByRole("navigation", {
      name: t("shell.sidebar.label", { app: t("design.app.title") }),
    });
  const openDesign = async () => {
    await openFraming();
    await awa
      .getByRole("button", { name: startingWith(t("framing.deliverable.design")) })
      .first()
      .click();
    await expect(
      design.getByRole("heading", { level: 1, name: t("design.overview.title") }),
    ).toBeVisible();
  };
  const herWindow = marie.getByRole("region", { name: t("web.clientDesktop.label"), exact: true });
  const openHerWindow = async () => {
    await marie.goto("/");
    await marie
      .getByRole("button", { name: startingWith(t("web.clientDesktop.label")) })
      .first()
      .click();
  };

  await test.step("Koklo proposes the charte, Awa sends it and Marie validates it", async () => {
    await openDesign();
    await design.getByRole("button", { name: t("design.empty.propose") }).click();
    await expect(
      design.getByRole("heading", { level: 1, name: t("design.proposal.title") }),
    ).toBeVisible({ timeout: 60_000 });
    await design.getByRole("button", { name: t("design.proposal.accept") }).click();
    const send = design.getByRole("button", { name: t("design.review.send", { client: "Marie" }) });
    await send.click();
    await expect(send).toHaveCount(0);
    await openHerWindow();
    await herWindow.getByRole("button", { name: startingWith(t("design.client.system")) }).click();
    const validate = herWindow.getByRole("button", { name: t("design.client.validate") });
    await validate.click();
    await expect(validate).toHaveCount(0);
  });

  await test.step("Koklo proposes the list of screens and Awa validates it", async () => {
    await openDesign();
    await designSidebar()
      .getByRole("button", { name: startingWith(t("design.sidebar.screens")) })
      .click();
    await design.getByRole("button", { name: t("design.empty.propose") }).click();
    await expect(design.getByRole("table", { name: t("design.list.table") })).toBeVisible({
      timeout: 60_000,
    });
    // "Compte cliente" stays out of v0.1.0, as in the design journey: 14 screens to draw.
    await design
      .getByRole("button", { name: t("design.list.dismissLabel", { title: "Compte cliente" }) })
      .click();
    const dialog = awa.getByRole("dialog", {
      name: t("design.list.dismissTitle", { title: "Compte cliente" }),
    });
    await dialog.getByLabel(t("design.list.reason")).fill("pas de compte en v0.1.0.");
    await dialog.getByRole("button", { name: t("design.list.dismiss") }).click();
    await expect(dialog).toHaveCount(0);
    await design.getByRole("button", { name: t("design.list.validate") }).click();
    await expect(design.getByRole("table", { name: t("design.screens.table") })).toBeVisible();
  });

  // ---- A local agent draws S-05 (KO-804) -------------------------------------------------------------------------------
  let token = "";
  await test.step("koklo design pull S-05, then koklo design push S-05 prints Koklo's check", async () => {
    const created = await rpc<{ token: string }>(awa, "agents.createToken", {
      name: "Claude Code · poste d’Awa",
    });
    token = created.token;
    const repository = mkdtempSync(join(tmpdir(), "koklo-journey-mockups-"));
    const koklo = (...args: string[]) =>
      spawnSync("node", [CLI, "design", ...args, "--project", projectId], {
        cwd: repository,
        env: { ...process.env, KOKLO_TOKEN: token, KOKLO_URL: `http://localhost:${API_PORT}` },
        encoding: "utf8",
        timeout: 60_000,
      });
    try {
      const pulled = koklo("pull", S05.id);
      expect(pulled.status, pulled.stderr).toBe(0);
      const screenFolder = join(repository, ".koklo", "screens", S05.id);
      expect(readFileSync(join(screenFolder, "brief.md"), "utf8")).toContain(
        `# ${S05.id} · ${S05.title}`,
      );
      expect(readFileSync(join(screenFolder, "instructions.md"), "utf8")).toContain(
        `koklo design push ${S05.id}`,
      );
      // Nothing drawn yet: the pull writes no mockup.
      expect(existsSync(join(screenFolder, "phone.html"))).toBe(false);
      // The agent draws the screen on both supports, beside the brief.
      writeFileSync(join(screenFolder, "phone.html"), documentOf(390));
      writeFileSync(join(screenFolder, "desktop.html"), documentOf(1440));
      const pushed = koklo("push", S05.id);
      expect(pushed.status, pushed.stderr).toBe(0);
      const printed = `${pushed.stdout}${pushed.stderr}`;
      expect(printed).toContain(`Pushed ${S05.id}: version 1 on phone, desktop.`);
      // The colours and fonts are the charte's, and F-007's two criteria are read and marked (KO-811's fix).
      expect(printed).toContain("The 2 criteria of F-007 have their element.");
      expect(printed).toContain("Everything Koklo checks passed.");
    } finally {
      rmSync(repository, { recursive: true, force: true });
    }
  });

  const mockups = awa.getByRole("region", { name: t("mockups.app.title"), exact: true });
  const phoneFrame = () =>
    mockups.getByTitle(
      t("mockups.frame.title", { id: S05.id, support: t("mockups.support.phone") }),
    );
  /** The Mockups app on S-05, opened from S-05's sheet in the Design (`Ouvrir dans Maquettes`). */
  const openS05 = async () => {
    await openDesign();
    await designSidebar()
      .getByRole("button", { name: startingWith(t("design.sidebar.screens")) })
      .click();
    await design
      .getByRole("table", { name: t("design.screens.table") })
      .getByRole("row", { name: startingWith(RESERVER) })
      .click();
    await design
      .getByRole("table", { name: t("design.journey.table", { title: RESERVER }) })
      .getByRole("row", { name: new RegExp(escapeRe(S05.title)) })
      .click();
    await design.getByRole("button", { name: t("design.sheet.openMockups") }).click();
    await expect(mockups).toBeVisible();
    await mockups
      .getByRole("list", { name: RESERVER })
      .getByRole("button", { name: startingWith(S05.title) })
      .click();
    await expect(mockups.getByRole("heading", { level: 1, name: S05.title })).toBeVisible();
    await expect(phoneFrame()).toBeVisible();
  };
  const sendToMarie = async () => {
    await mockups.getByRole("tab", { name: t("mockups.tab.agent") }).click();
    await mockups
      .getByRole("button", { name: t("mockups.review.send", { client: "Marie" }) })
      .click();
    await expect(
      mockups.getByText(t("mockups.chip.withClient", { client: "Marie" }), { exact: true }),
    ).toBeVisible();
  };

  await test.step("Awa reads the screen drawn by the agent and Koklo's check, and sends it to Marie", async () => {
    await openS05();
    await expect(mockups.getByText(t("mockups.chip.toReview"), { exact: true })).toBeVisible();
    await expect(mockups.getByText(t("mockups.check.title"))).toBeVisible();
    await expect(mockups.getByText(t("mockups.check.charte"))).toBeVisible();
    await expect(mockups.getByText("Les 2 critères de F-007 ont leur élément")).toBeVisible();
    await expect(mockups.getByText(t("mockups.check.layoutTwo"))).toBeVisible({ timeout: 30_000 });
    await shot(awa, "s05-pushed-checked");
    await sendToMarie();
    await shot(awa, "s05-with-marie");
  });

  // ---- Marie's screen: a word pinned on the button (KO-809) ------------------------------------------------------------
  const openHerScreen = async () => {
    await openHerWindow();
    await herWindow
      .getByRole("button", { name: startingWith(t("design.clientScreens.title")) })
      .click();
    await herWindow.getByRole("button", { name: startingWith(S05.title) }).click();
    await expect(herWindow.getByRole("heading", { level: 1, name: S05.title })).toBeVisible();
    await expect(
      herWindow.getByTitle(
        t("design.clientScreen.frame", {
          title: S05.title,
          support: t("design.clientScreen.onPhone"),
        }),
      ),
    ).toBeVisible();
  };

  await test.step("Marie opens S-05 in Votre projet and pins a word on the button", async () => {
    await openHerScreen();
    await shot(marie, "marie-s05");
    await herWindow
      .getByRole("button", {
        name: t("design.clientScreen.wordPlaces", { support: t("design.clientScreen.onPhone") }),
      })
      .press("Enter");
    await herWindow
      .getByRole("combobox", { name: "Sur", exact: true })
      .selectOption({ label: BUTTON.before });
    await herWindow.getByRole("textbox", { name: t("design.clientScreen.word") }).fill(WORD);
    await shot(marie, "marie-pins-a-word");
    await herWindow
      .getByRole("button", { name: t("design.clientScreen.wordSend"), exact: true })
      .click();
    await expect(herWindow.locator('[data-pin="1"]').first()).toBeVisible();
    await expect(herWindow.getByText(WORD)).toBeVisible();
  });

  await test.step("Awa reads the word in Avis, pin 1 on the canvas, and answers it", async () => {
    await awa.reload();
    await expect(phoneFrame()).toBeVisible();
    await mockups.getByRole("tab", { name: t("mockups.tab.comments") }).click();
    await expect(mockups.getByText(WORD)).toBeVisible();
    await expect(mockups.locator('[data-pin="1"]').first()).toBeVisible();
    const reply = mockups.getByPlaceholder(t("mockups.comments.reply"));
    await reply.fill(ANSWER);
    await reply.press("Enter");
    await expect(mockups.getByText(ANSWER)).toBeVisible();
    await shot(awa, "avis-answered");
  });

  await test.step("Marie reads the answer under her word, and asks a change", async () => {
    await openHerScreen();
    await expect(herWindow.getByText(ANSWER)).toBeVisible();
    await herWindow.getByRole("button", { name: t("design.client.requestChange") }).click();
    const dialog = marie.getByRole("dialog", { name: t("design.change.title") });
    await dialog.getByLabel(t("design.change.label")).fill(CHANGE);
    await dialog.getByRole("button", { name: t("design.change.send") }).click();
    await expect(herWindow.getByText(t("design.clientScreen.asked")).first()).toBeVisible();
    await shot(marie, "marie-asks-a-change");
  });

  // ---- The team retouches the screen by hand (KO-807) and sends it again -----------------------------------------------
  await test.step("Awa reads the request, retouches the button's text: version 2, sent again", async () => {
    await awa.reload();
    await expect(phoneFrame()).toBeVisible();
    await expect(mockups.getByText(t("mockups.chip.toReview"), { exact: true })).toBeVisible();
    await mockups.getByRole("tab", { name: t("mockups.tab.comments") }).click();
    await expect(mockups.getByRole("list", { name: t("mockups.requests.label") })).toContainText(
      CHANGE,
    );
    await mockups.getByRole("tab", { name: t("mockups.tab.retouch") }).click();
    await mockups
      .getByRole("button", {
        name: t("mockups.retouch.pick", { name: `Bouton « ${BUTTON.before} »` }),
      })
      .click();
    await expect(mockups.getByText(t("mockups.retouch.selected"))).toBeVisible();
    await mockups.getByRole("textbox", { name: t("mockups.retouch.text") }).fill(BUTTON.after);
    await mockups.getByRole("button", { name: t("mockups.retouch.save") }).click();
    await expect(mockups.getByRole("button", { name: t("mockups.retouch.save") })).toHaveCount(0);
    await expect
      .poll(async () => {
        const read = await rpc<{ mockup: { revision: number } | null }>(awa, "mockups.mockup", {
          projectId,
          screenId: S05.id,
        });
        return read.mockup?.revision;
      })
      .toBe(2);
    await shot(awa, "retouched-version-2");
    await sendToMarie();
  });

  await test.step("Marie validates version 2 of S-05, on the computer and the phone", async () => {
    await openHerScreen();
    const validate = herWindow.getByRole("button", { name: t("design.clientScreen.validate") });
    await validate.click();
    await expect(validate).toHaveCount(0);
    await expect(
      herWindow.getByText(patternOf("fr", "design.clientScreen.validatedMine", {})),
    ).toBeVisible();
    await shot(marie, "marie-validated");
    const read = await rpc<{
      revision: number;
      validated: { supports: string[]; mine: boolean } | null;
    }>(marie, "mockups.clientScreen", { projectId, screenId: S05.id });
    expect(read.revision).toBe(2);
    // Her validation is of version 2, on both supports.
    expect(read).toMatchObject({
      validated: { supports: ["phone", "desktop"], mine: true },
    });
  });

  // ---- Every screen of v0.1.0 validated, the Design frozen (KO-810, KO-711) --------------------------------------------
  await test.step("the other screens are drawn, sent and validated over /rpc", async () => {
    const listed = await rpc<{ journeys: { screens: { id: string; state: string }[] }[] }>(
      awa,
      "mockups.screens",
      { projectId },
    );
    const waiting = listed.journeys
      .flatMap((journey) => journey.screens)
      .filter((screen) => screen.state !== "validated");
    expect(waiting.length).toBe(13);
    for (const { id } of waiting) {
      const pushed = await rpc<{ revision: number }>(awa, "mockups.push", {
        projectId,
        screenId: id,
        documents: { phone: documentOf(390), desktop: documentOf(1440) },
      });
      await rpc(awa, "mockups.sendToClient", { projectId, screenId: id });
      await rpc(marie, "mockups.validate", { projectId, screenId: id, revision: pushed.revision });
    }
  });

  await test.step("S-05's sheet in the Design shows its mockup, validated by Marie", async () => {
    await openDesign();
    await designSidebar()
      .getByRole("button", { name: startingWith(t("design.sidebar.screens")) })
      .click();
    await design
      .getByRole("table", { name: t("design.screens.table") })
      .getByRole("row", { name: startingWith(RESERVER) })
      .click();
    await design
      .getByRole("table", { name: t("design.journey.table", { title: RESERVER }) })
      .getByRole("row", { name: new RegExp(escapeRe(S05.title)) })
      .click();
    await expect(design.locator('[data-mockup="drawn"]')).toBeVisible();
    await expect(
      design.getByText(t("design.sheet.mockupValidated", { client: "Marie" })),
    ).toBeVisible();
    await shot(awa, "sheet-s05-mockup");
  });

  await test.step("Awa freezes the Design for v0.1.0", async () => {
    await openDesign();
    await design
      .getByRole("button", { name: t("design.freeze.button", { version: "0.1.0" }) })
      .click();
    await expect(design.getByText(t("design.frozen.title", { version: "0.1.0" }))).toBeVisible();
    await shot(awa, "design-frozen");
  });
});
