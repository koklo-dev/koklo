import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { DELIVERABLES_CAST as cast } from "./cast.ts";
import { SHOTS_DIR, WEB_PORT } from "./constants.ts";
import { codeFor, latestMail, signInLinkFor } from "./mailbox.ts";
import { patternOf, textOf } from "./texts.ts";

/**
 * The deliverables journey of sprint 13 against the real stack (KO-1312), with the preview modules `framing`,
 * `functional`, `review`, `versions`, `data` and `technical` turned on (`playwright.deliverables.config.ts`), in French.
 * Koklo (the simulated AI) proposes the Functional spec, which Awa accepts and freezes as the versions journey does; then
 * Koklo proposes the Data, Awa reviews it in the Review and freezes it, and Koklo writes Marie's summary; Koklo proposes
 * the Technical, Awa reviews and freezes it and opens an operation's generated API contract. v0.1.0 goes to Marie: she
 * reads `Vos données` and `La technique` under one `Comment l’agence le construit` (KO-1265), validates nothing there,
 * validates the Functional spec and signs. Then a field planned for v0.2.0 in a frozen table (over the API, as the
 * window does not offer it yet, KO-1256) shows in v0.2.0's Changes tab.
 */

const ORIGIN = `http://localhost:${WEB_PORT}`;
const AI_KEY = "sk-ant-api03-JOURNEY-0000-4f2a";
const NEED = "Les clientes du salon réservent en ligne au lieu de téléphoner.";
/** The groups of the Functional spec the simulated AI proposes (`core/llm/src/testing/functional-answers.ts`). */
const GROUPS = [
  "Prestations",
  "Réservation d’un créneau",
  "Paiement de l’acompte",
  "Rappels",
  "Agenda du salon",
  "Connexion de l’équipe du salon",
];
/** Koklo's summaries for Marie (`core/llm/src/testing/summary-answers.ts`). */
const DATA_LEAD = "Ce que le site garde sur vos clientes, et ce qu’il ne garde pas.";
const DATA_POINT = "Combien de temps";
const TECHNICAL_LEAD = "Comment votre site est construit et mis en ligne.";
const TECHNICAL_POINT = "Son adresse";
/** The operation whose contract is opened, and the field Data types (KO-1309). */
const OPERATION = { zone: "Créneaux", title: "Réserver un créneau", key: "rdv.create" };
/** The field planned for v0.2.0 in the frozen table. */
const TABLE = "rendez_vous";
const NEW_FIELD = "note_interne";

// Plural messages, which `textOf` does not fill, written out.
/** `review.group.accept`: `Accepter les N`, or `Accepter la proposition` when one is left. */
const ACCEPT_GROUP = /^Accepter (les \d+|la proposition)$/;
/** `shell.deliverable.review`: the window's button once Koklo has written. */
const REVIEW_PROPOSALS = /^Relire \d+ propositions?$/;
/** `review.done.text` for the Data and the Technical (a select `textOf` does not fill). */
const DONE = {
  data: "Les Données peuvent maintenant être figées pour v0.1.0.",
  technical: "La Technique peut maintenant être figée pour v0.1.0.",
} as const;
/** `versions.diff.summary` for one modified table in the Data. */
const ONE_CHANGE = /^1 changement dans 1 livrable : aucun nouveau, 1 modifié, aucun retiré\./;

/** The reads each person's screen makes (KO-1280): the operations' calls, counted per person and per minute. */
const reads = new Map<string, { at: number; operation: string }[]>();

const t = (key: string, params: Record<string, string | number> = {}) => textOf("fr", key, params);
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const startingWith = (text: string) => new RegExp(`^${escapeRe(text)}`);

