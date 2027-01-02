import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { ACCEPTANCE_CAST as cast, KARIM } from "./cast.ts";
import { API_PORT, MAIL_LOG, SHOTS_DIR, WEB_PORT, WEBHOOK_SECRET } from "./constants.ts";
import { codeFor, latestMail, signInLinkFor } from "./mailbox.ts";
import { patternOf, textOf } from "./texts.ts";

/**
 * The acceptance journey of sprint 10 against the real stack (KO-1013), with the preview modules `framing`,
 * `functional`, `review`, `versions`, `design`, `mockups`, `tickets`, `agents` and `acceptance` turned on
 * (`playwright.acceptance.config.ts`), in French. As the tickets journey does, in short: up to v0.1.0 signed by Marie,
 * its tickets created and done (the tickets journey builds one of them; here they are moved to done). Then: Awa opens
 * Recette, Koklo proposes campaign R-1 with Marie's trials, and she opens it on the staging commit; the CI reports its
 * run with `koklo acceptance report --junit`; Karim, a developer, plays the one scenario no test carries; Marie plays
 * her trials and says "Ça ne marche pas" on two; Awa classifies the first a blocking defect (its ticket), it is fixed
 * and the CI reports a new commit; Marie plays it again; the second goes to v0.2.0; Koklo writes the release notes; the
 * report is sent; an agent, the team's or Marie's own, is refused `acceptance_sign`; Marie signs; the release pull
 * request's signed webhooks get `koklo/version` green on the accepted commit and red on a later one. Each person's calls
 * (the screen's and the journey's own over `/rpc`) are counted per minute: the journey fails, with the count, when a
 * person's busiest minute of the acceptance goes above 240 (KO-1282's target, 80 % of the default rate limit).
 */

const ORIGIN = `http://localhost:${WEB_PORT}`;
const API = `http://localhost:${API_PORT}`;
const AI_KEY = "sk-ant-api03-JOURNEY-0000-4f2a";
const NEED = "Les clientes du salon réservent en ligne au lieu de téléphoner.";
const CLI = fileURLToPath(new URL("../../apps/cli/src/main.ts", import.meta.url));
/** The groups of the Functional spec the simulated AI proposes (`core/llm/src/testing/functional-answers.ts`). */
const GROUPS = [
  "Prestations",
  "Réservation d’un créneau",
  "Paiement de l’acompte",
  "Rappels",
  "Agenda du salon",
  "Connexion de l’équipe du salon",
];
/**
 * The commits the CI deploys on the staging environment: the one R-1 opens on, the defect's fix Marie accepts, and a
 * later one pushed on the release pull request after she signed.
 */
const COMMITS = {
  opened: "a3f9c21".padEnd(40, "1"),
  fixed: "b7e4d10".padEnd(40, "2"),
  later: "c91a5e3".padEnd(40, "3"),
};
/** KO-1282's target: 80 % of a person's 300 calls a minute. */
const BUSIEST_MINUTE_MAX = 240;

// Plural messages, which `textOf` does not fill, written out.
/** `review.group.accept`: `Accepter les N`, or `Accepter la proposition` when one is left. */
const ACCEPT_GROUP = /^Accepter (les \d+|la proposition)$/;
/** `tickets.breakdown.cardTitle`: `Koklo propose 14 tickets en 2 sprints d’une semaine`. */
const PROPOSED = /^Koklo propose \d+ tickets en \d+ sprints? d’une semaine$/;
/** `tickets.breakdown.create`: `Créer les 14 tickets`. */
const CREATE = /^Créer les \d+ tickets$/;
/** `acceptance.classify.option`'s choices. */
const BLOCKING = "Anomalie bloquante";
const CHANGE_REQUEST = "Demande de changement";

const t = (key: string, params: Record<string, string | number> = {}) => textOf("fr", key, params);
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const startingWith = (text: string) => new RegExp(`^${escapeRe(text)}`);

/**
 * A screen of v0.1.0 as drawn, in the simulated charte, its elements keyed with `data-k`. The built page is the same
 * document, its button `shift` pixels lower.
 */
