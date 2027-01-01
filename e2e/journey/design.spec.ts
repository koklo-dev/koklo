import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { DESIGN_CAST as cast } from "./cast.ts";
import { API_PORT, SHOTS_DIR, WEB_PORT } from "./constants.ts";
import { codeFor, latestMail, signInLinkFor } from "./mailbox.ts";
import { patternOf, textOf } from "./texts.ts";

/**
 * The design journey of sprint 7 against the real stack (KO-711), with the preview modules `framing` and `design` turned
 * on (`playwright.design.config.ts`), in French. Koklo (the simulated AI) proposes the design system; Awa accepts it and
 * sends it to Marie, who validates it in "Votre projet". Awa changes Prune by hand: revision 2 goes back to Marie, who
 * validates it again. Koklo proposes the list of screens; Awa sets "Compte cliente" aside and validates the list; she
 * browses the journey Réserver and opens S-04's sheet. Then `koklo design pull S-04` (apps/cli), with a personal agent
 * token of Awa's, writes the brief in a folder, as in a code repository. Last, Awa opens S-04 in the Mockups app and has
 * Koklo (the simulated AI) draw S-06, "Paiement de l'acompte": a revision drawn by Koklo on the phone and the desktop,
 * the screen to review (KO-805).
 */

const ORIGIN = `http://localhost:${WEB_PORT}`;
const AI_KEY = "sk-ant-api03-JOURNEY-0000-4f2a";
const NEED = "Les clientes du salon réservent en ligne au lieu de téléphoner.";
/** The screen Awa sets aside, and why: board FinDesignListe's. */
const SET_ASIDE = { title: "Compte cliente", reason: "pas de compte en v0.1.0." };
/** The colour Awa changes by hand, as in KO-705's acceptance criterion. */
const PRUNE = { name: "Prune", before: "#4A2545", after: "#5A2D55" };
const RESERVER = "Réserver";
const S04 = { id: "S-04", title: "Choix du créneau" };
/** The screen Koklo draws in the Mockups app (KO-805), the first to draw of board FinMaquettesADessiner. */
const S06 = { id: "S-06", title: "Paiement de l’acompte" };
const CLI = fileURLToPath(new URL("../../apps/cli/src/main.ts", import.meta.url));

const t = (key: string, params: Record<string, string | number> = {}) => textOf("fr", key, params);
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const startingWith = (text: string) => new RegExp(`^${escapeRe(text)}`);