test("Koklo proposes the Data and the Technical, the team freezes them, Marie reads both and signs", async ({
  browser,
}, info) => {
  test.setTimeout(480_000);
  const folder = join(SHOTS_DIR, "deliverables");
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
  const rpc = async (page: Page, operation: string, input: Record<string, unknown>) => {
    const response = await page.request.post(`/rpc/${operation.replace(".", "/")}`, {
      data: { json: input },
      headers: { origin: ORIGIN },
    });
    expect(response.ok(), await response.text()).toBe(true);
    return ((await response.json()) as { json: unknown }).json;
  };

  const awa = await person(browser, "awa");
  const dock = () => awa.getByRole("navigation", { name: t("shell.dock.label") });

  // ---- Up to a frozen Functional spec, as the versions journey does it -----------------------------------------------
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
  /**
   * Back to the project's desktop by closing its windows, as a person does, not by loading the page again: each load
   * reads the whole desktop, and fourteen of them in a minute would be most of what a person may read (KO-1280).
   */
  const backToDesktop = async () => {
    const close = awa
      .getByRole("group", { name: t("shell.window.controls") })
      .getByRole("button", { name: t("shell.window.close"), exact: true })
      .filter({ visible: true });
    // A window behind another one is closed all the same: its button is covered, not gone.
    while ((await close.count()) > 0) await close.first().dispatchEvent("click");
    await expect(close).toHaveCount(0);
  };
  const projectId = new URL(projectUrl).searchParams.get("p") as string;

  await test.step("she writes the need and publishes the idea", async () => {
    await awa.getByRole("button", { name: t("idea.app.title"), exact: true }).click();
    await awa.getByRole("textbox", { name: t("idea.page.besoinTitle") }).fill(NEED);
    await expect(awa.getByText(t("idea.save.saved")).first()).toBeVisible();
    await awa.getByRole("button", { name: t("idea.publish.button") }).click();
    await expect(awa.getByRole("status").filter({ hasText: /./ }).first()).toBeVisible();
  });

  await test.step("she invites Marie, the client who validates", async () => {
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

  /** A deliverable of the Framing folder, opened from its tile. */
  const openDeliverable = async (deliverable: "functional" | "data" | "technical") => {
    await backToDesktop();
    await dock()
      .getByRole("button", { name: t("framing.app.title") })
      .click();
    await awa
      .getByRole("button", { name: startingWith(t(`framing.deliverable.${deliverable}`)) })
      .click();
  };
  const review = awa.getByRole("region", { name: t("review.app.title") });
  const reviewSidebar = review.getByRole("navigation", {
    name: t("shell.sidebar.label", { app: t("review.app.title") }),
  });
  /** In the Review, each group of the deliverable still holding a proposal, accepted whole. */
  const acceptAll = async (deliverable: "data" | "technical") => {
    // A fresh Review, from its first page.
    await awa.goto(projectUrl);
    await dock()
      .getByRole("button", { name: t("review.app.title") })
      .click();
    await reviewSidebar
      .getByRole("button", { name: startingWith(t(`review.deliverable.${deliverable}`)) })
      .first()
      .click();
    const groups = reviewSidebar
      .getByRole("list", { name: t(`review.deliverable.${deliverable}`) })
      .getByRole("button");
    await expect(groups.first()).toBeVisible();
    const waiting = groups.filter({ hasNotText: t("review.sidebar.reviewed") });
    while ((await waiting.count()) > 0) {
      await waiting.first().click();
      await expect(
        review
          .getByRole("table", { name: t("review.group.table") })
          .getByRole("row")
          .nth(1),
      ).toBeVisible();
      const accept = review.getByRole("button", { name: ACCEPT_GROUP });
      await accept.click();
      await expect(accept).toHaveCount(0);
    }
    // The deliverable's page says it is all reviewed and may be frozen.
    await reviewSidebar
      .getByRole("button", { name: startingWith(t(`review.deliverable.${deliverable}`)) })
      .first()
      .click();
    await expect(review.getByText(DONE[deliverable])).toBeVisible();
  };
  /** Koklo proposes the deliverable from its empty window, `L’essentiel`. */
  const propose = async (window: Locator) => {
    await window
      .getByRole("button", { name: t("shell.deliverable.propose") })
      .first()
      .click();
    const dialog = awa.getByRole("dialog");
    await expect(dialog.getByText(t("shell.deliverable.proposeEssential")).first()).toBeVisible();
    await dialog.getByRole("button", { name: t("shell.deliverable.proposeRun") }).click();
    await expect(window.getByRole("button", { name: REVIEW_PROPOSALS }).first()).toBeVisible({
      timeout: 60_000,
    });
  };
  /** Frozen from its window; the window then asks Koklo for Marie's summary. */
  const freeze = async (window: Locator) => {
    await window
      .getByRole("button", { name: t("shell.deliverable.freeze", { version: "0.1.0" }) })
      .click();
    await expect(window.getByText(/Figé le .+ · dans v0\.1\.0$/).first()).toBeVisible();
  };
  const sidebarOf = (window: Locator, app: string) =>
    window.getByRole("navigation", { name: t("shell.sidebar.label", { app }) });

  await test.step("Koklo proposes the Functional spec, Awa accepts it in the Review and freezes it", async () => {
    await openDeliverable("functional");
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
    await openDeliverable("functional");
    await awa
      .getByRole("button", { name: t("functional.freeze.button", { version: "0.1.0" }) })
      .click();
    await expect(awa.getByText(t("functional.freeze.title", { version: "0.1.0" }))).toBeVisible();
  });

  // ---- The Data ----------------------------------------------------------------------------------------------------
  const data = awa.getByRole("region", { name: t("data.app.title"), exact: true });
  await test.step("Koklo proposes the Data from its empty window", async () => {
    await openDeliverable("data");
    await expect(data.getByText(t("shell.deliverable.emptyHint")).first()).toBeVisible();
    await shot(awa, "data-empty");
    await propose(data);
    await shot(awa, "data-proposed");
  });

  await test.step("Awa reviews the Data in the Review, domain by domain", async () => {
    await acceptAll("data");
    await shot(awa, "data-reviewed");
  });

  await test.step("she freezes the Data for v0.1.0, and Koklo writes Marie's summary", async () => {
    await openDeliverable("data");
    await freeze(data);
    await sidebarOf(data, t("data.app.title"))
      .getByRole("button", { name: startingWith(t("data.section.summary")) })
      .click();
    await expect(data.getByText(DATA_LEAD).first()).toBeVisible({ timeout: 60_000 });
    await shot(awa, "data-frozen-summary");
  });

  // ---- The Technical --------------------------------------------------------------------------------------------------
  const technical = awa.getByRole("region", { name: t("technical.app.title"), exact: true });
  await test.step("Koklo proposes the Technical, which reads the Data", async () => {
    await openDeliverable("technical");
    await propose(technical);
    await shot(awa, "technical-proposed");
  });

  await test.step("Awa reviews the Technical in the Review", async () => {
    await acceptAll("technical");
  });

  await test.step("she opens an operation of the API: its contract is generated from the sheet and the Data", async () => {
    await openDeliverable("technical");
    await sidebarOf(technical, t("technical.app.title"))
      .getByRole("button", { name: startingWith(t("technical.section.api")) })
      .first()
      .click();
    await technical
      .getByRole("row", { name: startingWith(OPERATION.zone) })
      .first()
      .click();
    await technical
      .getByRole("row", { name: new RegExp(escapeRe(OPERATION.title)) })
      .first()
      .click();
    await expect(technical.getByRole("heading", { level: 1, name: OPERATION.title })).toBeVisible();
    await expect(technical.getByText(t("technical.contract.title")).first()).toBeVisible();
    // The Data are read: the reservation's slot is typed as a uuid from them, and nothing is said missing.
    await expect(technical.getByText(/creneau_id: z\.uuid\(\)/).first()).toBeVisible();
    await expect(technical.getByText(t("technical.contract.dataEmpty"))).toHaveCount(0);
    await shot(awa, "technical-contract");
  });

  await test.step("she freezes the Technical for v0.1.0, and Koklo writes its summary", async () => {
    await openDeliverable("technical");
    await freeze(technical);
    await sidebarOf(technical, t("technical.app.title"))
      .getByRole("button", { name: startingWith(t("technical.section.summary")) })
      .click();
    await expect(technical.getByText(TECHNICAL_LEAD).first()).toBeVisible({ timeout: 60_000 });
  });

  // ---- v0.1.0 with Marie -------------------------------------------------------------------------------------------------
  const versions = awa.getByRole("region", { name: t("versions.app.title"), exact: true });
  const openVersions = async () => {
    await backToDesktop();
    await dock()
      .getByRole("button", { name: t("versions.app.title") })
      .click();
  };
  const versionsSidebar = () =>
    versions.getByRole("navigation", {
      name: t("shell.sidebar.label", { app: t("versions.app.title") }),
    });

  await test.step("Awa submits v0.1.0 to Marie", async () => {
    await openVersions();
    await expect(versions.getByText(t("versions.ready.title", { client: "Marie" }))).toBeVisible();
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

  const herWindow = marie.getByRole("region", { name: t("web.clientDesktop.label"), exact: true });
  const openHerProject = async () => {
    await marie.goto("/");
    await marie
      .getByRole("button", { name: startingWith(t("web.clientDesktop.label")) })
      .first()
      .click();
    await expect(
      marie.getByRole("heading", { level: 1, name: t("functional.client.group") }),
    ).toBeVisible();
  };

  await test.step("Marie reads Vos données and La technique, under one header, with nothing to validate", async () => {
    await openHerProject();
    // One `Comment l’agence le construit` for both (KO-1265).
    await expect(herWindow.getByText(t("data.client.group"), { exact: true })).toHaveCount(1);
    await herWindow
      .getByRole("button", { name: startingWith(t("data.client.title")) })
      .first()
      .click();
    await expect(
      herWindow.getByRole("heading", { level: 1, name: t("data.client.title") }),
    ).toBeVisible();
    await expect(herWindow.getByText(DATA_LEAD)).toBeVisible();
    await expect(herWindow.getByText(DATA_POINT, { exact: true })).toBeVisible();
    await expect(herWindow.getByText(t("shell.deliverable.client.info"))).toBeVisible();
    await expect(
      herWindow.getByRole("button", { name: t("functional.client.validate") }),
    ).toHaveCount(0);
    await shot(marie, "marie-data");
    await herWindow
      .getByRole("button", { name: startingWith(t("technical.client.title")) })
      .first()
      .click();
    await expect(
      herWindow.getByRole("heading", { level: 1, name: t("technical.client.title") }),
    ).toBeVisible();
    await expect(herWindow.getByText(TECHNICAL_LEAD)).toBeVisible();
    await expect(herWindow.getByText(TECHNICAL_POINT, { exact: true })).toBeVisible();
    await expect(herWindow.getByText(t("shell.deliverable.client.info"))).toBeVisible();
    await shot(marie, "marie-technical");
  });

  await test.step("she validates every group of the Functional spec and signs v0.1.0", async () => {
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
    await expect(herWindow.getByText(t("functional.client.signReady"))).toBeVisible();
    await herWindow.getByRole("button", { name: t("functional.client.sign") }).click();
    const dialog = marie.getByRole("dialog", {
      name: t("functional.client.signTitle", { version: "0.1.0" }),
    });
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: t("functional.client.sign") }).click();
    await expect(dialog).toHaveCount(0);
    await expect(
      marie.getByText(t("functional.client.signedNow", { version: "0.1.0" })).first(),
    ).toBeVisible();
    await shot(marie, "marie-signed");
  });

  // ---- A change of the Data in v0.2.0 ------------------------------------------------------------------------------------
  await test.step("Awa opens v0.2.0 and plans a field in the frozen table for it", async () => {
    await openVersions();
    await versionsSidebar()
      .getByRole("button", { name: startingWith(t("versions.sidebar.all")) })
      .click();
    await versions.getByRole("button", { name: t("versions.all.create") }).click();
    const dialog = awa.getByRole("dialog", { name: t("versions.create.title") });
    await expect(
      dialog.getByRole("textbox", { name: startingWith(t("versions.create.number")) }),
    ).toHaveValue(/^v?0\.2\.0$/);
    await dialog.getByRole("button", { name: t("versions.create.submit") }).click();
    await expect(dialog).toHaveCount(0);
    await expect(versions.getByRole("heading", { level: 1, name: /0\.2\.0/ })).toBeVisible();
    // The window does not offer a change of a frozen table for a later version yet (KO-1256): the API does.
    const table = (await rpc(awa, "data.item", { projectId, section: "tables", id: TABLE })) as {
      data: { fields: unknown[] };
    };
    await rpc(awa, "data.updateItem", {
      projectId,
      section: "tables",
      id: TABLE,
      baseVersion: 0,
      forVersion: "0.2.0",
      data: {
        fields: [
          ...table.data.fields,
          { name: NEW_FIELD, type: "text", required: false, personal: false },
        ],
      },
    });
    // v0.2.0 moves from the ideas to framing where it is not there yet (an operation without a screen yet, KO-602).
    const opened = (await rpc(awa, "versions.get", { projectId, version: "0.2.0" })) as {
      version: { state: string };
    };
    if (opened.version.state === "ideas")
      await rpc(awa, "versions.update", { projectId, version: "0.2.0", state: "framing" });
  });

  await test.step("v0.2.0's Changes tab shows the table modified, with the field added", async () => {
    await openVersions();
    await versionsSidebar()
      .getByRole("button", { name: /^v0\.2\.0/ })
      .click();
    await versions
      .getByRole("tab", { name: t("versions.tabs.changes", { version: "0.1.0" }) })
      .click();
    await expect(versions.getByText(ONE_CHANGE)).toBeVisible();
    const changes = versions.getByRole("table", {
      name: t("versions.diff.label", { from: "0.1.0", version: "0.2.0" }),
    });
    const row = changes.getByRole("row", { name: new RegExp(TABLE) });
    await expect(row).toContainText(t("data.app.title"));
    await expect(row).toContainText(t("versions.diff.modified"));
    await shot(awa, "v020-changes");
    await row.getByRole("button").first().click();
    await expect(versions).toContainText(NEW_FIELD);
    await shot(awa, "v020-change");
  });
});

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