function documentOf(width: number, shift = 0): string {
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=${width}"><title>Vos coordonnées</title>
<style>
:root { --prune: #4A2545; --rose: #F3D9D6; --creme: #FBF6F1; --encre: #1D1B1F; }
body { margin: 0; background: var(--creme); color: var(--encre); font-family: "Inter", sans-serif; }
main { box-sizing: border-box; max-width: 460px; margin: 0 auto; padding: 32px 20px; display: flex; flex-direction: column; gap: 16px; }
h1 { margin: 0; font-family: "Fraunces", serif; font-size: 30px; font-weight: 500; }
label { display: block; margin-bottom: 6px; font-size: 14px; font-weight: 600; }
.field { box-sizing: border-box; width: 100%; height: 44px; padding: 0 12px; border: 1px solid var(--rose); border-radius: 10px; background: #FFFFFF; font-size: 15px; line-height: 44px; }
.cta { height: 52px; margin-top: ${shift}px; border: 0; border-radius: 12px; background: var(--prune); color: var(--creme); font-family: "Inter", sans-serif; font-size: 16px; font-weight: 600; }
</style></head>
<body><main>
<h1 data-k="title">Vos coordonnées</h1>
<div data-k="name"><label>Prénom et nom</label><div class="field">Inès Martin</div></div>
<div data-k="phone"><label>Téléphone</label><div class="field">06 12 34 56 78</div></div>
<button class="cta" data-k="cta" data-component="Bouton principal">Continuer</button>
</main></body></html>
`;
}

/** The agent's MCP door, spoken as JSON-RPC over HTTP (stateless, JSON answers): what Claude Code sends. */
async function mcp(
  token: string,
  method: "tools/list" | "tools/call",
  params: Record<string, unknown> = {},
): Promise<{
  tools?: { name: string }[];
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: { type: string; text: string }[];
}> {
  const response = await fetch(`${API}/mcp`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = (await response.json()) as { result?: never; error?: { message: string } };
  expect(body.error, `${method} ${JSON.stringify(params)}: ${body.error?.message}`).toBeUndefined();
  return body.result as never;
}

test("Awa opens R-1, the CI and Karim play the scenarios, Marie plays her trials and signs, koklo/version turns green", async ({
  browser,
}, info) => {
  test.setTimeout(900_000);
  const folder = join(SHOTS_DIR, "acceptance");
  mkdirSync(folder, { recursive: true });
  let shotNumber = 0;
  const shot = async (current: Page, name: string) => {
    shotNumber += 1;
    await current.screenshot({
      path: join(folder, `${String(shotNumber).padStart(2, "0")}-${name}.png`),
    });
  };
  const person = async (from: Browser, name: string): Promise<Page> => {
    const page = await (await from.newContext(info.project.use)).newPage();
    const calls: { at: number; operation: string }[] = [];
    reads.set(name, calls);
    callsOf.set(page, calls);
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/rpc/")) calls.push({ at: Date.now(), operation: path.slice(5) });
    });
    return page;
  };
  /** Each person's calls, the screen's and the journey's own over `/rpc`: the rate limit counts them all (KO-1280). */
  const callsOf = new Map<Page, { at: number; operation: string }[]>();
  /** An operation over `/rpc`, as `page`'s person; fails the journey on a refusal. */
  const rpc = async <T>(page: Page, operation: string, input: Record<string, unknown>) => {
    callsOf.get(page)?.push({ at: Date.now(), operation: operation.replace(".", "/") });
    const response = await page.request.post(`/rpc/${operation.replace(".", "/")}`, {
      data: { json: input },
      headers: { origin: ORIGIN },
    });
    expect(response.ok(), `${operation}: ${await response.text()}`).toBe(true);
    return ((await response.json()) as { json: T }).json;
  };

  const awa = await person(browser, "awa");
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
  /**
   * Back to the project's desktop by closing its windows, as a person does, not by loading the page again: each load
   * reads the whole desktop (KO-1280).
   */
  const backToDesktop = async () => {
    const close = awa
      .getByRole("group", { name: t("shell.window.controls") })
      .getByRole("button", { name: t("shell.window.close"), exact: true })
      .filter({ visible: true });
    while ((await close.count()) > 0) await close.first().dispatchEvent("click");
    await expect(close).toHaveCount(0);
  };

  await test.step("she writes the need, publishes the idea and invites Marie", async () => {
    await awa.getByRole("button", { name: t("idea.app.title"), exact: true }).click();
    await awa.getByRole("textbox", { name: t("idea.page.besoinTitle") }).fill(NEED);
    await expect(awa.getByText(t("idea.save.saved")).first()).toBeVisible();
    await awa.getByRole("button", { name: t("idea.publish.button") }).click();
    await expect(awa.getByRole("status").filter({ hasText: /./ }).first()).toBeVisible();
    await backToDesktop();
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

  const marie = await person(browser, "marie");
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

  // ---- Up to v0.1.0 signed with its validated screens, as the mockups journey does it in short --------------------------
  const openFraming = async () => {
    await backToDesktop();
    await dock()
      .getByRole("button", { name: t("framing.app.title") })
      .click();
  };
  const review = awa.getByRole("region", { name: t("review.app.title") });
  const reviewSidebar = review.getByRole("navigation", {
    name: t("shell.sidebar.label", { app: t("review.app.title") }),
  });

  await test.step("Koklo proposes the Functional spec, Awa accepts it in the Review and freezes it", async () => {
    await openFraming();
    await awa
      .getByRole("button", { name: startingWith(t("framing.deliverable.functional")) })
      .click();
    await awa.getByRole("button", { name: t("functional.empty.propose") }).click();
    const dialog = awa.getByRole("dialog", { name: t("functional.propose.title") });
    await dialog.getByRole("button", { name: t("functional.propose.run") }).click();
    await expect(awa.getByRole("button", { name: t("functional.review.open") })).toBeVisible({
      timeout: 60_000,
    });
    await awa.getByRole("button", { name: t("shell.koklo.close") }).click();
    await awa.getByRole("button", { name: t("functional.review.open") }).click();
    for (const group of GROUPS) {
      await reviewSidebar
        .getByRole("list", { name: t("review.deliverable.functional") })
        .getByRole("button", { name: startingWith(group) })
        .click();
      await expect(review.getByRole("heading", { level: 1, name: group })).toBeVisible();
      const accept = review.getByRole("button", { name: ACCEPT_GROUP });
      await accept.click();
      await expect(accept).toHaveCount(0);
    }
    await openFraming();
    await awa
      .getByRole("button", { name: startingWith(t("framing.deliverable.functional")) })
      .click();
    await awa
      .getByRole("button", { name: t("functional.freeze.button", { version: "0.1.0" }) })
      .click();
    await expect(awa.getByText(t("functional.freeze.title", { version: "0.1.0" }))).toBeVisible();
  });

  const design = awa.getByRole("region", { name: t("design.app.title"), exact: true });
  const designSidebar = () =>
    design.getByRole("navigation", {
      name: t("shell.sidebar.label", { app: t("design.app.title") }),
    });
  const openDesign = async () => {
    // From a fresh page: the Design's window opens again where it was left.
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

  await test.step("the fourteen screens are drawn, sent and validated by Marie over /rpc", async () => {
    const listed = await rpc<{ journeys: { screens: { id: string }[] }[] }>(
      awa,
      "mockups.screens",
      { projectId },
    );
    const screens = listed.journeys.flatMap((journey) => journey.screens);
    expect(screens.length).toBe(14);
    for (const { id } of screens) {
      const pushed = await rpc<{ revision: number }>(awa, "mockups.push", {
        projectId,
        screenId: id,
        documents: { phone: documentOf(390), desktop: documentOf(1440) },
      });
      await rpc(awa, "mockups.sendToClient", { projectId, screenId: id });
      await rpc(marie, "mockups.validate", { projectId, screenId: id, revision: pushed.revision });
    }
  });

  await test.step("Awa freezes the Design and submits v0.1.0 to Marie", async () => {
    await openDesign();
    await design
      .getByRole("button", { name: t("design.freeze.button", { version: "0.1.0" }) })
      .click();
    await expect(design.getByText(t("design.frozen.title", { version: "0.1.0" }))).toBeVisible();
    await backToDesktop();
    await dock()
      .getByRole("button", { name: t("versions.app.title") })
      .click();
    const versions = awa.getByRole("region", { name: t("versions.app.title"), exact: true });
    await versions
      .getByRole("button", { name: t("versions.ready.submit", { client: "Marie" }) })
      .click();
    const dialog = awa.getByRole("dialog", {
      name: t("versions.submit.title", { version: "0.1.0", client: "Marie" }),
    });
    await dialog
      .getByRole("button", { name: t("versions.submit.send", { client: "Marie" }) })
      .click();
    await expect(dialog).toHaveCount(0);
  });

  const openHerProject = async () => {
    await openHerWindow();
    await expect(
      marie.getByRole("heading", { level: 1, name: t("functional.client.group") }),
    ).toBeVisible();
  };

  await test.step("Marie validates every group of the Functional spec and signs v0.1.0", async () => {
    await openHerProject();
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
    await openHerProject();
    await herWindow.getByRole("button", { name: t("functional.client.sign") }).click();
    const dialog = marie.getByRole("dialog", {
      name: t("functional.client.signTitle", { version: "0.1.0" }),
    });
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: t("functional.client.sign") }).click();
    await expect(dialog).toHaveCount(0);
  });

  // ---- v0.1.0 built: its tickets created and done ----------------------------------------------------------------------
  const tickets = awa.getByRole("region", { name: t("tickets.app.title"), exact: true });
  /** The tickets Koklo proposed, read before they are created. */
  let proposedTickets: string[] = [];

  await test.step("Awa generates the tickets from the signed card and creates them", async () => {
    await backToDesktop();
    await dock()
      .getByRole("button", { name: t("versions.app.title") })
      .click();
    const versions = awa.getByRole("region", { name: t("versions.app.title"), exact: true });
    await versions.getByRole("button", { name: t("versions.signed.generateTickets") }).click();
    await expect(tickets.getByText(PROPOSED)).toBeVisible({ timeout: 60_000 });
    const read = await rpc<{ proposal: { tickets: { key: string }[] } }>(awa, "tickets.breakdown", {
      projectId,
    });
    proposedTickets = read.proposal.tickets.map((one) => one.key);
    await tickets.getByRole("button", { name: CREATE }).click();
    await expect(
      tickets.getByRole("table", { name: t("tickets.sprintsTable.label", { version: "0.1.0" }) }),
    ).toBeVisible();
  });

  await test.step("the tickets of v0.1.0 are done, as the tickets journey leaves them", async () => {
    // The journey drove the framing, the validation and the breakdown in a minute or so, where a team takes weeks: a
    // minute's pause, so that the acceptance starts on a fresh minute of the rate limit as it does for a person.
    await awa.waitForTimeout(60_000);
    acceptanceFrom = Date.now();
    // The tickets journey builds one of them through an agent and its pull request; here they are moved by hand.
    for (const key of proposedTickets) {
      await rpc(awa, "tickets.move", { projectId, ticket: key, state: "done" });
    }
    // Moved by someone else, the tickets' event reads Tickets' reads again, not the Acceptance's "not built yet" (KO-1061):
    // Awa opens Koklo again, as the next morning.
    await awa.goto(projectUrl);
  });

  // ---- Campaign R-1 (KO-1001, KO-1002) ---------------------------------------------------------------------------------
  const repository = await rpc<{ repo: { owner: string; name: string } }>(awa, "sync.status", {
    projectId,
  });
  const fullName = `${repository.repo.owner}/${repository.repo.name}`;
  const recette = awa.getByRole("region", { name: t("acceptance.app.title"), exact: true });
  const recetteSidebar = () =>
    recette.getByRole("navigation", {
      name: t("shell.sidebar.label", { app: t("acceptance.app.title") }),
    });
  const openRecette = async () => {
    await backToDesktop();
    await dock()
      .getByRole("button", { name: t("acceptance.app.title"), exact: true })
      .click();
  };
  /** The signed version's groups and their features, and Marie's trials, as Koklo proposed them. */
  let groups: { id: string; title: string; features: { id: string; title: string }[] }[] = [];
  let trials: Trial[] = [];

  await test.step("Awa opens Recette: Koklo proposes R-1 with Marie's trials, she opens it on the staging commit", async () => {
    await openRecette();
    await expect(recette.getByText(t("acceptance.proposal.cardTitle", { key: "R-1" }))).toBeVisible(
      {
        timeout: 60_000,
      },
    );
    await shot(awa, "campaign-proposed");
    const read = await rpc<{
      groups: typeof groups;
      proposal: { trials: Trial[] } | null;
    }>(awa, "acceptance.proposal", { projectId });
    groups = read.groups;
    trials = read.proposal?.trials ?? [];
    // Two trials a group at most (the "cadrage libre" principle).
    expect(trials.length).toBeGreaterThanOrEqual(3);
    for (const group of groups) {
      expect(trials.filter((trial) => trial.group.id === group.id).length).toBeLessThanOrEqual(2);
    }
    // No Technical deliverable in this journey: the test environment is typed.
    await recette.getByLabel(t("acceptance.open.environment")).fill("l’environnement de recette");
    await recette
      .getByLabel(t("acceptance.open.url"))
      .fill("https://recette.portail-reservation.test");
    await recette.getByLabel(t("acceptance.open.repository")).fill(fullName);
    await recette.getByLabel(t("acceptance.open.commit")).fill(COMMITS.opened);
    await recette
      .getByRole("button", { name: t("acceptance.open.submit", { key: "R-1" }) })
      .click();
    const dialog = awa.getByRole("alertdialog", {
      name: t("acceptance.open.confirmTitle", { key: "R-1" }),
    });
    await dialog
      .getByRole("button", { name: t("acceptance.open.confirm", { client: "Marie" }) })
      .click();
    await expect(
      recette.getByRole("heading", {
        level: 1,
        name: t("acceptance.overview.title", { version: "0.1.0" }),
      }),
    ).toBeVisible();
    await expect(recette.getByText(t("acceptance.overview.noRun"))).toBeVisible();
    await shot(awa, "campaign-opened");
  });

  // ---- The CI's runs (KO-1003) -----------------------------------------------------------------------------------------
  /** The one scenario no test carries: the first criterion of the last group's first feature, which Karim plays. */
  const byHand = { group: "", feature: "", title: "", scenario: "" };
  /** The tests the CI runs on the staging environment: one a feature, tagged with its scenarios. */
  let junit = "";
  let ciToken = "";
  const home = mkdtempSync(join(tmpdir(), "koklo-journey-ci-"));
  const report = (commit: string) =>
    new Promise<{ status: number | null; stderr: string }>((done) => {
      const file = join(home, "junit.xml");
      writeFileSync(file, junit);
      const run = spawn(
        "node",
        [CLI, "acceptance", "report", "--junit", file, "--sha", commit, "--repository", fullName],
        {
          env: {
            ...process.env,
            HOME: home,
            KOKLO_URL: API,
            KOKLO_TOKEN: ciToken,
            KOKLO_PROJECT: projectId,
          },
          timeout: 120_000,
        },
      );
      let stderr = "";
      run.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      run.on("close", (status) => done({ status, stderr }));
    });

  await test.step("the CI reports its run on the staging commit with koklo acceptance report --junit", async () => {
    // The CI reports with a person's agent token holding acceptance.manage (no project token yet, KO-1053).
    const created = await rpc<{ token: string }>(awa, "agents.createToken", {
      name: "CI du portail",
    });
    ciToken = created.token;
    const last = groups.at(-1) as (typeof groups)[number];
    const feature = last.features[0] as { id: string; title: string };
    const read = await rpc<{ scenarios: { id: string }[] }>(awa, "acceptance.feature", {
      projectId,
      feature: feature.id,
    });
    const ids = read.scenarios.map((scenario) => scenario.id);
    Object.assign(byHand, {
      group: last.title,
      feature: feature.id,
      title: feature.title,
      scenario: ids[0] as string,
    });
    const cases = groups.flatMap((group) =>
      group.features.flatMap((one) =>
        one.id === feature.id
          ? ids.slice(1).map((id) => `@${id} ${one.title}`)
          : [`@TS-${one.id.replace(/^F-/, "")} ${one.title}`],
      ),
    );
    junit = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites><testsuite name="recette" tests="${cases.length}">
${cases.map((name) => `<testcase classname="recette" name="${name.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"/>`).join("\n")}
</testsuite></testsuites>
`;
    const reported = await report(COMMITS.opened);
    expect(reported.status, reported.stderr).toBe(0);
    const overview = await rpc<{ campaign: { commit: string } }>(awa, "acceptance.overview", {
      projectId,
    });
    expect(overview.campaign.commit).toBe(COMMITS.opened);
  });

  // ---- Karim plays the scenario no test carries (KO-1003, KO-1004) -----------------------------------------------------
  await test.step("Awa invites Karim as a developer", async () => {
    await backToDesktop();
    await awa
      .getByRole("button", { name: new RegExp(`^${escapeRe(cast.organization)}`) })
      .first()
      .click();
    await awa.getByRole("button", { name: t("web.apps.team.title"), exact: true }).click();
    await awa.getByRole("button", { name: t("team.members.invite"), exact: true }).click();
    const dialog = awa.getByRole("dialog");
    const box = dialog.getByRole("textbox", { name: t("team.invite.addresses") });
    await box.fill(KARIM.email);
    await box.press("Enter");
    const roleName = t("team.invite.roleOf", { email: KARIM.email, role: "@@" }).split("@@")[0];
    await dialog
      .getByRole("combobox", { name: new RegExp(`^${escapeRe(roleName as string)}`) })
      .selectOption({ label: t("team.role.dev") });
    await dialog.getByRole("button", { name: "Envoyer 1 invitation" }).click();
    await expect(dialog).toHaveCount(0);
    // Back to the project's desktop.
    await awa.goto(projectUrl);
  });

  const karim = await person(browser, "karim");
  await test.step(`Karim joins and plays ${byHand.scenario || "the scenario no test carries"}: passed`, async () => {
    const mail = await latestMail(KARIM.email, /\/invitation\//);
    await karim.goto(mail.match(/https?:\/\/\S+\/invitation\/\S+/)?.[0] as string);
    await karim
      .getByRole("button", {
        name: patternOf("fr", "web.invitation.join", { organization: cast.organization }),
      })
      .click();
    await expect(karim.getByRole("heading", { name: t("web.signIn.sentTitle") })).toBeVisible();
    await karim.goto(await signInLinkFor(KARIM.email));
    const named = await karim.request.post("/api/auth/update-user", {
      data: { name: KARIM.name },
      headers: { origin: ORIGIN },
    });
    expect(named.ok()).toBe(true);
    await karim.getByRole("button", { name: t("web.langStep.continueMember") }).click();
    await karim.getByRole("button", { name: t("web.invitation.openDesktop") }).click();
    await karim.goto(projectUrl);
    await karim
      .getByRole("navigation", { name: t("shell.dock.label") })
      .getByRole("button", { name: t("acceptance.app.title"), exact: true })
      .click();
    const his = karim.getByRole("region", { name: t("acceptance.app.title"), exact: true });
    await his
      .getByRole("navigation", {
        name: t("shell.sidebar.label", { app: t("acceptance.app.title") }),
      })
      .getByRole("button", { name: startingWith(byHand.group) })
      .click();
    await his
      .getByRole("table", { name: t("acceptance.group.label", { group: byHand.group }) })
      .getByRole("row", { name: new RegExp(escapeRe(byHand.title)) })
      .first()
      .click();
    await his
      .getByRole("button", {
        name: t("acceptance.feature.passLabel", { scenario: byHand.scenario }),
      })
      .click();
    await expect(his.getByText(t("acceptance.feature.byTeam")).first()).toBeVisible();
    await shot(karim, "scenario-by-hand");
    const overview = await rpc<{ totals: Record<string, number> }>(awa, "acceptance.overview", {
      projectId,
    });
    info.annotations.push({
      type: "totals after the CI and Karim",
      description: JSON.stringify(overview.totals),
    });
  });

  // ---- Marie plays her trials (KO-1005, KO-1006) -----------------------------------------------------------------------
  const herTrials = marie.getByRole("region", { name: t("acceptance.client.title"), exact: true });
  const openHerTrials = async () => {
    await marie.goto("/");
    await marie
      .getByRole("button", { name: startingWith(t("acceptance.client.title")) })
      .first()
      .click();
    await expect(
      herTrials.getByRole("heading", { level: 1, name: t("acceptance.client.title"), exact: true }),
    ).toBeVisible();
  };
  /** Opens a trial from her overview, answers it, and goes back to the overview. */
  const play = async (trial: Trial, answer: { works: true } | { words: string }) => {
    await herTrials
      .getByRole("table")
      .getByRole("button", { name: startingWith(trial.group.title as string) })
      .click();
    await expect(
      herTrials.getByRole("heading", { level: 1, name: trial.group.title as string }),
    ).toBeVisible();
    await herTrials.getByRole("button", { name: startingWith(trial.title) }).click();
    await expect(herTrials.getByRole("heading", { level: 1, name: trial.title })).toBeVisible();
    if ("works" in answer) {
      await herTrials.getByRole("button", { name: t("acceptance.client.works") }).click();
      await expect(herTrials.getByText(t("acceptance.client.worksSaved"))).toBeVisible();
    } else {
      await herTrials.getByRole("button", { name: t("acceptance.client.notWorks") }).click();
      const dialog = marie.getByRole("dialog", { name: t("acceptance.client.notWorks") });
      await dialog.getByRole("textbox").fill(answer.words);
      await dialog.getByRole("button", { name: t("acceptance.client.returnSend") }).click();
      await expect(herTrials.getByText(t("acceptance.client.returnSaved"))).toBeVisible();
    }
    await herTrials
      .getByRole("button", {
        name: t("acceptance.client.backTo", { group: trial.group.title as string }),
      })
      .click();
    await herTrials.getByRole("button", { name: t("acceptance.client.back") }).click();
    await expect(
      herTrials.getByRole("heading", { level: 1, name: t("acceptance.client.title"), exact: true }),
    ).toBeVisible();
  };
  const DEFECT = "La liste reste vide sur mon téléphone.";
  const CHANGE = "J’aimerais pouvoir choisir le montant de l’acompte.";
  let defectTrial = {} as Trial;
  let changeTrial = {} as Trial;

  await test.step("Marie plays her trials: two do not work", async () => {
    defectTrial = trials[0] as Trial;
    changeTrial = trials.find((trial) => trial.group.id !== defectTrial.group.id) as Trial;
    await openHerTrials();
    await shot(marie, "her-trials");
    for (const trial of trials) {
      if (trial.key === defectTrial.key) await play(trial, { words: DEFECT });
      else if (trial.key === changeTrial.key) await play(trial, { words: CHANGE });
      else await play(trial, { works: true });
    }
    await shot(marie, "her-trials-played");
  });

  // ---- Awa classifies the returns (KO-1007) ----------------------------------------------------------------------------
  /** Opens a return's trial from Retours, classifies it, and gives what its row says next. */
  const classify = async (trial: Trial, option: string, action: string) => {
    await openRecette();
    await recetteSidebar()
      .getByRole("button", { name: startingWith(t("acceptance.sidebar.returns")) })
      .click();
    await recette
      .getByRole("table", { name: t("acceptance.returns.label", { key: "R-1" }) })
      .getByRole("row", { name: new RegExp(escapeRe(trial.title)) })
      .first()
      .click();
    await expect(
      recette.getByRole("heading", { level: 1, name: new RegExp(escapeRe(trial.title)) }),
    ).toBeVisible({ timeout: 30_000 });
    await recette.getByRole("radio", { name: option, exact: true }).click();
    await recette.getByRole("button", { name: action }).click();
    // Classified, the card gives way to the class's banner.
    await expect(recette.getByRole("button", { name: action })).toHaveCount(0, { timeout: 30_000 });
  };
  let defectTicket = "";

  await test.step("Awa classifies Marie's first return a blocking defect: its ticket is made", async () => {
    await classify(defectTrial, BLOCKING, t("acceptance.classify.createTicket"));
    const returns = await rpc<{
      returns: { trial: string | null; followUp: { kind: string; key?: string } }[];
    }>(awa, "acceptance.returns", { projectId });
    defectTicket = returns.returns.find((one) => one.trial === defectTrial.key)?.followUp.key ?? "";
    expect(defectTicket).toMatch(/^TK-\d+$/);
    await expect(recette.getByText(new RegExp(`${defectTicket}\\b`)).first()).toBeVisible();
    await shot(awa, "blocking-defect");
  });

  await test.step(`${defectTicket || "the defect's ticket"} is fixed and the CI reports the fix on a new commit`, async () => {
    await rpc(awa, "tickets.move", { projectId, ticket: defectTicket, state: "done" });
    const reported = await report(COMMITS.fixed);
    expect(reported.status, reported.stderr).toBe(0);
    const overview = await rpc<{ campaign: { commit: string } }>(awa, "acceptance.overview", {
      projectId,
    });
    expect(overview.campaign.commit).toBe(COMMITS.fixed);
  });

  await test.step("Marie plays the fixed trial again: it works", async () => {
    await openHerTrials();
    await play(defectTrial, { works: true });
  });

  await test.step("Awa classifies Marie's second return a change request: it goes into v0.2.0", async () => {
    await rpc(awa, "versions.create", {
      projectId,
      number: "0.2.0",
      goal: "Ce que Marie a demandé pendant la recette.",
    });
    await classify(
      changeTrial,
      CHANGE_REQUEST,
      t("acceptance.classify.planIn", { version: "0.2.0" }),
    );
    await expect(
      recette
        .getByText(new RegExp(escapeRe(t("acceptance.banner.planned", { version: "0.2.0" }))))
        .first(),
    ).toBeVisible();
    await shot(awa, "change-request");
  });

  // ---- The release notes and the report (KO-1008, KO-1009) -------------------------------------------------------------
  await test.step("Koklo writes the release notes when Awa opens them", async () => {
    await recetteSidebar()
      .getByRole("button", { name: startingWith(t("acceptance.sidebar.notes")) })
      .click();
    await expect(
      recette.getByRole("heading", {
        level: 1,
        name: t("acceptance.notes.title", { version: "0.1.0" }),
      }),
    ).toBeVisible();
    await expect(recette.getByText(t("acceptance.notes.later"))).toBeVisible({ timeout: 60_000 });
    await shot(awa, "release-notes");
  });

  await test.step("Awa sends the report to Marie", async () => {
    await recetteSidebar()
      .getByRole("button", { name: startingWith(t("acceptance.sidebar.report")) })
      .click();
    await expect(
      recette.getByRole("heading", { level: 1, name: t("acceptance.report.title") }),
    ).toBeVisible();
    await recette
      .getByRole("button", { name: t("acceptance.overview.send", { client: "Marie" }) })
      .click();
    await expect(
      recette.getByText(patternOf("fr", "acceptance.report.sent", { client: "Marie" })),
    ).toBeVisible();
    await shot(awa, "report-sent");
  });

  // ---- Only Marie signs (KO-1010) --------------------------------------------------------------------------------------
  await test.step("no agent signs: the team's agent and Marie's own are refused acceptance_sign", async () => {
    // The CI's token, an Owner's: every other acceptance tool, not the signature.
    const listed = await mcp(ciToken, "tools/list");
    const names = (listed.tools ?? []).map((one) => one.name);
    expect(names).toContain("acceptance_sendReport");
    expect(names).not.toContain("acceptance_sign");
    const refused = await mcp(ciToken, "tools/call", {
      name: "acceptance_sign",
      arguments: { projectId, fingerprint: "0".repeat(64), decision: "accepted" },
    });
    expect(refused.isError).toBe(true);
    // Her own agent, with a token she made herself (the device grant never gives the client side one, KO-1062): it holds
    // her rights, not her signature.
    const { token } = await rpc<{ token: string }>(marie, "agents.createToken", {
      name: "Agent de Marie",
    });
    const hers = await mcp(token, "tools/list");
    expect((hers.tools ?? []).map((one) => one.name)).not.toContain("acceptance_sign");
    const hersRefused = await mcp(token, "tools/call", {
      name: "acceptance_sign",
      arguments: { projectId, fingerprint: "0".repeat(64), decision: "accepted" },
    });
    expect(hersRefused.isError, JSON.stringify(hersRefused)).toBe(true);
  });

  await test.step("Marie signs the report: the version may go live", async () => {
    await openHerTrials();
    await expect(herTrials.getByText(t("acceptance.client.doneTitle"))).toBeVisible();
    await herTrials.getByRole("button", { name: t("acceptance.client.signAction") }).click();
    const dialog = marie.getByRole("dialog", { name: t("acceptance.sign.title") });
    await dialog.getByRole("radio", { name: t("acceptance.sign.accepted") }).check();
    await shot(marie, "signing");
    await dialog.getByRole("button", { name: t("acceptance.sign.submit"), exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(
      herTrials.getByRole("heading", { level: 1, name: startingWith("Merci Marie") }),
    ).toBeVisible();
    await shot(marie, "signed");
    const read = await rpc<{ campaign: { state: string; commit: string } }>(
      awa,
      "acceptance.overview",
      {
        projectId,
      },
    );
    expect(read.campaign).toMatchObject({ state: "signed", commit: COMMITS.fixed });
  });

  // ---- koklo/version on the release pull request (KO-1011) -------------------------------------------------------------
  /** GitHub calling Koklo's webhook about the release pull request, signed with the App's secret. */
  const releasePullRequest = async (action: string, head: string) => {
    const body = JSON.stringify({
      action,
      number: 7,
      pull_request: {
        number: 7,
        state: "open",
        merged: false,
        title: "chore(main): release 0.1.0",
        user: { login: "release-please[bot]", type: "Bot" },
        head: { ref: "release-please--branches--main", sha: head },
        base: { ref: "main" },
      },
      repository: {
        id: 9001,
        full_name: fullName,
        name: repository.repo.name,
        owner: { login: repository.repo.owner },
        default_branch: "main",
      },
    });
    const response = await fetch(`${API}/webhooks/github`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-github-event": "pull_request",
        "x-github-delivery": crypto.randomUUID(),
        "x-hub-signature-256": `sha256=${createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex")}`,
      },
      body,
    });
    expect(response.status).toBe(204);
  };

  try {
    await test.step("the release pull request's webhook: koklo/version green on the accepted commit", async () => {
      await releasePullRequest("opened", COMMITS.fixed);
      await expect.poll(() => checkStates(COMMITS.fixed), { timeout: 30_000 }).toContain("success");
    });

    await test.step("a later commit on it: koklo/version red, no signed report on that commit", async () => {
      await releasePullRequest("synchronize", COMMITS.later);
      await expect.poll(() => checkStates(COMMITS.later), { timeout: 30_000 }).toContain("failure");
      expect(checkStates(COMMITS.later)).not.toContain("success");
    });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }

  // ---- The reading budget (KO-1280, KO-1282) ---------------------------------------------------------------------------
  await test.step(`no person's busiest minute of the acceptance goes above ${BUSIEST_MINUTE_MAX} calls`, async () => {
    for (const [name, calls] of reads) {
      const during = calls.filter((call) => call.at >= acceptanceFrom);
      expect(
        busiest(during).peak,
        `${name}'s busiest minute of the acceptance: ${readsReport(during)}`,
      ).toBeLessThanOrEqual(BUSIEST_MINUTE_MAX);
    }
  });
});

