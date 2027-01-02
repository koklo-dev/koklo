import { type ChildProcess, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { TICKETS_CAST as cast, MOUSSA } from "./cast.ts";
import { API_PORT, SHOTS_DIR, WEB_PORT, WEBHOOK_SECRET } from "./constants.ts";
import { codeFor, latestMail, signInLinkFor } from "./mailbox.ts";
import { patternOf, textOf } from "./texts.ts";

/**
 * The tickets-and-agents journey of sprint 9 against the real stack (KO-913), with the preview modules `framing`,
 * `functional`, `review`, `versions`, `design`, `mockups`, `tickets` and `agents` turned on
 * (`playwright.tickets.config.ts`), in French. As the mockups journey does, in short and mostly over `/rpc`: Koklo (the
 * simulated AI) proposes the Functional spec, the charte and the screens, the fourteen screens of v0.1.0 are drawn and
 * Marie validates them, the Functional spec and the Design are frozen and Marie signs v0.1.0. Then, on screen: Awa
 * generates the tickets from the signed card and creates them; Moussa, a developer, connects his agent with
 * `koklo mcp` (the device grant, his consent in the Agents window); the agent takes a ticket of sprint 2 with a screen
 * and features (TK-110 on the boards), reads its brief and reports; GitHub's webhook of its pull request puts it in
 * `À relire`; `koklo tickets screen push` sends a built screen 6 px
 * off, the check fails and Awa asks the fix from the comparison; pushed again 1 px off, it passes; a person merges on
 * GitHub and the ticket is `Terminé`. The agent is refused `framing_freeze`; Awa pauses it and its next call is refused.
 * Marie reads `Avancement` and sees its feature ready. Everything within the default rate limits (KO-1280).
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
/** The pull request's head commit. */
const HEAD = { first: "a".repeat(40) };

// Plural messages, which `textOf` does not fill, written out.
/** `review.group.accept`: `Accepter les N`, or `Accepter la proposition` when one is left. */
const ACCEPT_GROUP = /^Accepter (les \d+|la proposition)$/;
/** `tickets.breakdown.cardTitle`: `Koklo propose 14 tickets en 2 sprints d’une semaine`. */
const PROPOSED = /^Koklo propose \d+ tickets en \d+ sprints? d’une semaine$/;
/** `tickets.breakdown.create`: `Créer les 14 tickets`. */
const CREATE = /^Créer les \d+ tickets$/;
/** `tickets.progress.ready`: `1 fonctionnalité prête sur 16`, after the version and a middle dot. */
const READY = /(?:^|· )[1-9]\d* fonctionnalités? prêtes? sur \d+$/;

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

test("Moussa's agent builds a ticket of the signed version, its screen drifts then passes, Marie sees it ready", async ({
  browser,
}, info) => {
  test.setTimeout(600_000);
  const folder = join(SHOTS_DIR, "tickets");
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
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/rpc/")) calls.push({ at: Date.now(), operation: path.slice(5) });
    });
    return page;
  };
  /** An operation over `/rpc`, as `page`'s person; fails the journey on a refusal. */
  const rpc = async <T>(page: Page, operation: string, input: Record<string, unknown>) => {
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

  // ---- The tickets (KO-901 to KO-904) ------------------------------------------------------------------------------------
  const tickets = awa.getByRole("region", { name: t("tickets.app.title"), exact: true });
  const ticketsSidebar = () =>
    tickets.getByRole("navigation", {
      name: t("shell.sidebar.label", { app: t("tickets.app.title") }),
    });
  /** The proposed tickets with their screen, features and sprint, read before they are created. */
  let proposal: Proposed[] = [];
  /**
   * The ticket the agent builds: the first of sprint 2 with a screen and features, as TK-110 is on the boards (the
   * simulated spec gives its own screens, so its number is read from the proposal).
   */
  let ticket = "";
  let sprint = 2;

  await test.step("Awa generates the tickets from the signed card: Koklo proposes them, she creates them", async () => {
    await backToDesktop();
    await dock()
      .getByRole("button", { name: t("versions.app.title") })
      .click();
    const versions = awa.getByRole("region", { name: t("versions.app.title"), exact: true });
    await versions.getByRole("button", { name: t("versions.signed.generateTickets") }).click();
    await expect(tickets.getByRole("heading", { level: 1 })).toHaveText(
      t("tickets.breakdown.title", { version: "0.1.0" }),
    );
    await expect(tickets.getByText(PROPOSED)).toBeVisible({ timeout: 60_000 });
    await expect(
      tickets.getByRole("table", { name: t("tickets.table.label", { version: "0.1.0" }) }),
    ).toBeVisible();
    await shot(awa, "breakdown-proposed");
    const read = await rpc<{ proposal: { tickets: Proposed[] } }>(awa, "tickets.breakdown", {
      projectId,
    });
    proposal = read.proposal.tickets;
    const withWork = proposal.filter((one) => one.screen !== null && one.features.length > 0);
    const chosen = withWork.find((one) => one.sprint === 2) ?? withWork[0];
    expect(chosen, JSON.stringify(proposal)).toBeDefined();
    ticket = (chosen as Proposed).key;
    sprint = (chosen as Proposed).sprint;
    // Created, the window shows the version's sprints.
    await tickets.getByRole("button", { name: CREATE }).click();
    await expect(
      tickets.getByRole("table", { name: t("tickets.sprintsTable.label", { version: "0.1.0" }) }),
    ).toBeVisible();
    await shot(awa, "sprints");
  });

  // ---- Moussa and his agent (KO-909, KO-910) -----------------------------------------------------------------------
  await test.step("Awa invites Moussa as a developer", async () => {
    await backToDesktop();
    await awa
      .getByRole("button", { name: new RegExp(`^${escapeRe(cast.organization)}`) })
      .first()
      .click();
    await awa.getByRole("button", { name: t("web.apps.team.title"), exact: true }).click();
    await awa.getByRole("button", { name: t("team.members.invite"), exact: true }).click();
    const dialog = awa.getByRole("dialog");
    const box = dialog.getByRole("textbox", { name: t("team.invite.addresses") });
    await box.fill(MOUSSA.email);
    await box.press("Enter");
    const roleName = t("team.invite.roleOf", { email: MOUSSA.email, role: "@@" }).split("@@")[0];
    await dialog
      .getByRole("combobox", { name: new RegExp(`^${escapeRe(roleName as string)}`) })
      .selectOption({ label: t("team.role.dev") });
    await dialog.getByRole("button", { name: "Envoyer 1 invitation" }).click();
    await expect(dialog).toHaveCount(0);
    // Back to the project's desktop.
    await awa.goto(projectUrl);
  });

  const moussa = await person(browser, "moussa");
  await test.step("Moussa opens the invitation and lands on his desktop", async () => {
    const mail = await latestMail(MOUSSA.email, /\/invitation\//);
    await moussa.goto(mail.match(/https?:\/\/\S+\/invitation\/\S+/)?.[0] as string);
    await moussa
      .getByRole("button", {
        name: patternOf("fr", "web.invitation.join", { organization: cast.organization }),
      })
      .click();
    await expect(moussa.getByRole("heading", { name: t("web.signIn.sentTitle") })).toBeVisible();
    await moussa.goto(await signInLinkFor(MOUSSA.email));
    const named = await moussa.request.post("/api/auth/update-user", {
      data: { name: MOUSSA.name },
      headers: { origin: ORIGIN },
    });
    expect(named.ok()).toBe(true);
    await moussa.getByRole("button", { name: t("web.langStep.continueMember") }).click();
    await moussa.getByRole("button", { name: t("web.invitation.openDesktop") }).click();
    await expect(moussa.getByRole("navigation", { name: t("shell.dock.label") })).toBeVisible();
  });

  let token = "";
  const home = mkdtempSync(join(tmpdir(), "koklo-journey-agent-"));
  const agentEnv = { ...process.env, HOME: home, KOKLO_URL: API };
  let relay: ChildProcess | undefined;
  await test.step("his agent runs koklo mcp, and Moussa authorizes it in the Agents window", async () => {
    relay = spawn("node", [CLI, "mcp"], { env: agentEnv, stdio: ["pipe", "pipe", "pipe"] });
    let said = "";
    relay.stderr?.on("data", (chunk: Buffer) => {
      said += chunk.toString();
    });
    await expect.poll(() => said, { timeout: 30_000 }).toMatch(/open (\S+) and answer/);
    const address = (said.match(/open (\S+) and answer/) as RegExpMatchArray)[1] as string;
    await moussa.goto(address);
    const consent = moussa.getByRole("dialog", {
      name: patternOf("fr", "agents.consent.title", {}),
    });
    await expect(consent).toBeVisible({ timeout: 20_000 });
    await expect(consent.getByText(t("agents.consent.never"))).toBeVisible();
    await shot(moussa, "agent-consent");
    await consent.getByRole("button", { name: t("agents.consent.authorize") }).click();
    await expect(consent).toHaveCount(0);
    // The relay keeps its token for the next start; it is never shown.
    const file = join(home, ".config", "koklo", "tokens", `localhost_${API_PORT}`);
    await expect.poll(() => existsSync(file), { timeout: 30_000 }).toBe(true);
    token = readFileSync(file, "utf8").trim();
    expect(token).not.toBe("");
    // Once the agent has its token, the page says it is connected (it asks every 2 seconds).
    await expect(
      moussa.getByText(patternOf("fr", "agents.connect.connected", {})).first(),
    ).toBeVisible({ timeout: 15_000 });
    await shot(moussa, "agent-connected");
    relay.kill("SIGTERM");
    // The connect page asks every 2 seconds while it is open (KO-1293): Moussa closes it.
    await moussa.close();
  });
  const tool = async (name: string, args: Record<string, unknown>) =>
    mcp(token, "tools/call", { name, arguments: { projectId, ...args } });

  let branch = "";
  await test.step(`the agent takes ${ticket}, reads its brief and reports its steps`, async () => {
    const listed = await mcp(token, "tools/list");
    const names = (listed.tools ?? []).map((one) => one.name);
    expect(names).toContain("tickets_take");
    // Human-only operations are not offered to an agent (KO-911).
    expect(names).not.toContain("framing_freeze");
    expect(names).not.toContain("versions_approve");
    const taken = await tool("tickets_take", { ticket });
    expect(taken.isError ?? false).toBe(false);
    expect(taken.structuredContent).toMatchObject({ key: ticket, state: "in_progress" });
    const brief = await tool("tickets_brief", { ticket });
    expect(brief.isError ?? false).toBe(false);
    branch = (brief.structuredContent as { branch: string }).branch;
    expect(branch.startsWith(`${ticket.toLowerCase()}-`)).toBe(true);
    await tool("tickets_report", { ticket, step: "branch" });
    await tool("tickets_report", { ticket, step: "tests_written", count: 4 });
  });

  // ---- Its pull request and its checks (KO-907, KO-908) ----------------------------------------------------------------
  const repository = await rpc<{ repo: { owner: string; name: string } }>(awa, "sync.status", {
    projectId,
  });
  const fullName = `${repository.repo.owner}/${repository.repo.name}`;
  /** GitHub calling Koklo's webhook, signed with the App's secret. */
  const github = async (event: string, payload: Record<string, unknown>) => {
    const body = JSON.stringify({
      ...payload,
      repository: {
        id: 9001,
        full_name: fullName,
        name: repository.repo.name,
        owner: { login: repository.repo.owner },
      },
    });
    const response = await fetch(`${API}/webhooks/github`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-github-event": event,
        "x-github-delivery": crypto.randomUUID(),
        "x-hub-signature-256": `sha256=${createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex")}`,
      },
      body,
    });
    expect(response.status).toBe(204);
  };
  const pullRequest = (action: string, head: string, more: Record<string, unknown> = {}) => ({
    action,
    number: 42,
    pull_request: {
      number: 42,
      state: "open",
      merged: false,
      title: `Vos coordonnées (${ticket})`,
      user: { login: "moussa-k", type: "User" },
      head: { ref: branch, sha: head },
      base: { ref: "main" },
      ...more,
    },
  });
  // `TK-110 · Sprint 2 · Moussa et son agent` under the ticket's title.
  const ticketPage = () => tickets.getByText(new RegExp(`^${ticket} · `)).first();
  const openTicket = async () => {
    await backToDesktop();
    await dock()
      .getByRole("button", { name: t("tickets.app.title") })
      .click();
    await ticketsSidebar()
      .getByRole("button", { name: startingWith(t("tickets.sidebar.sprint", { number: sprint })) })
      .click();
    await tickets.getByText(ticket, { exact: true }).first().click();
    await expect(ticketPage()).toBeVisible();
  };
  const tab = (key: string) =>
    tickets
      .getByRole("tablist", { name: t("tickets.ticket.tabs") })
      .getByRole("tab", { name: t(key) });

  await test.step(`GitHub opens the pull request: ${ticket} is to review, its session says so`, async () => {
    await github("pull_request", pullRequest("opened", HEAD.first));
    await openTicket();
    await expect(tickets.getByText(t("tickets.state.inReview")).first()).toBeVisible();
    await tab("tickets.ticket.tabSession").click();
    await expect(tickets.getByText(/A ouvert la pull request #42/)).toBeVisible();
    await shot(awa, "session");
  });

  // The built page the CI serves, and the screen push it runs.
  let built = documentOf(390, 6);
  const server: Server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(built);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const builtUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/coordonnees`;
  // Not `spawnSync`: the built page is served from this process, which must keep answering while the push runs.
  const screenPush = () =>
    new Promise<{ status: number | null; stdout: string; stderr: string }>((done) => {
      // The pull request's head, as the CI gives it (`GITHUB_SHA` would be the journey's own commit in CI).
      const args = ["tickets", "screen", "push", ticket, "--url", builtUrl, "--head", HEAD.first];
      const push = spawn("node", [CLI, ...args], {
        // Run in the repository that holds Playwright, as the CI runs it (KO-913), with no global module folder.
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        env: { ...agentEnv, NODE_PATH: "", KOKLO_TOKEN: token, KOKLO_PROJECT: projectId },
        timeout: 120_000,
      });
      let stdout = "";
      let stderr = "";
      push.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      push.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      push.on("close", (status) => done({ status, stdout, stderr }));
    });

  try {
    await test.step("the agent pushes a built screen 6 px off: the check fails, Awa asks the fix", async () => {
      const pushed = await screenPush();
      expect(pushed.status, `${pushed.stdout}${pushed.stderr}`).toBe(2);
      // The report is written on stderr.
      expect(pushed.stderr).toMatch(/cta \(Continuer\) 6 px/);
      await openTicket();
      await tab("tickets.ticket.tabPullRequest").click();
      await expect(tickets.getByText(t("tickets.pullRequest.blocking"))).toBeVisible();
      await shot(awa, "pull-request-blocked");
      await tickets.getByRole("button", { name: t("tickets.pullRequest.compare") }).click();
      await expect(
        tickets.getByRole("heading", { level: 1, name: t("tickets.compare.title") }),
      ).toBeVisible();
      await shot(awa, "compare");
      await tickets.getByRole("button", { name: t("tickets.compare.requestFix") }).click();
      await expect(tickets.getByText(t("tickets.compare.fixRequested"))).toBeVisible();
      // The agent reads what to fix in its brief (`tickets_mine` gives it too, for the sprint being built).
      const brief = await tool("tickets_brief", { ticket });
      expect(JSON.stringify(brief.structuredContent?.fix)).toContain("cta");
    });

    await test.step("fixed, pushed again 1 px off: the screen check passes", async () => {
      built = documentOf(390, 1);
      const pushed = await screenPush();
      expect(pushed.status, `${pushed.stdout}${pushed.stderr}`).toBe(0);
      expect(pushed.stderr).toContain("The built screen matches the validated one.");
      await openTicket();
      await tab("tickets.ticket.tabPullRequest").click();
      await expect(tickets.getByText(/écart maximal 1 px, seuil 4 px/).first()).toBeVisible();
      await shot(awa, "pull-request-screen-passed");
    });
  } finally {
    server.close();
    rmSync(home, { recursive: true, force: true });
  }

  await test.step(`a person approves and merges on GitHub: ${ticket} is done`, async () => {
    await github("pull_request_review", {
      ...pullRequest("submitted", HEAD.first),
      review: { state: "APPROVED", user: { login: "awa-d", type: "User" }, commit_id: HEAD.first },
    });
    await github(
      "pull_request",
      pullRequest("closed", HEAD.first, {
        state: "closed",
        merged: true,
        merged_by: { login: "awa-d", type: "User" },
      }),
    );
    const read = await rpc<{ ticket: { state: string } }>(awa, "tickets.ticket", {
      projectId,
      ticket,
    });
    expect(read.ticket.state).toBe("done");
    await openTicket();
    await expect(tickets.getByText(t("tickets.state.done")).first()).toBeVisible();
    await tab("tickets.ticket.tabPullRequest").click();
    await expect(tickets.getByText(t("tickets.pullRequest.merged"))).toBeVisible();
    await shot(awa, "merged");
  });

  // ---- What an agent never does, and its pause (KO-909, KO-911) ----------------------------------------------------------
  await test.step("the agent is refused framing_freeze: only a person freezes", async () => {
    const refused = await tool("framing_freeze", { deliverable: "functional", version: "0.1.0" });
    expect(refused.isError).toBe(true);
    expect(refused.content?.map((part) => part.text).join(" ")).toContain(t("kit.error.humanOnly"));
  });

  await test.step("Awa pauses Moussa's agent in the Agents window: its next call is refused", async () => {
    await backToDesktop();
    await awa
      .getByRole("button", { name: new RegExp(`^${escapeRe(cast.organization)}`) })
      .first()
      .click();
    await awa.getByRole("button", { name: t("web.apps.agents.title"), exact: true }).click();
    const agents = awa.getByRole("region", { name: t("agents.app.title"), exact: true });
    await agents
      .getByRole("table", { name: t("agents.list.label") })
      .getByRole("row", { name: new RegExp(MOUSSA.name) })
      .click();
    await agents.getByRole("button", { name: t("agents.sheet.pause") }).click();
    await expect(agents.getByText(t("agents.sheet.pausedLead"))).toBeVisible();
    await shot(awa, "agent-paused");
    const refused = await tool("tickets_mine", {});
    expect(refused.isError).toBe(true);
    expect(refused.content?.map((part) => part.text).join(" ")).toMatch(
      patternOf("fr", "agents.error.paused", { name: cast.awa.name }),
    );
  });

  // ---- Marie's Avancement (KO-912) --------------------------------------------------------------------------------------
  await test.step(`Marie reads Avancement: ${ticket}'s feature is ready`, async () => {
    // The feature is ready once every ticket carrying it is done: the others carrying it are moved there by hand.
    const feature = proposal.find((one) => one.key === ticket)?.features[0] as string;
    for (const other of proposal.filter(
      (one) => one.key !== ticket && one.features.includes(feature),
    )) {
      await rpc(awa, "tickets.move", { projectId, ticket: other.key, state: "done" });
    }
    // Her read never names a feature's number: the count says one is ready.
    const progress = await rpc<{ features: { ready: number; total: number } }>(
      marie,
      "tickets.progress",
      { projectId },
    );
    expect(progress.features.ready).toBeGreaterThanOrEqual(1);
    await marie.goto("/");
    await marie
      .getByRole("button", { name: startingWith(t("tickets.client.title")) })
      .first()
      .click();
    const avancement = marie.getByRole("region", { name: t("tickets.client.title"), exact: true });
    await expect(avancement.getByText(READY)).toBeVisible();
    await expect(avancement.getByText(t("tickets.readiness.ready")).first()).toBeVisible();
    await shot(marie, "marie-avancement");
  });
});

/** A ticket of the breakdown Koklo proposed (`tickets.breakdown`). */
interface Proposed {
  readonly key: string;
  readonly screen: { readonly id: string } | null;
  readonly features: string[];
  readonly sprint: number;
}

/** The reads each person's screen makes (KO-1280): the operations' calls, counted per person and per minute. */
const reads = new Map<string, { at: number; operation: string }[]>();

// What each person's screen read (KO-1280), printed whether the journey passed or not.
test.afterAll(() => {
  for (const [name, calls] of reads) console.log(`reads of ${name}: ${readsReport(calls)}`);
});

/** The calls' total, the most in any minute, and the operations read most. */
function readsReport(calls: readonly { at: number; operation: string }[]): string {
  let peak = 0;
  let start = 0;
  for (let end = 0; end < calls.length; end += 1) {
    while ((calls[end]?.at ?? 0) - (calls[start]?.at ?? 0) >= 60_000) start += 1;
    peak = Math.max(peak, end - start + 1);
  }
  const counts = new Map<string, number>();
  for (const { operation } of calls) counts.set(operation, (counts.get(operation) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8);
  return `${calls.length} in all, at most ${peak} in a minute; ${top.map(([op, n]) => `${op} ${n}`).join(", ")}`;
}