test("Koklo proposes the design system, Marie validates it, the team lists the screens and pulls a sheet", async ({
  browser,
}, info) => {
  test.setTimeout(360_000);
  const folder = join(SHOTS_DIR, "design");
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
  // The project's desktop, no window open (the new project opens on its info): where each step starts from.
  const projectId = new URL(awa.url()).searchParams.get("p") as string;
  const projectUrl = `/?p=${projectId}`;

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

  // ---- The design system -------------------------------------------------------------------------------------------
  const design = awa.getByRole("region", { name: t("design.app.title"), exact: true });
  const designSidebar = () =>
    design.getByRole("navigation", {
      name: t("shell.sidebar.label", { app: t("design.app.title") }),
    });
  /** The Design app, opened from the Framing folder's Design tile. */
  const openDesign = async () => {
    await awa.goto(projectUrl);
    await dock()
      .getByRole("button", { name: t("framing.app.title") })
      .click();
    await awa
      .getByRole("button", { name: startingWith(t("framing.deliverable.design")) })
      .first()
      .click();
    await expect(
      design.getByRole("heading", { level: 1, name: t("design.overview.title") }),
    ).toBeVisible();
  };
  const openCharte = async () => {
    await openDesign();
    await designSidebar()
      .getByRole("button", { name: startingWith(t("design.sidebar.system")) })
      .click();
  };

  await test.step("Awa opens the Design: nothing yet; Koklo proposes the design system", async () => {
    await openDesign();
    await expect(design.getByText(t("design.empty.text"))).toBeVisible();
    await shot(awa, "design-empty");
    await design.getByRole("button", { name: t("design.empty.propose") }).click();
    await expect(
      design.getByRole("heading", { level: 1, name: t("design.proposal.title") }),
    ).toBeVisible({ timeout: 60_000 });
    // The simulated AI's system: Prune from the idea, Fraunces and Inter.
    await expect(design.getByText(PRUNE.before)).toBeVisible();
    await expect(design.getByText(/Fraunces/).first()).toBeVisible();
    await shot(awa, "system-proposed");
  });

  await test.step("she accepts it and sends it to Marie", async () => {
    await design.getByRole("button", { name: t("design.proposal.accept") }).click();
    const send = design.getByRole("button", { name: t("design.review.send", { client: "Marie" }) });
    await expect(send).toBeVisible();
    await shot(awa, "system-accepted");
    await send.click();
    await expect(send).toHaveCount(0);
    await shot(awa, "system-sent");
  });

  const herWindow = marie.getByRole("region", { name: t("web.clientDesktop.label"), exact: true });
  const openHerCharte = async () => {
    await marie.goto("/");
    await marie
      .getByRole("button", { name: startingWith(t("web.clientDesktop.label")) })
      .first()
      .click();
    await herWindow.getByRole("button", { name: startingWith(t("design.client.system")) }).click();
  };

  await test.step("Marie reads La charte in her words and validates it", async () => {
    await openHerCharte();
    const validate = herWindow.getByRole("button", { name: t("design.client.validate") });
    await expect(validate).toBeVisible();
    // Her words: no hex codes.
    await expect(herWindow.getByText(PRUNE.before)).toHaveCount(0);
    await shot(marie, "marie-charte");
    await validate.click();
    await expect(validate).toHaveCount(0);
    await shot(marie, "marie-validated");
  });

  await test.step("Awa reads the validated charte, changes Prune by hand and saves revision 2", async () => {
    await openCharte();
    await expect(design.getByRole("heading", { level: 1, name: /^Charte/ })).toBeVisible();
    await design.getByRole("button", { name: t("design.charte.edit") }).click();
    await expect(
      design.getByRole("heading", { level: 1, name: t("design.edit.title") }),
    ).toBeVisible();
    await design
      .getByRole("button", { name: startingWith(PRUNE.name) })
      .first()
      .click();
    const value = design.getByLabel(t("design.inspector.value"));
    await value.fill(PRUNE.after);
    await shot(awa, "edit-prune");
    await design.getByRole("button", { name: t("design.edit.save") }).click();
    // Back on the charte, accepted again: to send to Marie.
    const send = design.getByRole("button", { name: t("design.review.send", { client: "Marie" }) });
    await expect(send).toBeVisible();
    await expect(design.getByText(PRUNE.after)).toBeVisible();
    await send.click();
    await expect(send).toHaveCount(0);
    await shot(awa, "revision-2-sent");
  });

  await test.step("Marie gets revision 2 to validate, and validates it", async () => {
    await openHerCharte();
    const validate = herWindow.getByRole("button", { name: t("design.client.validate") });
    await expect(validate).toBeVisible();
    await shot(marie, "marie-revision-2");
    await validate.click();
    await expect(validate).toHaveCount(0);
  });

  // ---- The list of screens -----------------------------------------------------------------------------------------
  await test.step("Koklo proposes the list of screens; Awa sets Compte cliente aside and validates the list", async () => {
    await openDesign();
    await designSidebar()
      .getByRole("button", { name: startingWith(t("design.sidebar.screens")) })
      .click();
    await design.getByRole("button", { name: t("design.empty.propose") }).click();
    const table = design.getByRole("table", { name: t("design.list.table") });
    await expect(table).toBeVisible({ timeout: 60_000 });
    await expect(table.getByRole("row")).toHaveCount(16);
    await design
      .getByRole("button", { name: t("design.list.dismissLabel", { title: SET_ASIDE.title }) })
      .click();
    const dialog = awa.getByRole("dialog", {
      name: t("design.list.dismissTitle", { title: SET_ASIDE.title }),
    });
    await dialog.getByLabel(t("design.list.reason")).fill(SET_ASIDE.reason);
    await dialog.getByRole("button", { name: t("design.list.dismiss") }).click();
    await expect(dialog).toHaveCount(0);
    await expect(table).toContainText(SET_ASIDE.reason);
    await shot(awa, "list-one-set-aside");
    await design.getByRole("button", { name: t("design.list.validate") }).click();
    await expect(design.getByRole("table", { name: t("design.screens.table") })).toBeVisible();
    await shot(awa, "screens-by-journey");
  });

  await test.step("she browses the journey Réserver and opens S-04's sheet", async () => {
    await design
      .getByRole("table", { name: t("design.screens.table") })
      .getByRole("row", { name: startingWith(RESERVER) })
      .click();
    const journey = design.getByRole("table", {
      name: t("design.journey.table", { title: RESERVER }),
    });
    await expect(journey).toBeVisible();
    await expect(journey.getByRole("row")).toHaveCount(8);
    await shot(awa, "journey-reserver");
    await journey.getByRole("row", { name: new RegExp(escapeRe(S04.title)) }).click();
    await expect(
      design.getByRole("table", { name: t("design.sheet.table", { id: S04.id }) }),
    ).toBeVisible();
    await expect(design.getByRole("heading", { level: 1, name: S04.title })).toBeVisible();
    await expect(design.getByText(`koklo design pull ${S04.id}`)).toBeVisible();
    await shot(awa, "sheet-s04");
  });

  // ---- What the coding agent receives ---------------------------------------------------------------------------------
  await test.step("koklo design pull S-04 writes the brief with Awa's personal agent token", async () => {
    const created = await awa.request.post("/rpc/agents/createToken", {
      data: { json: { name: "Journey" } },
      headers: { origin: ORIGIN },
    });
    expect(created.ok(), await created.text()).toBe(true);
    const { token } = ((await created.json()) as { json: { token: string } }).json;
    const repository = mkdtempSync(join(tmpdir(), "koklo-journey-repo-"));
    try {
      const pulled = spawnSync("node", [CLI, "design", "pull", S04.id, "--project", projectId], {
        cwd: repository,
        env: { ...process.env, KOKLO_TOKEN: token, KOKLO_URL: `http://localhost:${API_PORT}` },
        encoding: "utf8",
        timeout: 60_000,
      });
      expect(pulled.status, pulled.stderr).toBe(0);
      const brief = join(repository, ".koklo", "screens", S04.id, "brief.json");
      expect(existsSync(brief)).toBe(true);
      const read = JSON.parse(readFileSync(brief, "utf8")) as {
        screen: { id: string; title: string };
        system: { revision: number } | null;
        command: string;
      };
      expect(read.screen).toMatchObject({ id: S04.id, title: S04.title });
      expect(read.system?.revision).toBe(2);
      expect(read.command).toBe(`koklo design pull ${S04.id}`);
      expect(
        readFileSync(join(repository, ".koklo", "screens", S04.id, "brief.md"), "utf8"),
      ).toContain(`# ${S04.id} · ${S04.title}`);
    } finally {
      rmSync(repository, { recursive: true, force: true });
    }
  });
  // ---- Koklo draws a screen (KO-805) ---------------------------------------------------------------------------------
  await test.step("Awa opens the Mockups app from the sheet and has Koklo draw S-06: it is to review", async () => {
    await design.getByRole("button", { name: t("design.sheet.openMockups") }).click();
    const mockups = awa.getByRole("region", { name: t("mockups.app.title"), exact: true });
    await expect(mockups).toBeVisible();
    await mockups
      .getByRole("list", { name: RESERVER })
      .getByRole("button", { name: startingWith(S06.title) })
      .click();
    await expect(mockups.getByRole("heading", { level: 1, name: S06.title })).toBeVisible();
    await mockups.getByRole("button", { name: t("mockups.koklo.draw") }).click();
    await expect(
      mockups.getByTitle(
        t("mockups.frame.title", { id: S06.id, support: t("mockups.support.phone") }),
      ),
    ).toBeVisible({ timeout: 60_000 });
    await expect(mockups.getByText(t("mockups.chip.toReview"), { exact: true })).toBeVisible();
    await shot(awa, "mockups-s06-drawn-by-koklo");
    await mockups.getByRole("radio", { name: t("mockups.support.desktop") }).click();
    await expect(
      mockups.getByTitle(
        t("mockups.frame.title", { id: S06.id, support: t("mockups.support.desktop") }),
      ),
    ).toBeVisible();
    await shot(awa, "mockups-s06-desktop");
  });
  // ---- The team reviews the screen and sends it to Marie (KO-806) ---------------------------------------------------
  await test.step("Awa reviews S-06 drawn by Koklo, plays it, and sends it to Marie: it is with her", async () => {
    const mockups = awa.getByRole("region", { name: t("mockups.app.title"), exact: true });
    await expect(
      mockups.getByRole("heading", { name: t("mockups.review.drawnByKoklo") }),
    ).toBeVisible();
    await mockups.getByRole("button", { name: t("mockups.play.label") }).click();
    await expect(mockups.getByRole("button", { name: t("mockups.play.quit") })).toBeVisible();
    await awa.keyboard.press("Escape");
    await expect(mockups.getByRole("button", { name: t("mockups.play.label") })).toBeVisible();
    await mockups
      .getByRole("button", { name: startingWith(t("mockups.review.send", { client: "" })) })
      .click();
    // The chip "Chez Marie", in the screen's bar.
    const chip = new RegExp(`^${escapeRe(t("mockups.chip.withClient", { client: "" }))}\\S+$`);
    await expect(mockups.getByText(chip)).toBeVisible();
    await shot(awa, "mockups-s06-with-marie");
  });
});