/** A trial of Marie as `acceptance.proposal` gives it. */
interface Trial {
  readonly key: string;
  readonly title: string;
  readonly group: { readonly id: string; readonly title: string | null };
}

/**
 * The states the worker published `koklo/version` with on `sha`, oldest first: the worker logs each check run it
 * publishes (the local Git of the journey's stack keeps none), in the terminal the stub mailbox reads too.
 */
function checkStates(sha: string): string[] {
  const states: string[] = [];
  for (const line of readFileSync(MAIL_LOG, "utf8").split("\n")) {
    if (!line.startsWith("{") || !line.includes('"check run"')) continue;
    try {
      const entry = JSON.parse(line) as {
        msg?: string;
        name?: string;
        sha?: string;
        state?: string;
      };
      if (
        entry.msg === "check run" &&
        entry.name === "koklo/version" &&
        entry.sha === sha &&
        entry.state
      ) {
        states.push(entry.state);
      }
    } catch {
      // A line of another kind.
    }
  }
  return states;
}

/** The reads each person's screen makes (KO-1280): the operations' calls, counted per person and per minute. */
const reads = new Map<string, { at: number; operation: string }[]>();
/**
 * When the acceptance starts (v0.1.0 built): the reading budget is checked from there. Before it, the journey drives the
 * framing, the validation and the breakdown in a minute or two, which the earlier journeys already count and a person
 * spreads over days.
 */
let acceptanceFrom = 0;

// What each person's screen read (KO-1280), printed whether the journey passed or not.
test.afterAll(() => {
  for (const [name, calls] of reads) {
    const during = calls.filter((call) => call.at >= acceptanceFrom);
    console.log(
      `reads of ${name}: ${readsReport(calls)}; during the acceptance: ${readsReport(during)}`,
    );
  }
});

/** The most calls in any sliding minute. */
function busiest(calls: readonly { at: number }[]): { peak: number } {
  let peak = 0;
  let start = 0;
  for (let end = 0; end < calls.length; end += 1) {
    while ((calls[end]?.at ?? 0) - (calls[start]?.at ?? 0) >= 60_000) start += 1;
    peak = Math.max(peak, end - start + 1);
  }
  return { peak };
}

/** The calls' total, the most in any minute, and the operations read most. */
function readsReport(calls: readonly { at: number; operation: string }[]): string {
  const counts = new Map<string, number>();
  for (const { operation } of calls) counts.set(operation, (counts.get(operation) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8);
  return `${calls.length} in all, at most ${busiest(calls).peak} in a minute; ${top.map(([op, n]) => `${op} ${n}`).join(", ")}`;
}
