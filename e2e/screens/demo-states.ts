import type { Page } from "@playwright/test";
import {
  BOARD_NOW,
  type BoardEntry,
  POINTER_PARK,
  type Variant,
  viewportOf,
} from "./screens-index.ts";

/**
 * The demo states of the boards (KO-014): how to open each built screen as its board shows it. They run on
 * `/dev/shell`, the desktop fed by demo modules with the demo world of `pnpm seed` (Atelier Lumière, Awa Diallo,
 * Portail de réservation), so no API or database is needed. The browser runs in French on Lomé time, like Awa.
 */
export interface DemoState {
  /** Path and query of the page (`?who=marie`, `?dnd=1`, `?toast=1`, `?theme=dark` of `/dev/shell`). */
  readonly path: string;
  /** What a person does to reach the board, once the page is loaded. */
  readonly steps?: (page: Page) => Promise<void>;
  /** What shows the page is ready; the desktop's dock when absent (a screen outside the desktop says its own). */
  readonly ready?: (page: Page) => Promise<void>;
}

const dock = (page: Page) => page.getByRole("navigation", { name: "Dock" });
/** Wider than a phone: the windows keep their sidebar (the phone audits, KO-913). */
const wide = (page: Page) => (page.viewportSize()?.width ?? 1440) > 700;

/** The boards show no hover: once a step has clicked, the pointer goes back where it rests. */
const parkPointer = (page: Page) => page.mouse.move(POINTER_PARK.x, POINTER_PARK.y);

/** A screen's mockup drawn on a support (KO-802): its sandboxed frame, its page laid out and its fonts drawn. */
async function mockupDrawn(page: Page, support: string, screen = "S-05"): Promise<void> {
  const title = `${screen} dessiné sur ${support}`;
  await page.getByTitle(title).waitFor();
  const frame = page.frameLocator(`iframe[title="${title}"]`);
  await frame.locator("main").waitFor();
  await frame.locator("body").evaluate(() => document.fonts.ready.then(() => undefined));
}

/** A document in a sandboxed mockup frame of that title: its page laid out and its fonts drawn (KO-810). */
async function framedPage(page: Page, title: string, selector: string): Promise<void> {
  await page.getByTitle(title, { exact: true }).waitFor();
  const frame = page.frameLocator(`iframe[title="${title}"]`);
  await frame.locator(selector).waitFor();
  await frame.locator("body").evaluate(() => document.fonts.ready.then(() => undefined));
}

/** Koklo's check has measured the layout of every support drawn (KO-803). */
async function checkMeasured(page: Page): Promise<void> {
  await page.locator('[data-check="layout"]:not([data-status="pending"])').waitFor();
}

async function openVersions(page: Page) {
  await dock(page).getByRole("button", { name: "Versions", exact: true }).click();
  await page.getByRole("region", { name: "Versions", exact: true }).waitFor();
  // The boards show the version in progress, v0.1.0, from the window's sidebar.
  await page.getByRole("button", { name: "v0.1.0", exact: true }).click();
  await parkPointer(page);
}

/**
 * `Modifier la charte` (KO-705): waits for the charte's own fonts, then touches the element whose name matches, so its
 * inspector opens in the window's end column.
 */
function editCharte(element: RegExp) {
  return async (page: Page) => {
    await page.getByRole("heading", { level: 1, name: "Modifier la charte" }).waitFor();
    await page.locator('[data-fonts="ready"]').waitFor();
    await page.getByRole("button", { name: element }).click();
    await page.getByRole("complementary", { name: "Réglages de l’élément" }).waitFor();
    // The boards show the selection at rest, not the focus ring of the touch.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await parkPointer(page);
  };
}

/** `Toutes les versions` from the Versions window's sidebar (FinParToutes, KO-601). */
async function openAllVersions(page: Page) {
  const window = page.getByRole("region", { name: "Versions", exact: true });
  await window.getByRole("button", { name: "Toutes les versions" }).first().click();
  await window.getByRole("heading", { level: 1, name: "Toutes les versions" }).waitFor();
  await window.getByRole("table", { name: "Les versions du projet" }).waitFor();
  await parkPointer(page);
}

/** A page of the Versions window opened from its sidebar (FinParV3, FinVersionsSuivante, FinParPlusTard, KO-602). */
function openVersionsPage(entry: string, heading: string, table: string) {
  return async (page: Page) => {
    const window = page.getByRole("region", { name: "Versions", exact: true });
    await window
      .getByRole("button", { name: new RegExp(`^${entry.replaceAll(".", "\\.")}`) })
      .first()
      .click();
    await window.getByRole("heading", { level: 1, name: heading, exact: true }).waitFor();
    await window.getByRole("table", { name: table }).waitFor();
    await parkPointer(page);
  };
}

/**
 * v0.2.0's Changes tab (FinChangements, KO-607): the window opens on the version the desktop follows, its tab is
 * pressed and the list read; `element` then opens that element's before/after (FinChangementsF020).
 */
function openChanges(element?: string, mockups = false) {
  return async (page: Page) => {
    const window = page.getByRole("region", { name: "Versions", exact: true });
    await window.getByRole("heading", { level: 1, name: "v0.2.0", exact: true }).waitFor();
    await window.getByRole("tab", { name: "Changements depuis v0.1.0" }).click();
    const table = window.getByRole("table", { name: "Ce qui change de v0.1.0 à v0.2.0" });
    await table.waitFor();
    if (element) {
      await table.getByRole("button", { name: new RegExp(`, ${element}$`) }).click();
      await window.getByRole("heading", { level: 2, name: new RegExp(`^${element} · `) }).waitFor();
      // A screen's mockups, before and after (FinChangementsS11, KO-810), drawn in their frames.
      if (mockups) {
        for (const version of ["0.1.0", "0.2.0"]) {
          await framedPage(page, `${element} en v${version}, sur téléphone`, "p");
        }
      }
    }
    // The board draws the page at rest, not the focus the click left.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await parkPointer(page);
  };
}

/** The badge's menu (KO-603): the badge pressed once the project card has read its version. */
function openVersionMenu(badge: string) {
  return async (page: Page) => {
    await page.getByRole("region", { name: /^Portail de réservation · v/ }).waitFor();
    await page
      .getByRole("button", { name: new RegExp(`^${badge.replaceAll(".", "\\.")},`) })
      .click();
    await page.getByRole("menu").getByText("Toutes les versions").waitFor();
    await parkPointer(page);
  };
}

/** "Votre projet" at Marie's validation, on the list of groups, a group or a feature (FinMarieValider*, KO-507). */
function clientSpec(
  at: {
    theme?: "dark";
    group?: string;
    feature?: string;
    asking?: string;
    signable?: boolean;
    signing?: boolean;
    signed?: boolean;
  } = {},
): DemoState {
  // The board after her signature (FinParMarieSombre) shows the project being built; KO-1215 settles its badge.
  const stage = at.signed ? "construction" : "validation";
  const spec = at.signed ? "&spec=signed" : at.signable ? "&spec=signable" : "";
  return {
    path: `/dev/shell?who=marie&stage=${stage}&open=idea${spec}${at.theme ? `&theme=${at.theme}` : ""}`,
    ready: async (page) => {
      const window = page.getByRole("region", { name: "Votre projet", exact: true });
      await window.getByRole("heading", { level: 1, name: "Ce que fera votre site" }).waitFor();
      if (at.group) {
        await window
          .getByRole("table")
          .getByRole("row", { name: new RegExp(`^${at.group}`) })
          .click();
        await window.getByRole("heading", { level: 1, name: at.group }).waitFor();
      }
      if (at.feature) {
        await window.getByRole("button", { name: new RegExp(`^${at.feature}`) }).click();
        await window.getByRole("heading", { level: 1, name: at.feature }).waitFor();
      }
      if (at.asking !== undefined) {
        await window.getByRole("button", { name: "Demander un changement" }).click();
        const dialog = page.getByRole("dialog", { name: "Demander un changement" });
        await dialog.getByRole("textbox").fill(at.asking);
        // The board draws her words in the field at rest, not its focus ring.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      }
      if (at.signing) {
        await window.getByRole("button", { name: "Signer la version" }).click();
        const dialog = page.getByRole("dialog", { name: "Signer la version 0.1.0" });
        await dialog.getByText("Portail de réservation", { exact: false }).first().waitFor();
        // The board draws the box ticked and the button live, at rest.
        await dialog.getByRole("checkbox").check();
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      }
      await parkPointer(page);
    },
  };
}

/** Sprint 2's board of the Tickets app (KO-904): in columns, or as a list once `Liste` is chosen. */
/** An agent's sheet in the Agents app (KO-909): its product as the title, and what it does now. */
function agentSheet(demo: string, line: string, theme?: "dark"): DemoState {
  return {
    path: `/dev/shell?open=agents&agents=${demo}${theme ? `&theme=${theme}` : ""}`,
    ready: async (page) => {
      await page.getByRole("heading", { level: 1 }).waitFor();
      await page.getByText(line).waitFor();
      await page.getByRole("table", { name: "Les dernières actions de l’agent" }).waitFor();
      await parkPointer(page);
    },
  };
}

/**
 * The dock once the Agents module replaced its stand-in (KO-913): no entry for the open Agents window, whose app has no
 * place in the dock. Drawn for a moment on a slow machine, that entry left the dock's icons rendered a fraction of a
 * pixel off in CI (FinAgents and FinAgentsLea at 1.22 % on the dock's region).
 */
async function settledDock(page: Page): Promise<void> {
  await dock(page)
    .getByRole("button", { name: "Agents", exact: true })
    .waitFor({ state: "detached" });
}

/** The Agents app's connect page (KO-910), in one of its moments, once `moment` sees it drawn. */
function connectPage(demo: string, moment: (page: Page) => Promise<void>): DemoState {
  return {
    path: `/dev/shell?open=agents&agents=${demo}`,
    ready: async (page) => {
      await page
        .getByRole("heading", { name: "Brancher un agent", level: 1, includeHidden: true })
        .waitFor();
      await page.getByText("claude mcp add --transport http koklo").waitFor();
      await moment(page);
      await parkPointer(page);
    },
  };
}

function ticketsSprint(options: { list?: boolean; theme?: "dark" } = {}): DemoState {
  return {
    path: `/dev/shell?open=tickets&tickets=sprint${options.theme ? `&theme=${options.theme}` : ""}`,
    ready: async (page) => {
      await page.getByRole("heading", { name: "Sprint 2", exact: true }).waitFor();
      await page.getByText("Du 18 au 24 févr. · 2 sur 7 terminés").waitFor();
    },
    steps: async (page) => {
      if (options.list) {
        await page.getByRole("radio", { name: "Liste" }).click();
        await page.getByText("1–7 sur 7").waitFor();
        // The board draws the page at rest, not the focus the click left.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      } else {
        await page.getByText("Bloqué : attend la clé Stripe de test").waitFor();
      }
      await parkPointer(page);
    },
  };
}

/**
 * "Votre projet" at her validation, open on `Les écrans` from "À quoi il ressemble" (FinMarieEcrans, KO-710): the charte
 * she validated, board FinDesign's 14 screens by journey, 3 validated and S-04 waiting for her.
 */
function clientScreens(theme?: "dark"): DemoState {
  return {
    path: `/dev/shell?who=marie&stage=validation&open=idea&design=screens${theme ? `&theme=${theme}` : ""}`,
    ready: async (page) => {
      const window = page.getByRole("region", { name: "Votre projet", exact: true });
      await window.getByRole("heading", { level: 1, name: "Ce que fera votre site" }).waitFor();
      await window.getByRole("button", { name: /^Les écrans/ }).click();
      await window.getByRole("heading", { level: 1, name: "Les écrans" }).waitFor();
      await window.getByRole("list", { name: "Écrans du parcours Réserver" }).waitFor();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  };
}

/**
 * A screen sent to her, open from `Les écrans` (FinMarieEcran, FinMarieEcranValide, FinMarieEcranSombre, KO-808): S-04
 * "Choix du créneau" on the phone and the computer, each support's mockup in its frame with its fonts drawn;
 * `validated`, the one she validated on 6 February.
 */
function clientScreen(
  options: { theme?: "dark"; validated?: boolean; words?: boolean; pinning?: boolean } = {},
): DemoState {
  const design = options.validated
    ? "screen-validated"
    : options.words
      ? "screen-words"
      : "screens";
  return {
    path: `/dev/shell?who=marie&stage=validation&open=idea&design=${design}${options.theme ? `&theme=${options.theme}` : ""}`,
    ready: async (page) => {
      const window = page.getByRole("region", { name: "Votre projet", exact: true });
      await window.getByRole("heading", { level: 1, name: "Ce que fera votre site" }).waitFor();
      await window.getByRole("button", { name: /^Les écrans/ }).click();
      await window.getByRole("button", { name: /^Choix du créneau/ }).click();
      await window.getByRole("heading", { level: 1, name: "Choix du créneau" }).waitFor();
      for (const support of ["Sur téléphone", "Sur ordinateur"]) {
        const title = `Choix du créneau, ${support}`;
        await page.getByTitle(title).waitFor();
        const frame = page.frameLocator(`iframe[title="${title}"]`);
        await frame.locator("main").waitFor();
        await frame.locator("body").evaluate(() => document.fonts.ready.then(() => undefined));
      }
      // KO-809: her word pinned on `Continuer`, or the field open where she touched it.
      if (options.words) await window.locator('[data-pin="1"]').first().waitFor();
      if (options.pinning) {
        // From the keyboard: the phone's page, then the button chosen in "Sur".
        await window
          .getByRole("button", { name: "Laisser un mot à l’équipe, Sur téléphone" })
          .press("Enter");
        await window
          .getByRole("combobox", { name: "Sur", exact: true })
          .selectOption({ label: "Continuer" });
        await window
          .getByRole("textbox", { name: "Votre mot" })
          .fill("Pourquoi pas « Choisir ce créneau » sur le bouton ?");
      } else {
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      }
      await parkPointer(page);
    },
  };
}

/**
 * "Votre projet" open on "Ce qui change" (FinMarieCeQuiChange, FinMarieCeQuiChangeSombre, KO-608): v0.2.0 handed to her
 * after v0.1.0, which she signed; the page opened from the window's sidebar.
 */
function clientChanges(theme?: "dark"): DemoState {
  return {
    path: `/dev/shell?who=marie&stage=validation&open=idea&spec=next${theme ? `&theme=${theme}` : ""}`,
    ready: async (page) => {
      const window = page.getByRole("region", { name: "Votre projet", exact: true });
      await window.getByRole("heading", { level: 1, name: "Ce que fera votre site" }).waitFor();
      await window.getByRole("button", { name: /^Ce qui change/ }).click();
      await window.getByRole("heading", { level: 1, name: "Ce qui change" }).waitFor();
      await window.getByRole("list", { name: "Les changements de la prochaine version" }).waitFor();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  };
}

/** The Framing folder open over the project desktop (FinCadrageDossier*). */
async function openFraming(page: Page) {
  await page.locator('.ko-shell-grid__app[data-app="framing"]').click();
  await page.getByRole("dialog", { name: "Cadrage de v0.1.0" }).waitFor();
  await parkPointer(page);
}

async function fullScreen(page: Page) {
  await openVersions(page);
  await page.getByRole("button", { name: "Plein écran", exact: true }).click();
}

async function openPeople(page: Page) {
  // The window's sidebar counts the people on the project after the page's name ("Personnes 4").
  await page.getByRole("button", { name: /^Personnes\b/ }).click();
  await page.getByRole("heading", { name: "Personnes du projet" }).waitFor();
  await parkPointer(page);
}

/** The Review open (`open=review`): its Functional page, Paiement de l’acompte, then F-016 (FinRelectureProposition). */
async function openPaymentProposal(page: Page) {
  await page.getByText("20 à relire").click();
  const groups = page.getByRole("table", { name: "Groupes à relire" });
  await groups.getByRole("button", { name: /^Paiement de l’acompte/ }).click();
  await page
    .getByRole("table", { name: "Propositions du groupe" })
    .getByRole("button", { name: "F-016" })
    .click();
  await page.getByText("Pourquoi Koklo la propose").waitFor();
  await parkPointer(page);
}

/** The Team app is open (`open=team`): go to one of its pages from the window's sidebar and wait for its title. */
const openTeam = (section: string) => async (page: Page) => {
  await page.getByRole("button", { name: new RegExp(`^${section}\\b`) }).click();
  await page.getByRole("heading", { level: 1, name: section }).waitFor();
  await parkPointer(page);
};

/** Full screen without its first-use hint, then the pointer near an edge so that bar comes back. */
async function fullScreenRevealed(page: Page, edge: "bottom" | "left") {
  await fullScreen(page);
  const hint = page.getByRole("button", { name: "Compris" });
  if (await hint.isVisible()) await hint.click();
  const size = page.viewportSize() ?? { width: 1440, height: 900 };
  if (edge === "bottom") await page.mouse.move(size.width / 2, size.height - 2, { steps: 4 });
  else await page.mouse.move(2, size.height / 2, { steps: 4 });
}

/**
 * The sign-in screens (KO-101) open on `/dev/sign-in`, no desktop around them: their card is what shows they are ready.
 * Each screen puts the keyboard where the person types next (focus management); the boards show no focus ring.
 */
const signIn = (state: string, extra = ""): DemoState => ({
  path: `/dev/sign-in?state=${state}${extra}`,
  ready: async (page) => {
    await page.locator("section.signin-card").waitFor();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  },
});

/** The welcome and the organization pick (KO-102) open on `/dev/welcome`, outside the desktop too. */
const welcome = (state: string): DemoState => ({
  path: `/dev/welcome?state=${state}`,
  ready: (page) => page.locator("section.signin-card").waitFor(),
});

/** The shared "Propose with Koklo" dialog (KO-208) opens on `/dev/propose`; a run shows the cards Koklo proposes. */
const proposeDialog = (run: boolean): DemoState => ({
  path: "/dev/propose",
  ready: (page) => page.getByRole("dialog").waitFor(),
  ...(run
    ? {
        steps: async (page: Page) => {
          await page.getByRole("button", { name: "Proposer", exact: true }).click();
          await page.getByRole("button", { name: /^Accepter les 3/ }).waitFor();
          await parkPointer(page);
        },
      }
    : {}),
});

/** The "Langue et heure" step (KO-110) opens on `/dev/language`, outside the desktop too. */
const languageStep = (state: string): DemoState => ({
  path: `/dev/language?state=${state}`,
  ready: (page) => page.locator("section.signin-card").waitFor(),
});

/** The invitation page and its mail (KO-303) open on `/dev/invitation`, outside the desktop too. */
const invitation = (state: string, extra = ""): DemoState => ({
  path: `/dev/invitation?state=${state}${extra}`,
  ready: async (page) => {
    await page.locator("section.signin-card, .invite-mail").first().waitFor();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  },
});

/** The organization step (KO-103) opens on `/dev/organization`, outside the desktop too. */
const organizationStep = (state: string): DemoState => ({
  path: `/dev/organization?state=${state}`,
  ready: (page) => page.locator("section.signin-card").waitFor(),
  steps: async (page) => {
    // The address is checked a moment after it is typed: the board that flags it waits for the sentence.
    if (state === "taken") await page.getByText("Cette adresse est déjà prise.").waitFor();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  },
});

/**
 * The AI key step and the ready screen (KO-104) open on `/dev/ai-key`, outside the desktop too. The boards show a key
 * typed in (idle), refused, or checked: the browser types one (the key's dots are masked in the comparison) and presses
 * the button, like a person does.
 */
const aiKeyStep = (state: "idle" | "refused" | "saved" | "ready"): DemoState => ({
  path: `/dev/ai-key?state=${state === "ready" ? "ready" : "idle"}`,
  ready: (page) => page.locator("section.signin-card").waitFor(),
  steps: async (page) => {
    if (state !== "ready") {
      const key = page.getByLabel("Clé API Anthropic");
      await key.fill(
        state === "refused"
          ? "sk-ant-refused-0000000000004f2a"
          : "sk-ant-api03-demo0000000000004f2a",
      );
      if (state !== "idle") {
        await page.getByRole("button", { name: "Vérifier la clé" }).click();
        await (state === "refused"
          ? page.getByText("Anthropic refuse cette clé.").waitFor()
          : page.getByText("Koklo a pu écrire une phrase de test avec cette clé.").waitFor());
      }
    }
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  },
});

/** A group's window, opened from the left bar. */
async function openGroup(page: Page, name: string) {
  await page
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .first()
    .click();
}

function functionalGroup(number: 1 | 2): DemoState {
  return {
    path: "/dev/shell?open=functional&spec=written",
    steps: async (page) => {
      await openGroup(page, "Réservation d’un créneau");
      await page.getByText("1–10 sur 12").waitFor();
      if (number === 2) {
        await page.getByRole("button", { name: "Page 2" }).click();
        await page.getByText("11–12 sur 12").waitFor();
      }
      await parkPointer(page);
    },
    ready: async (page) => {
      await page
        .getByRole("button", { name: /^Réservation/ })
        .first()
        .waitFor();
    },
  };
}

/** The written Functional spec, searched from its header (KO-406). */
function functionalSearch(words: string, shown: string): DemoState {
  return {
    path: "/dev/shell?open=functional&spec=written",
    steps: async (page) => {
      await page.getByRole("searchbox", { name: "Rechercher une fonctionnalité" }).fill(words);
      await page.getByRole("heading", { name: shown }).waitFor();
      // The boards show no focus ring on the field.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
    ready: async (page) => {
      await page.getByRole("heading", { name: "Groupes fonctionnels" }).waitFor();
    },
  };
}

/** The Functional window of `&spec=versions` (KO-604): v0.1.0 signed, v0.2.0 and v0.3.0 beside it. */
function functionalVersions(
  steps: (page: Page) => Promise<void> = async () => undefined,
): DemoState {
  return {
    path: "/dev/shell?open=functional&spec=versions",
    steps: async (page) => {
      await steps(page);
      await parkPointer(page);
    },
    ready: async (page) => {
      await page.getByRole("heading", { name: "Groupes fonctionnels" }).waitFor();
    },
  };
}

/** A "Planned for" segment of the Functional window. */
async function planFilter(page: Page, version: string) {
  await page.getByRole("radio", { name: version, exact: true }).click();
}

/** A feature's sheet, from its group in the list of one version. */
function versionedSheet(version: string, group: string, feature: string, ready: string): DemoState {
  return functionalVersions(async (page) => {
    await planFilter(page, version);
    await openGroup(page, group);
    await page.getByRole("button", { name: feature }).click();
    await page.getByText(ready, { exact: true }).waitFor();
  });
}

/** The apps of the engine's deliverables (KO-1312), by module, as their windows are named. */
const DELIVERABLE_APPS = {
  data: "Données",
  technical: "Technique",
  architecture: "Architecture",
} as const;

/**
 * A deliverable's window (KO-1312) in the demo of `?deliverables=fige`, where the real modules answer over their seeds
 * (`data-fige`, `technical-fige`, `architecture-fige`): opened on `at`, its title read, then what the page draws (the
 * diagram's links, a list's rows, an item's sheet or file) before the capture.
 */
function deliverable(
  module: keyof typeof DELIVERABLE_APPS,
  at: string,
  heading: string,
  options: {
    theme?: "dark";
    shows?: (window: ReturnType<Page["getByRole"]>) => Promise<void>;
  } = {},
): DemoState {
  return {
    path: `/dev/shell?open=${module}&deliverables=fige&at=${encodeURIComponent(at)}${options.theme ? `&theme=${options.theme}` : ""}`,
    ready: async (page) => {
      const window = page.getByRole("region", { name: DELIVERABLE_APPS[module], exact: true });
      await window.getByRole("heading", { level: 1, name: heading, exact: true }).waitFor();
      await options.shows?.(window);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  };
}

/** A list of the window: its rows drawn. */
const rowsDrawn = (window: ReturnType<Page["getByRole"]>) =>
  window.getByRole("table").first().getByRole("row").nth(1).waitFor();

/**
 * Her page of a deliverable in "Votre projet" (FinMarieDonnees, FinMarieTechnique, KO-1307, KO-1308): at her validation,
 * the charte and the screens sent, v0.1.0 handed to her with the Data and the Technical frozen and summarised; the entry
 * under `Comment l’agence le construit` pressed and Koklo's points read.
 */
function clientDeliverable(entry: string, options: { theme?: "dark" } = {}): DemoState {
  return {
    path: `/dev/shell?who=marie&stage=validation&open=idea&design=screens&deliverables=fige${options.theme ? `&theme=${options.theme}` : ""}`,
    ready: async (page) => {
      const window = page.getByRole("region", { name: "Votre projet", exact: true });
      await window.getByRole("heading", { level: 1, name: "Ce que fera votre site" }).waitFor();
      await window.getByRole("button", { name: entry, exact: true }).click();
      await window.getByRole("heading", { level: 1, name: entry }).waitFor();
      await window.getByRole("button", { name: "Voir le document complet" }).waitFor();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  };
}

/**
 * Her `Avancement` (FinMarieAvancement*, KO-912): v0.1.0 being built, 17 features ready out of 28, open on the overview,
 * then a group's row pressed, then one of its features.
 */
function clientProgress(at: { group?: string; feature?: string; theme?: "dark" } = {}): DemoState {
  return {
    path: `/dev/shell?who=marie&stage=construction&open=tickets${at.theme ? `&theme=${at.theme}` : ""}`,
    ready: async (page) => {
      const window = page.getByRole("region", { name: "Avancement", exact: true });
      await window.getByRole("heading", { level: 1, name: "Avancement", exact: true }).waitFor();
      if (at.group) {
        await window
          .getByRole("table")
          .getByRole("button", { name: new RegExp(`^${at.group}`) })
          .click();
        await window.getByRole("heading", { level: 1, name: at.group }).waitFor();
      }
      if (at.feature) {
        await window.getByRole("button", { name: new RegExp(`^${at.feature}`) }).click();
        await window.getByRole("heading", { level: 1, name: at.feature }).waitFor();
      }
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  };
}

/** Marie's `Vos essais` (KO-1005): the overview, a group (by its title) and one of its trials (by its title). */
function clientTrials(
  at: {
    group?: string;
    trial?: string;
    theme?: "dark";
    returning?: string;
    trials?: "done" | "signed";
    signing?: boolean;
  } = {},
): DemoState {
  const trials = at.trials ? `&trials=${at.trials}` : "";
  return {
    path: `/dev/shell?who=marie&stage=recette&open=acceptance${at.theme ? `&theme=${at.theme}` : ""}${trials}`,
    ready: async (page) => {
      const window = page.getByRole("region", { name: "Vos essais", exact: true });
      await window.getByRole("heading", { level: 1, name: "Vos essais", exact: true }).waitFor();
      if (at.trials === "signed") {
        await window.getByRole("button", { name: "Voir le procès-verbal" }).click();
        await window.getByRole("heading", { level: 1, name: /^Merci Marie/ }).waitFor();
        await parkPointer(page);
        return;
      }
      if (at.trials === "done") {
        await window.getByRole("button", { name: "Signer le procès-verbal" }).waitFor();
      }
      if (at.signing) {
        await window.getByRole("button", { name: "Signer le procès-verbal" }).click();
        await page.getByRole("dialog", { name: "Signer le procès-verbal" }).waitFor();
      }
      if (at.group) {
        await window
          .getByRole("table")
          .getByRole("button", { name: new RegExp(`^${at.group}`) })
          .click();
        await window.getByRole("heading", { level: 1, name: at.group }).waitFor();
      }
      if (at.trial) {
        await window.getByRole("button", { name: new RegExp(`^${at.trial}`) }).click();
        await window.getByRole("heading", { level: 1, name: at.trial }).waitFor();
      }
      if (at.returning !== undefined) {
        await window.getByRole("button", { name: "Ça ne marche pas" }).click();
        const dialog = page.getByRole("dialog", { name: "Ça ne marche pas" });
        await dialog.getByRole("textbox").fill(at.returning);
      }
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  };
}

const DEMO_STATES_BASE: Readonly<Record<string, DemoState>> = {
  /** FinCadrageVide: the Functional window before anything is written (KO-403). */
  functionalEmpty: {
    path: "/dev/shell?open=functional",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Ce que fera le site" }).waitFor();
    },
  },
  /** FinCadrageEssentiel: the table of the groups of a written Functional spec (KO-404). */
  functionalGroups: {
    path: "/dev/shell?open=functional&spec=written",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Groupes fonctionnels" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinCadrageGroupe: a group of twelve features, its first page (KO-404). */
  functionalGroup: functionalGroup(1),
  /** FinCadrageGroupePage2: the two features of its second page (KO-404). */
  functionalGroupPage2: functionalGroup(2),
  /** FinCadrageFonctionnalite: one feature's sheet, reached from its group (KO-403, KO-404). */
  functionalFeature: {
    path: "/dev/shell?open=functional&spec=written",
    steps: async (page) => {
      await openGroup(page, "Paiement de l’acompte");
      await page.getByRole("button", { name: "F-016" }).click();
      await page.getByRole("textbox", { name: "Titre" }).waitFor();
      await parkPointer(page);
    },
    ready: async (page) => {
      await page
        .getByRole("button", { name: /^Paiement de l’acompte/ })
        .first()
        .waitFor();
    },
  },
  /** FinCadrageProposer: the propose dialog opened on the empty Functional spec (KO-405). */
  functionalPropose: {
    path: "/dev/shell?open=functional",
    steps: async (page) => {
      await page.getByRole("button", { name: "Proposer avec Koklo" }).click();
      await page.getByText("Koklo lit l’idée publiée, version 1").waitFor();
      await parkPointer(page);
    },
    ready: async (page) => {
      await page.getByRole("button", { name: "Proposer avec Koklo" }).waitFor();
    },
  },
  /** FinCadrageEcriture: Koklo writing, four groups out of six (KO-405). */
  functionalWriting: {
    path: "/dev/shell?open=functional&spec=writing",
    ready: async (page) => {
      await page.getByRole("button", { name: "Arrêter" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinCadrageEssentiel with Koklo's panel: its message and the two ways on (KO-405). */
  functionalProposed: {
    path: "/dev/shell?open=functional&spec=written",
    steps: async (page) => {
      await page.getByRole("button", { name: "Koklo", exact: true }).click();
      await page.getByRole("button", { name: "Aller plus loin" }).waitFor();
      await parkPointer(page);
    },
    ready: async (page) => {
      await page.getByRole("heading", { name: "Groupes fonctionnels" }).waitFor();
    },
  },
  /** FinCadrageSombre: the same window and Koklo's panel in the dark theme (KO-408). */
  functionalDark: {
    path: "/dev/shell?open=functional&spec=written&theme=dark",
    steps: async (page) => {
      await page.getByRole("button", { name: "Koklo", exact: true }).click();
      await page.getByRole("button", { name: "Aller plus loin" }).waitFor();
      await parkPointer(page);
    },
    ready: async (page) => {
      await page.getByRole("heading", { name: "Groupes fonctionnels" }).waitFor();
    },
  },
  /** FinCadrageRecherche: the two features found for "annul" (KO-406). */
  functionalSearch: functionalSearch("annul", "Résultats pour « annul »"),
  /** FinCadrageRechercheVide: no feature speaks of loyalty (KO-406). */
  functionalSearchNone: functionalSearch(
    "fidélité",
    "Aucune fonctionnalité ne parle de « fidélité »",
  ),
  /** FinParFonctionnelToutes: every group, all versions (KO-604). */
  functionalAllVersions: functionalVersions(async (page) => {
    await page.getByText("7 groupes · 31 fonctionnalités · toutes versions").waitFor();
  }),
  /** FinParFonctionnelV2: what v0.2.0 adds and changes (KO-604). */
  functionalNextVersion: functionalVersions(async (page) => {
    await planFilter(page, "v0.2.0");
    await page.getByText("2 groupes · 2 fonctionnalités · prévues pour v0.2.0").waitFor();
  }),
  /** FinParGroupe: a group's Version column, all versions (KO-604). */
  functionalVersionColumn: functionalVersions(async (page) => {
    await openGroup(page, "Paiement de l’acompte");
    await page.getByText("v0.3.0 · nouvelle").waitFor();
  }),
  /** FinParFicheModif: F-020 of signed v0.1.0, its change planned for v0.2.0 (KO-604). */
  functionalSignedSheet: versionedSheet("v0.1.0", "Rappels", "F-020", "Modification prévue"),
  /** FinParFicheV2: F-029 planned for v0.2.0, its select kept (KO-604). */
  functionalNextSheet: versionedSheet(
    "v0.2.0",
    "Fidélité",
    "F-029",
    "Prévue pour v0.2.0 · à cadrer",
  ),
  framingFolder: { path: "/dev/shell", steps: openFraming },
  framingFolderEnd: { path: "/dev/shell?framing=end", steps: openFraming },
  /** FinCadrageBureau: the project desktop once the framing is over (KO-407). */
  framingDone: {
    path: "/dev/shell?framing=end",
    ready: async (page) => {
      await page.getByRole("button", { name: /Soumettre v0.1.0 à Marie/ }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinCadrageFige: the Functional window, frozen for v0.1.0 (KO-407). */
  functionalFrozen: {
    path: "/dev/shell?open=functional&spec=frozen",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Le Fonctionnel est figé pour v0.1.0" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinRelecturePret: every proposal reviewed, the Functional spec ready to freeze (KO-504). */
  functionalReady: {
    path: "/dev/shell?open=functional&spec=reviewed",
    ready: async (page) => {
      await page.getByRole("button", { name: "Figer pour v0.1.0" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinCadrageEcarte: Architecture set aside from v0.1.0 (KO-407). */
  deliverableDismissed: {
    path: "/dev/shell?open=framing.architecture&framing=end",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Pas dans v0.1.0" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinRelecture: the Review's home, 20 of Koklo's 28 proposals to review (KO-501). */
  reviewHome: {
    path: "/dev/shell?open=review",
    ready: async (page) => {
      await page.getByText("20 à relire").waitFor();
      await parkPointer(page);
    },
  },
  /** FinRelectureAccueilMilieu: everything reviewed, Architecture set aside from v0.1.0 (KO-501). */
  reviewMid: {
    path: "/dev/shell?open=review&review=mid",
    ready: async (page) => {
      await page.getByText("Pas dans v0.1.0").waitFor();
      await parkPointer(page);
    },
  },
  /** FinRelectureFonctionnel: the Functional page of the Review, its groups, 8 of 28 reviewed (KO-502). */
  reviewFunctional: {
    path: "/dev/shell?open=review",
    steps: async (page) => {
      await page.getByText("20 à relire").click();
      await page.getByText("8 relues sur 28 · proposées par Koklo ce matin").waitFor();
      await page.getByRole("table", { name: "Groupes à relire" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinRelectureGroupe: Réservation d’un créneau, 5 of its 12 proposals reviewed, `Accepter les 7` (KO-502). */
  reviewGroup: {
    path: "/dev/shell?open=review",
    steps: async (page) => {
      await page.getByText("20 à relire").click();
      const groups = page.getByRole("table", { name: "Groupes à relire" });
      await groups.getByRole("button", { name: /^Réservation d’un créneau/ }).click();
      await page.getByText("1–10 sur 12").waitFor();
      await parkPointer(page);
    },
  },
  /** FinRelectureFin: everything reviewed, the green banner, 27 accepted and 1 modified (KO-502). */
  reviewEnd: {
    path: "/dev/shell?open=review&review=mid",
    steps: async (page) => {
      await page.getByText("Tout est relu", { exact: true }).click();
      await page.getByRole("button", { name: "Ouvrir le Fonctionnel" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinKokloACoteRelecture: Koklo beside the Review's Functional page, its answer and two chips (KO-505). */
  reviewKokloBeside: {
    path: "/dev/shell?open=review&review=mid&koklo=why",
    steps: async (page) => {
      await page.getByText("Tout est relu", { exact: true }).click();
      await page.getByRole("button", { name: "Ouvrir le Fonctionnel" }).waitFor();
      await page
        .getByRole("region", { name: "Relecture", exact: true })
        .getByRole("button", { name: "Mettre Koklo à côté" })
        .click();
      const panel = page.getByRole("complementary", { name: "Koklo" });
      await panel.getByRole("button", { name: "Accepter les 7" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinRelectureProposition: F-016 to review, 1 of 4 in Paiement de l’acompte, with Koklo's reason (KO-503). */
  reviewProposal: {
    path: "/dev/shell?open=review",
    steps: openPaymentProposal,
  },
  /** FinRelectureSombre: the same proposal in dark mode (KO-503). */
  reviewProposalDark: {
    path: "/dev/shell?open=review&theme=dark",
    steps: openPaymentProposal,
  },
  /** FinVersionsPrete: the framing over, v0.1.0 ready for Marie (KO-506). */
  versionsReady: {
    path: "/dev/shell?open=versions&versions=ready",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Prête pour Marie" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinVersionsSoumettre: "Soumettre à Marie" pressed, the word for her already written (KO-506). */
  versionsSubmit: {
    path: "/dev/shell?open=versions&versions=ready",
    steps: async (page) => {
      await page.getByRole("button", { name: "Soumettre à Marie" }).click();
      await page.getByRole("dialog", { name: "Soumettre v0.1.0 à Marie" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinVersionsChezMarie: v0.1.0 with Marie since 7 February, four of her six groups validated (KO-506). */
  versionsWithClient: {
    path: "/dev/shell?open=versions&versions=sent",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Chez Marie depuis le 7 févr." }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinVersionsSombre: the same, in dark mode (KO-506). */
  versionsWithClientDark: {
    path: "/dev/shell?open=versions&versions=sent&theme=dark",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Chez Marie depuis le 7 févr." }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinVersionsSignee: v0.1.0 signed by Marie on 9 February, its tag set on the repository (KO-605, KO-606). */
  versionsSigned: {
    path: "/dev/shell?open=versions&versions=signed",
    ready: async (page) => {
      const window = page.getByRole("region", { name: "Versions", exact: true });
      await window
        .getByRole("button", { name: /^v0\.1\.0/ })
        .first()
        .click();
      await page.getByRole("heading", { name: "Signée par Marie le 9 févr." }).waitFor();
      await page.getByText("spec-v0.1.0", { exact: true }).waitFor();
      // The Tickets app is on and v0.1.0 has no tickets yet (KO-901).
      await page.getByRole("button", { name: "Générer les tickets" }).waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinTicketsDecoupage: v0.1.0 signed, not broken down yet; the sidebar holds only the breakdown (KO-901), the page
   * Koklo's 14 tickets in 2 sprints, 10 a page (KO-902).
   */
  ticketsDecoupage: {
    path: "/dev/shell?open=tickets",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Découper v0.1.0 en tickets" }).waitFor();
      // On a phone the sidebar folds into a picker (KO-913).
      if (wide(page)) await page.getByRole("button", { name: /Découpage proposé/ }).waitFor();
      await page.getByRole("button", { name: "Créer les 14 tickets" }).waitFor();
      await page.getByText("1–10 sur 14").waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinTickets: v0.1.0's 14 tickets in 2 sprints, 2 agents at work (KO-901); what waits for a person (TK-110 to review,
   * TK-111 blocked, TK-112 drifting) and the sprints' table (KO-903).
   */
  ticketsSprints: {
    path: "/dev/shell?open=tickets&tickets=sprints",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Tickets de v0.1.0" }).waitFor();
      if (wide(page)) await page.getByRole("button", { name: /Agents/ }).waitFor();
      await page.getByText("Écart de 6 px avec l’écran validé").waitFor();
      await page.getByText("1–2 sur 2").waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinTicketsSprint: sprint 2 in columns, 3, 1, 1 and 2 tickets, TK-111 blocked, TK-112 drifting, agents on TK-112 and
   * TK-110 (KO-904).
   */
  ticketsSprint: ticketsSprint(),
  /** FinTicketsListe: the same sprint as a list, its seven tickets with their state chips (KO-904). */
  ticketsSprintList: ticketsSprint({ list: true }),
  /** FinTicketsSombre: sprint 2 in columns, in the dark theme (KO-904). */
  ticketsSprintDark: ticketsSprint({ theme: "dark" }),
  /**
   * FinTicketsTicket: TK-110's page on `À construire`, its three features and 9 criteria, its scenarios, when it is
   * done, screen S-06's mockup validated by Marie and Moussa with Claude Code (KO-905).
   */
  ticketsTicket: {
    path: "/dev/shell?open=tickets&tickets=ticket",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Payer l’acompte", exact: true }).waitFor();
      await page.getByText("TK-110 · Sprint 2 · Moussa et son agent").waitFor();
      await page.getByText("avec Claude Code, branché par MCP").waitFor();
      await page.locator("iframe[title='Maquette de S-06']").waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinTicketsSession: TK-110's page on `Session`, Moussa's Claude Code acting with his rights and its five steps from
   * reading the brief to the pull request (KO-906).
   */
  ticketsSession: {
    path: "/dev/shell?open=tickets&tickets=ticket",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Payer l’acompte", exact: true }).waitFor();
    },
    steps: async (page) => {
      await page.getByRole("tab", { name: "Session" }).click();
      await page.getByText("A ouvert la pull request #42 et demandé une relecture").waitFor();
      await page.getByText("Agent de Moussa · Claude Code, branché par MCP").waitFor();
      // The board draws the page at rest, not the focus the click left.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  },
  /**
   * FinTicketsPR: TK-110's page on `Pull request`, #42 opened by Moussa's agent and its five checks, the built S-06
   * 1 px off (KO-907, KO-908).
   */
  ticketsPullRequest: {
    path: "/dev/shell?open=tickets&tickets=ticket",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Payer l’acompte", exact: true }).waitFor();
    },
    steps: async (page) => {
      await page.getByRole("tab", { name: "Pull request" }).click();
      await page.getByText("#42 · Payer l’acompte (TK-110)").waitFor();
      await page.getByText("Awa ou Karim, sur GitHub").waitFor();
      // The board draws the page at rest, not the focus the click left.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  },
  /**
   * FinTicketsEcart: TK-112's page on `Pull request`, #44 blocked by the built S-04 drifting 6 px, the comparison
   * button instead of GitHub, the review after the fix (KO-908).
   */
  ticketsEcart: {
    path: "/dev/shell?open=tickets&tickets=ecart",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Choisir son créneau", exact: true }).waitFor();
    },
    steps: async (page) => {
      await page.getByRole("tab", { name: "Pull request" }).click();
      await page.getByText("#44 · Choisir son créneau (TK-112)").waitFor();
      await page.getByRole("button", { name: "Comparer avec l’écran validé" }).waitFor();
      // The board draws the page at rest, not the focus the click left.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  },
  /**
   * FinTicketsComparer: TK-112's comparison, side by side on the desktop, the capture framed red with `6 px` beside
   * `Continuer`, and the banner asking the fix of the agent (KO-908).
   */
  ticketsComparer: {
    path: "/dev/shell?open=tickets&tickets=comparer",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Comparer avec l’écran validé" }).waitFor();
      await page.getByText("Écran validé par Marie le 8 févr.").waitFor();
      await page.locator("iframe[title='Maquette validée, Ordinateur']").waitFor();
      await page.getByRole("img", { name: "Capture de l’écran construit, Ordinateur" }).waitFor();
      await page.getByRole("button", { name: "Demander la correction à l’agent" }).waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinAgents: the team's three agents, Moussa's waiting for the review of TK-110, Karim's fixing TK-112's drift and
   * Awa's paused (KO-909).
   */
  agentsList: {
    path: "/dev/shell?open=agents",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Agents", exact: true, level: 1 }).waitFor();
      await page.getByText("TK-110 · attend la relecture").waitFor();
      await page.getByText("1–3 sur 3").waitFor();
      await settledDock(page);
      await parkPointer(page);
    },
  },
  /** FinAgentsLea: the same agents seen by Léa, a Designer without agent, with what hers could do (KO-909). */
  agentsLea: {
    path: "/dev/shell?open=agents&agents=lea&who=lea",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Agents de l’équipe", level: 1 }).waitFor();
      await page.getByText("Vous n’avez pas encore branché d’agent").waitFor();
      await page.getByText("1–3 sur 3").waitFor();
      await settledDock(page);
      await parkPointer(page);
    },
  },
  /** FinAgentsFiche: Moussa's Claude Code at work on TK-110, its rights and latest actions (KO-909). */
  agentsFiche: agentSheet("fiche", "TK-110 · Rappel par SMS la veille"),
  /** FinAgentsPause: the same agent paused, with `Reprendre` (KO-909). */
  agentsPause: agentSheet(
    "pause",
    "En pause, il ne prend aucun ticket. Ses droits restent, son historique aussi.",
  ),
  /** FinAgentsSombre: Karim's Codex fixing TK-112's drift, in the dark theme (KO-909). */
  agentsSombre: agentSheet("sombre", "TK-112 · Écran Choix du créneau", "dark"),
  /** FinAgentsActions: what the team's agents did, 24 actions, the first ten (KO-911). */
  agentsActions: {
    path: "/dev/shell?open=agents&agents=actions",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Ce qu’ils ont fait", level: 1 }).waitFor();
      await page.getByText("Ouvre la pull request #42 sur TK-110").waitFor();
      await page.getByText("1–10 sur 24").waitFor();
      await parkPointer(page);
    },
  },
  /** FinAgentsDroits: what an agent may do by its person's role, and what stays human (KO-911). */
  agentsRights: {
    path: "/dev/shell?open=agents&agents=droits",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Droits", level: 1 }).waitFor();
      await page.getByText("Signer une version ou un PV").waitFor();
      await parkPointer(page);
    },
  },
  /** FinAgentsBrancher: the connect page, Claude Code chosen and its command, before the agent calls (KO-910). */
  agentsConnect: connectPage("brancher", async (page) => {
    await page.getByRole("button", { name: "C’est collé" }).waitFor();
  }),
  /** FinAgentsAutoriser: Awa's Claude Code asks from her MacBook Pro, her consent in Koklo (KO-910). */
  agentsAuthorize: connectPage("autoriser", async (page) => {
    await page.getByRole("dialog", { name: "Claude Code veut se brancher à Koklo" }).waitFor();
    await page.getByRole("button", { name: "Autoriser" }).waitFor();
    // The board draws the dialog at rest, not the focus it puts on its first button.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  }),
  /** FinAgentsBranche: the same Claude Code connected, with `Voir l’agent` (KO-910). */
  agentsConnected: connectPage("branche", async (page) => {
    await page.getByText("Claude Code est branché").waitFor();
  }),
  /** FinTicketsAgents: the Tickets app's Agents view, Moussa's and Karim's agents at work, Léa without one (KO-910). */
  ticketsAgents: {
    path: "/dev/shell?open=tickets&tickets=agents",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Agents", exact: true, level: 1 }).waitFor();
      await page.getByText("TK-112 · un contrôle bloque").waitFor();
      await page.getByText("1–3 sur 3").waitFor();
      await parkPointer(page);
    },
  },
  /** FinParToutes: v0.1.0 being built, v0.2.0 in framing, v0.3.0 to frame and one idea for later (KO-601). */
  versionsAll: {
    path: "/dev/shell?open=versions&versions=all",
    steps: openAllVersions,
  },
  /** FinParV3: v0.3.0, opened beside v0.1.0 and v0.2.0, with F-031 to frame (KO-602). */
  versionsBeside: {
    path: "/dev/shell?open=versions&versions=all",
    steps: openVersionsPage("v0.3.0", "v0.3.0", "Les éléments prévus pour v0.3.0"),
  },
  /** FinVersionsSuivante: v0.2.0 in framing, its tabs, F-029 new and F-020 modified (KO-602). */
  versionsNext: {
    path: "/dev/shell?open=versions&versions=all",
    steps: openVersionsPage("v0.2.0", "v0.2.0", "Les éléments prévus pour v0.2.0"),
  },
  /** FinParPlusTard: "Plus tard", Marie's F-032 without a version (KO-602). */
  versionsLater: {
    path: "/dev/shell?open=versions&versions=all",
    steps: openVersionsPage("Plus tard", "Plus tard", "Les éléments sans version"),
  },
  /** FinParNouvelle: "Nouvelle version" pressed, Koklo proposing v0.4.0 (KO-601). */
  versionsNew: {
    path: "/dev/shell?open=versions&versions=all",
    steps: async (page) => {
      await openAllVersions(page);
      await page.getByRole("button", { name: "Nouvelle version" }).click();
      const dialog = page.getByRole("dialog", { name: "Nouvelle version" });
      await dialog.waitFor();
      // The board draws the number at rest, not its focus ring.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  },
  /** FinParMenu: the badge's menu open over the desktop that follows v0.1.0, being built (KO-603). */
  versionsMenu: {
    path: "/dev/shell?versions=desk",
    steps: openVersionMenu("v0.1.0 · en construction"),
  },
  /**
   * FinBureauRecette: the project's desktop at the acceptance (KO-1012): the project card on campaign R-1, what waits for
   * the team's decision in it, the tiles' lines.
   */
  acceptanceDesk: {
    path: "/dev/shell?versions=recette&acceptance=open",
    ready: async (page) => {
      await page.getByText("vérifications passées sur 96").waitFor();
      await page.getByText("Classer la demande de Marie").waitFor();
      await page.getByText("90 sur 96 passés", { exact: true }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinParBureauV2: v0.2.0 picked in the badge's menu, the desktop follows it (KO-603). */
  versionsDeskNext: {
    path: "/dev/shell?versions=desk",
    steps: async (page) => {
      await openVersionMenu("v0.1.0 · en construction")(page);
      await page.getByRole("menuitemradio", { name: /^v0\.2\.0/ }).click();
      await page.getByText("éléments à cadrer", { exact: true }).waitFor();
      await page.getByText("Cadrer les 2 éléments de v0.2.0").waitFor();
      // The board draws the badge at rest, not the focus it gets back once the menu closes.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  },
  /** FinParSombre: the badge's menu over the desktop that follows v0.2.0, in the dark theme (KO-603). */
  versionsMenuDark: {
    path: "/dev/shell?versions=desk&follow=0.2.0&theme=dark",
    steps: openVersionMenu("v0.2.0 · en cadrage"),
  },
  /** FinChangements: v0.2.0's changes since v0.1.0, live, the desktop following v0.2.0 (KO-607). */
  /** FinDesign: the Design app's overview, its system and list validated by Marie, 3 screens on 14 (KO-701). */
  designOverview: {
    path: "/dev/shell?open=design",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Comment se fait le Design" }).waitFor();
      await parkPointer(page);
    },
  },
  /** The Design before anything is proposed: one sentence, the button, the client's logo (KO-701; no board). */
  designEmpty: {
    path: "/dev/shell?open=design&design=empty",
    ready: async (page) => {
      await page.getByRole("button", { name: "Demander à Koklo de proposer" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinDesignProposition: the design system Koklo has just proposed, to review (KO-702). */
  designProposition: {
    path: "/dev/shell?open=design&design=proposed",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Design system proposé par Koklo" }).waitFor();
      await page.locator('[data-fonts="ready"]').waitFor();
      await parkPointer(page);
    },
  },
  /** FinDesignPropositionAcceptee: the system accepted by Léa, to send to Marie (KO-703). */
  designPropositionAcceptee: {
    path: "/dev/shell?open=design&design=accepted",
    ready: async (page) => {
      await page.getByRole("button", { name: "Envoyer à Marie" }).waitFor();
      await page.locator('[data-fonts="ready"]').waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinDesignCharte: the charte Marie validated, its components drawn from the tokens (KO-704). It waits for the
   * system's own fonts (Fraunces, Inter), served by the app, so the samples never capture a fallback.
   */
  designCharte: {
    path: "/dev/shell?open=design&design=validated",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Charte de Salon Lumière" }).waitFor();
      await page.locator('[data-fonts="ready"]').waitFor();
      await parkPointer(page);
    },
  },
  /** FinDesignModifier: `Modifier la charte` on the validated charte, Prune selected in the inspector (KO-705). */
  designModifier: {
    path: "/dev/shell?open=design&design=edit",
    steps: editCharte(/^Prune/),
  },
  /** FinDesignModifierComposant: the same page, the primary button selected (KO-705). */
  designModifierComposant: {
    path: "/dev/shell?open=design&design=edit",
    steps: editCharte(/^Bouton principal$/),
  },
  /** FinDesignModifierTypo: the same page in the dark theme, the titles' typeface selected (KO-705). */
  designModifierTypo: {
    path: "/dev/shell?open=design&design=edit&theme=dark",
    steps: editCharte(/^Choisissez un créneau/),
  },
  /** FinDesignSupports: the Supports page, phone first, desktop then, the tablet not for v0.1.0 (KO-706). */
  designSupports: {
    path: "/dev/shell?open=design&design=supports",
    ready: async (page) => {
      await page.getByRole("table", { name: "Supports des écrans" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinDesignListe: the list of screens Koklo proposed, "Compte cliente" set aside by Léa, to validate (KO-707). */
  designListe: {
    path: "/dev/shell?open=design&design=list",
    ready: async (page) => {
      await page.getByRole("table", { name: "Écrans proposés" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinDesignEcrans: the journeys of v0.1.0 with their counts, once the list is validated (KO-708). */
  designEcrans: {
    path: "/dev/shell?open=design&design=screens",
    ready: async (page) => {
      await page.getByRole("table", { name: "Parcours et leurs écrans" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinDesignParcours: the screens of Réserver, from validated by Marie to drawn (KO-708). */
  designParcours: {
    path: "/dev/shell?open=design&design=journey",
    ready: async (page) => {
      await page.getByRole("table", { name: "Écrans du parcours Réserver" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinDesignV2: the journey P-apres for v0.2.0, S-14 changed and S-15 new, v0.1.0 being built (KO-708). */
  designV2: {
    path: "/dev/shell?open=design&design=v2&spec=versions",
    ready: async (page) => {
      await page.getByText("v0.2.0 · nouvel écran").waitFor();
      await parkPointer(page);
    },
  },
  /** FinDesignFiche: S-04's sheet, what the coding agent receives, its mockup drawn on the phone (KO-709, KO-810). */
  designFiche: {
    path: "/dev/shell?open=design&design=sheet",
    ready: async (page) => {
      await page.getByRole("table", { name: "Ce que l’agent de code reçoit pour S-04" }).waitFor();
      await framedPage(page, "Maquette de S-04 sur téléphone", "main");
      await parkPointer(page);
    },
  },
  /**
   * FinDesignFige: the overview once the Design is frozen for v0.1.0 on 6 Feb., its 14 screens validated by Marie,
   * v0.1.0 being built (KO-711).
   */
  designFige: {
    path: "/dev/shell?open=design&design=frozen&spec=versions",
    ready: async (page) => {
      await page.getByRole("note", { name: "Design figé" }).waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinMaquettesADessiner: the Mockups app on S-06, the first screen to draw of the 14 in 3 journeys, the empty phone
   * frame and the pane's tabs (KO-801); the Agent tab's brief, Léa's agent token and the buttons (KO-804).
   */
  mockupsADessiner: {
    path: "/dev/shell?open=mockups",
    ready: async (page) => {
      await page.getByRole("region", { name: "Maquette de S-06 sur Téléphone" }).waitFor();
      await page.getByText("validée par Marie le 3 févr.").waitFor();
      await page.getByRole("button", { name: "Lancer le dessin" }).waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinMaquettesEnCours: Claude Code draws S-05 on Léa's machine (KO-804): the steps it reported, nothing to do, the push
   * command, and the phone's frame with a skeleton while nothing is pushed.
   */
  mockupsEnCours: {
    path: "/dev/shell?open=mockups&mockups=drawing",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Claude Code dessine" }).waitFor();
      await page.getByTitle("L’agent dessine S-05…").waitFor();
      await parkPointer(page);
    },
  },
  /** The agent stopped answering: no step for 42 minutes, "Relancer" and "Abandonner" (KO-804; no board). */
  mockupsSilencieux: {
    path: "/dev/shell?open=mockups&mockups=silent",
    ready: async (page) => {
      await page.getByRole("heading", { name: "L’agent ne répond plus" }).waitFor();
      await parkPointer(page);
    },
  },
  /** No agent token: the select says "Aucun agent branché" and how to make one (KO-804; no board). */
  mockupsSansAgent: {
    path: "/dev/shell?open=mockups&mockups=noagent",
    ready: async (page) => {
      await page.getByText("Aucun agent branché").waitFor();
      await parkPointer(page);
    },
  },
  /**
   * Koklo draws S-06 at Awa's request (KO-805, no board of its own: board FinMaquettesEnCours' card with Koklo as the
   * drawer): its mark, "Koklo dessine", the steps it reported, nothing to push, the chip "Koklo dessine".
   */
  mockupsKokloDessine: {
    path: "/dev/shell?open=mockups&mockups=koklo",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Koklo dessine" }).waitFor();
      await page.getByTitle("Koklo dessine S-06…").waitFor();
      await parkPointer(page);
    },
  },
  /** `Dessiner avec Koklo` without an AI key (KO-805, no board): why, and the Settings; the screen as it was. */
  mockupsSansCle: {
    path: "/dev/shell?open=mockups&mockups=nokey",
    ready: async (page) => {
      await page.getByRole("button", { name: "Dessiner avec Koklo" }).click();
      await page.getByRole("button", { name: "Ajouter une clé dans les Réglages" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinMaquettes: S-05 drawn by Claude Code, on the phone, in its sandboxed frame (KO-802). */
  mockupsRelire: {
    path: "/dev/shell?open=mockups&mockups=drawn",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await checkMeasured(page);
      await parkPointer(page);
    },
  },
  /** FinMaquettesOrdinateur: the same S-05 on the desktop, in the browser frame with the site's address (KO-802). */
  mockupsOrdinateur: {
    path: "/dev/shell?open=mockups&mockups=drawn",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await page.getByRole("radio", { name: "Ordinateur" }).click();
      await mockupDrawn(page, "Ordinateur");
      await checkMeasured(page);
      await parkPointer(page);
    },
  },
  /**
   * Koklo's check warning (KO-803, no board): a red outside the charte, a criterion without its element and the title
   * cut on the phone, the cut title outlined on the canvas while its line is hovered.
   */
  mockupsAlertes: {
    path: "/dev/shell?open=mockups&mockups=faults",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await checkMeasured(page);
      await page.locator('[data-check="layout"]').hover();
      await page.locator("[data-outline]").first().waitFor();
    },
  },
  /** A revision saved before Koklo checked mockups (KO-803, no board): the card says so, the layout is still measured. */
  mockupsSansControle: {
    path: "/dev/shell?open=mockups&mockups=unchecked",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await checkMeasured(page);
      await parkPointer(page);
    },
  },
  /** S-05 drawn on the phone only: the desktop says it is not drawn yet (KO-802; no board). */
  mockupsUnSupport: {
    path: "/dev/shell?open=mockups&mockups=phoneonly",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await page.getByRole("radio", { name: "Ordinateur" }).click();
      await page.getByText("Pas encore dessiné sur ordinateur").waitFor();
      await parkPointer(page);
    },
  },
  /**
   * `Jouer` on S-05 (KO-806, no board): a press on `Continuer vers le paiement` follows its `data-goto` to S-06, not
   * drawn yet, whose placeholder shows while the journey plays (`Quitter` in the bar).
   */
  mockupsJouer: {
    path: "/dev/shell?open=mockups&mockups=drawn",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await checkMeasured(page);
      await page.getByRole("button", { name: "Jouer" }).click();
      await page.getByRole("button", { name: "Continuer vers le paiement : ouvrir S-06" }).click();
      await page.getByRole("region", { name: "Maquette de S-06 sur Téléphone" }).waitFor();
      await page.getByRole("button", { name: "Quitter" }).waitFor();
      await parkPointer(page);
    },
  },
  /** Sending S-05 drawn on the phone only is refused: Marie validates on the desktop too (KO-806, no board). */
  mockupsRefus: {
    path: "/dev/shell?open=mockups&mockups=phoneonly",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await page.getByRole("button", { name: "Valider, envoyer à Marie" }).click();
      await page
        .getByRole("alert")
        .filter({ hasText: "pas encore dessiné sur l’ordinateur" })
        .waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinMaquettesRetouche: the Retouche tab on S-05, `Continuer vers le paiement` selected on the phone (KO-807): its
   * name, its text, its component, its margin above, then the retouch described to the agent.
   */
  mockupsRetouche: {
    path: "/dev/shell?open=mockups&mockups=drawn",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await checkMeasured(page);
      await page.getByRole("tab", { name: "Retouche" }).click();
      await page
        .getByRole("button", { name: "Sélectionner Bouton « Continuer vers le paiement »" })
        .click();
      await page.locator("[data-selected]").waitFor();
      await page.getByRole("option", { name: "Bouton principal" }).waitFor({ state: "attached" });
      await parkPointer(page);
    },
  },
  /** The Retouche tab with nothing selected (KO-807, no board): `Touchez un élément de la maquette`. */
  mockupsRetoucheRien: {
    path: "/dev/shell?open=mockups&mockups=drawn",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await checkMeasured(page);
      await page.getByRole("tab", { name: "Retouche" }).click();
      await page.getByText("Touchez un élément de la maquette.").waitFor();
      await parkPointer(page);
    },
  },
  /** The SMS reminder, drawn on the phone only, selected (KO-807, no board): the retouch changes the phone only. */
  mockupsRetoucheUnSupport: {
    path: "/dev/shell?open=mockups&mockups=drawn",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await checkMeasured(page);
      await page.getByRole("tab", { name: "Retouche" }).click();
      await page
        .getByRole("button", { name: "Sélectionner Texte « Me rappeler par SMS la veille »" })
        .click();
      await page.getByText("Seulement sur téléphone").waitFor();
      await parkPointer(page);
    },
  },
  /** Marie's change request on S-05, back to review, in the Avis tab (KO-808, no board: KO-809 draws the tab). */
  mockupsDemande: {
    path: "/dev/shell?open=mockups&mockups=asked",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await checkMeasured(page);
      await page.getByRole("tab", { name: "Avis" }).click();
      await page.getByRole("list", { name: "Les changements demandés" }).waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinMaquettesAvis: the Avis tab on S-04, with Marie (KO-809): her word pinned yesterday on `Continuer`, pin 1 on the
   * canvas, Léa's answer this morning, `Répondre` and the note.
   */
  mockupsAvis: {
    path: "/dev/shell?open=mockups&mockups=avis",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone", "S-04");
      await page.getByRole("tab", { name: "Avis" }).click();
      await page.locator('[data-pin="1"]').waitFor();
      await page.getByPlaceholder("Répondre").waitFor();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  },
  /**
   * Several words on S-04 (KO-809, no board): pin 3 pressed (a point), a resolved one greyed, one on the computer, and
   * one left on version 2, `Sur une version précédente`.
   */
  mockupsAvisPlusieurs: {
    path: "/dev/shell?open=mockups&mockups=avismany",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone", "S-04");
      await page.getByRole("tab", { name: "Avis" }).click();
      await page.locator('[data-pin="3"]').click();
      await page.getByRole("heading", { name: "Sur une version précédente" }).waitFor();
      await parkPointer(page);
    },
  },
  /** A retouch by hand refused: the mockup changed in the meantime (KO-807, no board). */
  mockupsRetoucheErreur: {
    path: "/dev/shell?open=mockups&mockups=retouchfail",
    ready: async (page) => {
      await mockupDrawn(page, "Téléphone");
      await checkMeasured(page);
      await page.getByRole("tab", { name: "Retouche" }).click();
      await page
        .getByRole("button", { name: "Sélectionner Bouton « Continuer vers le paiement »" })
        .click();
      await page.getByLabel("Texte", { exact: true }).fill("Payer l’acompte");
      await page.getByRole("button", { name: "Enregistrer la retouche" }).click();
      await page.getByRole("alert").filter({ hasText: "La maquette a changé" }).waitFor();
      await parkPointer(page);
    },
  },
  /** The Mockups app before the team validated the list of screens (KO-801; no board). */
  mockupsNoList: {
    path: "/dev/shell?open=mockups&mockups=nolist",
    ready: async (page) => {
      await page.getByText("La liste des écrans n’est pas encore validée.").waitFor();
      await parkPointer(page);
    },
  },
  versionsChanges: {
    path: "/dev/shell?open=versions&versions=changes&follow=0.2.0",
    steps: openChanges(),
  },
  /** FinChangementsF020: F-020's before/after, C2 struck and rewritten, asked for by Marie (KO-607). */
  versionsChange: {
    path: "/dev/shell?open=versions&versions=changes&follow=0.2.0",
    steps: openChanges("F-020"),
  },
  /** FinChangementsS11: S-11's mockup before and after, side by side, the SMS now opening on her first name (KO-810). */
  versionsChangeS11: {
    path: "/dev/shell?open=versions&versions=changes&follow=0.2.0",
    steps: openChanges("S-11", true),
  },
  /** FinChangementsSombre: the same before/after in the dark theme (KO-607). */
  versionsChangeDark: {
    path: "/dev/shell?open=versions&versions=changes&follow=0.2.0&theme=dark",
    steps: openChanges("F-020"),
  },
  /** FinConnexion and its states: the address typed, the link sent, the email, expired, GitHub's three states. */
  signin: signIn("idle"),
  "signin-sent": signIn("sent"),
  "signin-email": signIn("email"),
  "signin-expired": signIn("expired"),
  "signin-redirect": signIn("redirect"),
  "signin-cancelled": signIn("cancelled"),
  "signin-error": signIn("error"),
  "signin-dark": signIn("idle", "&blank=1"),
  /** FinConnexionBienvenue and FinConnexionRetour, light and dark. */
  welcome: welcome("first"),
  "welcome-back": welcome("back"),
  /** FinMiseEnRouteLangue, FinMiseEnRouteFuseau (the search open on "lom"), FinInvitationLangue, FinMarieLangue. */
  "language-step": languageStep("owner"),
  "language-step-search": languageStep("search"),
  "language-step-member": languageStep("member"),
  "language-step-client": languageStep("client"),
  /** FinInvitationEmail and FinInvitation (to play, which starts on the mail), FinInvitationAccepter and FinInvitationSombre, FinInvitationArrivee, FinInvitationExpiree. */
  "invitation-email": invitation("email"),
  "invitation-open": invitation("open"),
  "invitation-arrival": invitation("arrival"),
  "invitation-expired": invitation("expired"),
  "invitation-dark": invitation("open"),
  /** FinMarieEmail and FinMarieInvitation (to play, which starts on the mail), FinMarieCode and FinMarieCodeSombre, FinMarieCodeFaux (KO-305). */
  "client-email": invitation("client-email"),
  "client-code": invitation("client-code"),
  "client-code-wrong": invitation("client-wrong"),
  /** FinMarieArrivee: where she lands after the code (KO-306), on the way to her desktop. */
  "client-arrival": invitation("client-arrival"),
  /**
   * FinMarieIdeeBureau: the client's desktop at the stage of her idea (KO-306): her project and its six steps, what waits
   * for her, her four apps. `?stage=` shows the stages after it (FinMarieValidation, FinMarieConstruction…).
   */
  "client-desktop": {
    path: "/dev/shell?who=marie&stage=idee",
    ready: async (page) => {
      await page.getByRole("list", { name: "Apps" }).getByRole("button").nth(3).waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinMarieEssais: her desktop while she plays (KO-1012): 7 trials of 12, the trials left and the report to sign not yet
   * possible, the test version's card and the tiles' lines.
   */
  "client-desktop-trials": {
    path: "/dev/shell?who=marie&stage=recette",
    ready: async (page) => {
      await page.getByText("Faire 5 essais sur la version de test").waitFor();
      await page.getByText("7 sur 12", { exact: true }).waitFor();
      await page.getByText("Après vos essais", { exact: true }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinMarieIdeeSombre: the same desktop in the dark theme, with the idea's line in what waits for her (KO-307). */
  "client-desktop-dark": {
    path: "/dev/shell?who=marie&stage=idee&theme=dark",
    ready: async (page) => {
      await page.getByRole("list", { name: "Apps" }).getByRole("button").nth(3).waitFor();
      await parkPointer(page);
    },
  },
  /** FinMarieIdee: the client view on the second page, read-only, with her comment and the team's answer (KO-307). */
  "client-idea": {
    path: "/dev/shell?who=marie&stage=idee&open=idea",
    ready: async (page) => {
      await page.getByRole("button", { name: /^Pour qui\b/ }).click();
      await page.getByRole("heading", { level: 1, name: "Pour qui" }).waitFor();
      await page.getByRole("region", { name: "Commentaires" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinMarieIdeeKoklo: Marie asks Koklo to explain a word on the idea's page, in the side panel (KO-308). */
  "client-koklo": {
    path: "/dev/shell?who=marie&stage=idee&open=idea&koklo=idea",
    ready: async (page) => {
      await page.getByRole("heading", { level: 1, name: "Le besoin" }).waitFor();
      await dock(page).getByRole("button", { name: "Koklo", exact: true }).click();
      const panel = page.getByRole("complementary", { name: "Koklo" });
      await panel.getByText(/^Un acompte, c’est une petite somme/).waitFor();
      await parkPointer(page);
    },
  },
  /** FinMarieKokloPetite: her small Koklo window over her desktop while the project is being built (KO-308). */
  "client-koklo-small": {
    path: "/dev/shell?who=marie&stage=construction&koklo=progress",
    ready: async (page) => {
      await dock(page).getByRole("button", { name: "Koklo", exact: true }).click();
      const panel = page.getByRole("complementary", { name: "Koklo" });
      await panel.getByRole("button", { name: "Petite fenêtre" }).click();
      await panel.getByText(/^C’est l’écran où vos clientes/).waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinMarieValider and FinMarieValiderSombre: "Votre projet" at her validation, open on what her site will do: six
   * groups of v0.1.0, four validated, one left (KO-507).
   */
  /** FinDonnees: the Data's diagram, 6 tables in 4 domains and their links (KO-1304). */
  dataDiagramme: deliverable("data", "/diagram", "Vue d’ensemble", {
    shows: (window) => window.getByRole("button", { name: /^rendez_vous / }).waitFor(),
  }),
  /** FinDonneesTables: the tables by domain (KO-1303, KO-1304). */
  dataTables: deliverable("data", "/tables", "Tables", { shows: rowsDrawn }),
  /** FinDonneesGroupe: the domain Réservations and its three tables. */
  dataGroupe: deliverable("data", "/tables/reservations", "Réservations", { shows: rowsDrawn }),
  /** FinDonneesTable: the sheet of `rendez_vous`, its fields. */
  dataTable: deliverable("data", "/tables/reservations/rendez_vous", "Rendez-vous", {
    shows: rowsDrawn,
  }),
  /** FinDonneesYaml: `rendez_vous` as the file the commit writes. */
  dataYaml: deliverable("data", "/tables/reservations/rendez_vous?view=yaml", "Rendez-vous", {
    shows: (window) => window.locator("pre").first().waitFor(),
  }),
  /** FinLivrablesSombre: the sheet of `rendez_vous` in the dark theme (KO-1312). */
  dataTableSombre: deliverable("data", "/tables/reservations/rendez_vous", "Rendez-vous", {
    theme: "dark",
    shows: rowsDrawn,
  }),
  /** The Data's sample sets and the client's summary, for the dark check (no board). */
  dataJeux: deliverable("data", "/samples", "Jeux d’exemple", { shows: rowsDrawn }),
  dataResume: deliverable("data", "/summary", "Résumé pour le client"),
  /** FinTechnique: the stack by role (KO-1308). */
  technicalStack: deliverable("technical", "/stack", "Stack", { shows: rowsDrawn }),
  /** FinTechniqueApi: the API's zone Créneaux (KO-1309). */
  technicalApi: deliverable("technical", "/api/creneaux", "Créneaux", { shows: rowsDrawn }),
  /** FinTechniqueOperation: `rdv.create`'s sheet, then its generated contract (KO-1309). */
  technicalOperation: deliverable("technical", "/api/creneaux/rdv.create", "Réserver un créneau", {
    shows: (window) => window.locator("pre").first().waitFor(),
  }),
  /** FinTechniqueEnv: the three environments (KO-1308). */
  technicalEnv: deliverable("technical", "/environments", "Environnements", { shows: rowsDrawn }),
  /** The requirements and an open choice, for the dark check (no board). */
  technicalExigences: deliverable("technical", "/requirements", "Exigences", { shows: rowsDrawn }),
  technicalSms: deliverable("technical", "/stack/externes/sms", "SMS", {
    shows: (window) => window.getByRole("definition").first().waitFor(),
  }),
  /** The Architecture (KO-1310): the schema, a list, a decision and a flow (boards DaArchi*), for the dark and phone checks. */
  architectureSchema: deliverable("architecture", "/schema", "Schéma", {
    shows: (window) => window.getByRole("button", { name: /^API\W+Service$/ }).waitFor(),
  }),
  architectureComposants: deliverable("architecture", "/components", "Composants", {
    shows: rowsDrawn,
  }),
  architectureDecision: deliverable(
    "architecture",
    "/decisions/-/ADR-001",
    "Une seule API typée pour le site et l’espace du salon",
  ),
  architectureFlux: deliverable("architecture", "/flows/-/reserver", "Réserver un créneau"),
  /** FinMarieDonnees: her Data, in plain words (KO-1307); the dark twin for the dark check. */
  "client-data": clientDeliverable("Vos données"),
  "client-data-dark": clientDeliverable("Vos données", { theme: "dark" }),
  /** FinMarieTechnique: her Technical, in plain words (KO-1308). */
  "client-technical": clientDeliverable("La technique"),
  "client-technical-dark": clientDeliverable("La technique", { theme: "dark" }),
  "client-architecture": clientDeliverable("L’architecture"),
  /** FinMarieEcrans: `Les écrans` in "Votre projet", by journey (KO-710); dark for the sprint's dark check. */
  "client-screens": clientScreens(),
  "client-screens-dark": clientScreens("dark"),
  /** FinMarieEcran: S-04 waiting for her, on the phone and the computer, her answer's buttons (KO-808). */
  "client-screen": clientScreen(),
  /** FinMarieEcranValide: S-04 she validated on 6 February, on the computer and the phone (KO-808). */
  "client-screen-validated": clientScreen({ validated: true }),
  /** FinMarieEcranSombre: S-04 waiting for her, in the dark theme (KO-808). */
  "client-screen-dark": clientScreen({ theme: "dark" }),
  /** S-04, `Continuer` touched: "Votre mot" open beside it, her word typed (KO-809, no board of its own). */
  "client-screen-pinning": clientScreen({ pinning: true }),
  "client-screen-pinning-dark": clientScreen({ pinning: true, theme: "dark" }),
  /** S-04 with her word pinned on `Continuer` and Léa's answer under it (KO-809, no board of its own). */
  "client-screen-words": clientScreen({ words: true }),
  "client-screen-words-dark": clientScreen({ words: true, theme: "dark" }),
  /** FinMarieAvancement and FinMarieAvancementSombre: her Avancement's overview (KO-912). */
  "client-progress": clientProgress(),
  "client-progress-dark": clientProgress({ theme: "dark" }),
  /** FinMarieAvancementGroupe: the Réservation's twelve features, ten a page (KO-912). */
  "client-progress-group": clientProgress({ group: "Réservation d’un créneau" }),
  /** FinMarieAvancementFonctionnalite: `Choisir un créneau`, being built, and what must work (KO-912). */
  "client-progress-feature": clientProgress({
    group: "Réservation d’un créneau",
    feature: "Choisir un créneau",
  }),
  /** FinMarieEssaisAccueil and FinMarieEssaisSombre: her trials on the test version, 7 done out of 12 (KO-1005). */
  "client-trials": clientTrials(),
  "client-trials-dark": clientTrials({ theme: "dark" }),
  /** FinMarieEssaisGroupe: the deposit's two trials, her idea sent on the first (KO-1005). */
  "client-trials-group": clientTrials({ group: "Paiement de l’acompte" }),
  /** FinMarieEssai: `Annuler et être remboursée`, its steps and what should happen (KO-1005). */
  "client-trial": clientTrials({
    group: "Paiement de l’acompte",
    trial: "Annuler et être remboursée",
  }),
  /** FinMarieEssaiReponse: her words on `Recevoir le rappel la veille` and the team's answer (KO-1006). */
  "client-trial-answer": clientTrials({ group: "Rappels", trial: "Recevoir le rappel la veille" }),
  /** FinMarieEssaiRetour: `Ça ne marche pas` open on the same trial, her words typed (KO-1006). */
  "client-trial-return": clientTrials({
    group: "Rappels",
    trial: "Recevoir le rappel la veille",
    returning: "Le rappel est arrivé à 17 h, pas à 18 h.",
  }),
  /** FinMarieEssaisFaits: her twelve trials played, the report sent for her signature (KO-1010). */
  "client-trials-done": clientTrials({ trials: "done" }),
  /** FinMariePVSigner: her dialog to sign the acceptance report (KO-1010). */
  "client-report-sign": clientTrials({ trials: "done", signing: true }),
  /** FinMariePVSigne: her thanks once she signed (KO-1010). */
  "client-report-signed": clientTrials({ trials: "signed" }),
  "client-spec": clientSpec(),
  "client-spec-dark": clientSpec({ theme: "dark" }),
  /** FinMarieValiderGroupe: the group left to validate, with its features and the buttons to answer (KO-507). */
  "client-spec-group": clientSpec({ group: "Agenda du salon" }),
  /** FinMarieGroupeListe: a group she validated, its features and the day she did (KO-507). */
  "client-spec-validated": clientSpec({ group: "Paiement de l’acompte" }),
  /** FinMarieFonctionnalite: a feature of that group and what must work (KO-507). */
  "client-spec-feature": clientSpec({
    group: "Paiement de l’acompte",
    feature: "Payer un acompte",
  }),
  /** FinMarieChangement: "Demander un changement" on the Agenda, her words typed (KO-508). */
  "client-spec-change": clientSpec({
    group: "Agenda du salon",
    asking:
      "Les gérantes doivent pouvoir bloquer une demi-journée, pas seulement une journée entière.",
  }),
  /** FinMarieReponse: the Rappels, her request and Awa's answer, what comes in the next version (KO-508). */
  "client-spec-answer": clientSpec({ group: "Rappels" }),
  /** FinMarieToutValide: every group validated, Marie may sign v0.1.0 (KO-605). */
  "client-spec-sign-ready": clientSpec({ signable: true }),
  /** FinMarieSigner: the signing dialog, her box ticked (KO-605). */
  "client-spec-signing": clientSpec({ signable: true, signing: true }),
  /**
   * FinParMarieSombre: v0.1.0 signed, a group she validated with what is in this version and what is planned later, in
   * the dark theme (KO-609).
   */
  "client-spec-later-dark": clientSpec({
    theme: "dark",
    signed: true,
    group: "Paiement de l’acompte",
  }),
  /** FinMarieCeQuiChange and FinMarieCeQuiChangeSombre: what changes in v0.2.0, two changes waiting (KO-608). */
  "client-changes": clientChanges(),
  "client-changes-dark": clientChanges("dark"),
  /** FinMarieCeQuiChangeBureau: her desktop while v0.2.0 waits for her, its changes in what waits (KO-608). */
  "client-changes-desktop": {
    path: "/dev/shell?who=marie&stage=validation&spec=next",
    ready: async (page) => {
      await page.getByRole("list", { name: "Apps" }).getByRole("button").nth(3).waitFor();
      await page.getByText("Ce qui change dans la prochaine version").waitFor();
      await parkPointer(page);
    },
  },
  /** FinIdeeCommentaire: the team's Idea window on the second page, with Marie's comment to answer (KO-307). */
  "idea-comment": {
    path: "/dev/shell?open=idea&stage=idee",
    ready: async (page) => {
      await page.getByRole("button", { name: /^Pour qui\b/ }).click();
      await page.getByRole("heading", { level: 1, name: "Pour qui" }).waitFor();
      await page.getByRole("region", { name: "Commentaires" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinMiseEnRouteOrganisation, FinMiseEnRouteAdresse. */
  "organization-step": organizationStep("free"),
  "organization-taken": organizationStep("taken"),
  /** FinMiseEnRouteIA, FinMiseEnRouteCleRefusee, FinMiseEnRouteCleOK, FinMiseEnRoutePrete, FinMiseEnRouteSombre. */
  "ai-key-step": aiKeyStep("idle"),
  "ai-key-refused": aiKeyStep("refused"),
  "ai-key-saved": aiKeyStep("saved"),
  "ai-key-ready": aiKeyStep("ready"),
  /**
   * "Propose with Koklo" (KO-208): the shared dialog on `/dev/propose`, before the run and after it (the run answers with
   * a fixed proposal, no API). FinIdeeProposition, FinCadrageProposer, and the proposal card of FinComposants.
   */
  "propose-dialog": proposeDialog(false),
  "propose-result": proposeDialog(true),
  /** The project desktop, page 1, team member, light. */
  desktop: { path: "/dev/shell" },
  "desktop-dark": { path: "/dev/shell?theme=dark" },
  "desktop-page-2": {
    path: "/dev/shell",
    steps: async (page) => {
      await page.getByRole("tablist", { name: "Pages du bureau" }).getByRole("tab").nth(1).click();
      await parkPointer(page);
    },
  },
  /** The organization's desktop (KO-105): FinOrgPremierJour, FinOrg, FinOrgActions, FinOrgNotifications, FinOrgSombre. */
  "org-first-day": { path: "/dev/shell?view=org&day=first" },
  org: { path: "/dev/shell?view=org" },
  "org-actions": {
    path: "/dev/shell?view=org",
    steps: async (page) => {
      await page.getByRole("button", { name: "Awa Diallo, actions rapides" }).click();
      await page.getByRole("dialog", { name: "Actions rapides" }).waitFor();
      await parkPointer(page);
    },
  },
  "org-notifications": {
    path: "/dev/shell?view=org",
    steps: async (page) => {
      await page.getByRole("button", { name: /^Notifications/ }).click();
      await page.getByRole("dialog", { name: "Notifications" }).waitFor();
      await parkPointer(page);
    },
  },
  /** FinArriveeLea: the first desktop of a Designer who has just joined (KO-303). */
  "org-lea": { path: "/dev/shell?view=org&who=lea" },
  "org-dark": { path: "/dev/shell?view=org&theme=dark" },
  /** The new project window (KO-106): FinProjetNouveau, FinProjetCreation, FinProjetPret. */
  "new-project-form": {
    ready: (page) => page.getByRole("dialog").waitFor(),
    path: "/dev/shell?view=org&day=first&np=form",
    steps: async (page) => {
      const window = page.getByRole("dialog", { name: "Nouveau projet" });
      await window.getByLabel("Nom du projet").fill("Portail de réservation");
      await window
        .getByLabel(/L’idée en une phrase/)
        .fill(
          "Un portail où les clientes du Salon Lumière réservent un créneau et paient un acompte en ligne.",
        );
      await window.getByLabel(/^Le client/).fill("Marie Lefèvre");
      await window.getByLabel("E-mail du client").fill("marie@salon-lumiere.fr");
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  },
  "new-project-making": {
    ready: (page) => page.getByRole("dialog").waitFor(),
    path: "/dev/shell?view=org&day=first&np=making",
    steps: async (page) => {
      await page.getByRole("list", { name: "Étapes de la création" }).waitFor();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  },
  "new-project-ready": {
    ready: (page) => page.getByRole("dialog").waitFor(),
    path: "/dev/shell?view=org&day=first&np=ready",
    steps: async (page) => {
      await page.getByRole("button", { name: "Ouvrir le projet" }).waitFor();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  },
  /** Project info, Personnes (KO-106): FinProjetSansClient, FinProjetSombre (a client who has joined, dark). */
  "project-people": {
    path: "/dev/shell?open=project-info",
    steps: openPeople,
  },
  /** FinProjetPersonnes: the client's code is sent (KO-107). */
  "project-people-sent": {
    path: "/dev/shell?open=project-info&people=sent",
    steps: openPeople,
  },
  /** FinProjetInviterClient: the window that invites a client, over the People page (KO-304). */
  "project-invite-client": {
    path: "/dev/shell?open=project-info",
    steps: async (page) => {
      await openPeople(page);
      await page.getByRole("button", { name: "Inviter un client" }).click();
      const window = page.getByRole("dialog", { name: "Inviter un client" });
      await window.getByLabel("Nom").fill("Marie Lefèvre");
      await window.getByLabel("E-mail").fill("marie@salon-lumiere.fr");
      await window.getByLabel("Entreprise").fill("Salon Lumière");
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await parkPointer(page);
    },
  },
  "project-people-dark": {
    path: "/dev/shell?open=project-info&people=joined&theme=dark",
    steps: openPeople,
  },
  /**
   * The Team app on the organization's desktop (KO-301): alone in the organization (FinEquipeSeule, the first day),
   * the four members (FinEquipeMembres), the roles (FinEquipeRoles), and the invitations sent, in the dark theme
   * (FinEquipeSombre).
   */
  "team-alone": {
    path: "/dev/shell?view=org&day=first&open=team&team=solo",
    steps: openTeam("Membres"),
  },
  "team-members": {
    path: "/dev/shell?view=org&open=team&team=full",
    steps: openTeam("Membres"),
  },
  "team-roles": {
    path: "/dev/shell?view=org&open=team&team=full",
    steps: openTeam("Rôles et droits"),
  },
  /**
   * Inviting (KO-302): the form with the board's three people (FinEquipeInviter), Koklo preparing the same three from
   * a sentence (FinEquipeKoklo), and the follow-up of the invitations (FinEquipeInvitations).
   */
  "team-invite-form": {
    path: "/dev/shell?view=org&day=first&open=team&team=solo",
    steps: async (page) => {
      await openTeam("Membres")(page);
      await page.getByRole("button", { name: "Inviter", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByLabel("Adresses e-mail")
        .fill("moussa@atelier-lumiere.fr, karim@atelier-lumiere.fr, lea@atelier-lumiere.fr");
      await page.keyboard.press("Enter");
      await dialog
        .getByRole("combobox", { name: /Rôle de lea@atelier-lumiere.fr/ })
        .selectOption({ label: "Designer" });
      await parkPointer(page);
    },
  },
  "team-koklo": {
    path: "/dev/shell?view=org&day=first&open=team&team=solo",
    steps: async (page) => {
      await openTeam("Membres")(page);
      await page.getByRole("button", { name: "Préparer avec Koklo" }).click();
      const panel = page.getByRole("complementary", { name: "Koklo" });
      await panel
        .getByLabel("Écrire à Koklo")
        .fill("Invite Moussa et Karim comme développeurs, et Léa comme designer");
      await page.keyboard.press("Enter");
      await panel.getByText("Préparé par Koklo · rien n’est parti").waitFor();
      await parkPointer(page);
    },
  },
  "team-invitations": {
    path: "/dev/shell?view=org&open=team&team=sent",
    steps: openTeam("Invitations"),
  },
  "team-invitations-dark": {
    path: "/dev/shell?view=org&open=team&team=sent&theme=dark",
    steps: openTeam("Invitations"),
  },
  /** The Versions window open, bars floating around it. */
  "versions-window": { path: "/dev/shell", steps: openVersions },
  "versions-full-screen": { path: "/dev/shell", steps: fullScreen },
  "versions-full-screen-dock": {
    path: "/dev/shell",
    steps: (page) => fullScreenRevealed(page, "bottom"),
  },
  "versions-full-screen-koklo": {
    path: "/dev/shell",
    steps: async (page) => {
      await fullScreenRevealed(page, "bottom");
      await dock(page).getByRole("button", { name: "Koklo", exact: true }).click();
      const size = page.viewportSize() ?? { width: 1440, height: 900 };
      await page.mouse.move(2, size.height / 2, { steps: 4 });
    },
  },
  /** `Campagne proposée`: v0.1.0 built, Koklo's scenarios and Marie's trials before R-1 opens (KO-1002, no board). */
  acceptanceProposal: {
    path: "/dev/shell?open=acceptance",
    ready: async (page) => {
      await page.getByText("Koklo propose la campagne R-1").waitFor();
      await page.getByRole("button", { name: "Ouvrir la campagne R-1" }).waitFor();
      await parkPointer(page);
    },
  },
  /**
   * FinRecette: campaign R-1 open on a3f9c21, 90 checks passed out of 96, 5 trials of Marie to play and 1 blocking
   * defect, its six journeys (KO-1004).
   */
  acceptanceCampaign: {
    path: "/dev/shell?open=acceptance&acceptance=open",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Recette de v0.1.0" }).waitFor();
      await page.getByText("90 vérifications passées sur 96 · 1 échoue · 5 à jouer").waitFor();
      await page.getByText("1–6 sur 6").waitFor();
      await parkPointer(page);
    },
  },
  /** FinRecettePret: everything played and nothing blocking, the report may go to Marie (KO-1004). */
  acceptanceReady: {
    path: "/dev/shell?open=acceptance&acceptance=ready",
    ready: async (page) => {
      await page
        .getByRole("heading", { name: "Tout est joué, aucune anomalie bloquante" })
        .waitFor();
      await page.getByText("96 vérifications passées sur 96").waitFor();
      await parkPointer(page);
    },
  },
  /** FinRecetteParcours: Rappels, its three features passed and two trials of Marie, one failing with TK-115 (KO-1004). */
  acceptanceGroup: {
    path: "/dev/shell?open=acceptance&acceptance=group",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Rappels", exact: true }).waitFor();
      await page.getByText("1–5 sur 5").waitFor();
      await parkPointer(page);
    },
  },
  /** FinRecetteScenarios: F-016's six scenarios, played by the CI on a3f9c21 (KO-1004). */
  acceptanceFeature: {
    path: "/dev/shell?open=acceptance&acceptance=feature",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Payer un acompte" }).waitFor();
      await page.getByText("TS-016-6").waitFor();
      await parkPointer(page);
    },
  },
  /** FinRecetteAnomalie: Marie's trial E-07, her words and the blocking defect's banner (KO-1006). */
  acceptanceTrial: {
    path: "/dev/shell?open=acceptance&acceptance=trial",
    ready: async (page) => {
      await page
        .getByRole("heading", { name: "Essai de Marie : Recevoir le rappel la veille" })
        .waitFor();
      await page.getByText("Le rappel est arrivé à 17 h, pas à 18 h.").waitFor();
      await parkPointer(page);
    },
  },
  /** The campaign's returns: a blocking defect, a fixed minor one and one to classify (KO-1007). */
  acceptanceReturns: {
    path: "/dev/shell?open=acceptance&acceptance=returns",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Retours", exact: true }).waitFor();
      await page.getByText("Choisir le montant de l’acompte").waitFor();
      await parkPointer(page);
    },
  },
  /** Marie's trial E-05 from the returns, Koklo proposing a change request for v0.2.0 (KO-1007). */
  acceptanceClassify: {
    path: "/dev/shell?open=acceptance&acceptance=classify",
    ready: async (page) => {
      await page
        .getByRole("heading", { name: "Essai de Marie : Payer l’acompte de 10 €" })
        .waitFor();
      await page.getByRole("button", { name: "Mettre dans v0.2.0" }).waitFor();
      await parkPointer(page);
    },
  },
  /** The release notes Koklo wrote for Marie and the salon's team, one sentence per group (KO-1008). */
  acceptanceNotes: {
    path: "/dev/shell?open=acceptance&acceptance=notes",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Notes de version 0.1.0" }).waitFor();
      await page.getByText("Pour la suite").waitFor();
      await parkPointer(page);
    },
  },
  /** The acceptance report not ready yet: 7 of Marie's 12 trials played and TK-115 in progress (KO-1009). */
  acceptanceReport: {
    path: "/dev/shell?open=acceptance&acceptance=report",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Procès-verbal de recette" }).waitFor();
      await page.getByText("TK-115 en cours").waitFor();
      await parkPointer(page);
    },
  },
  /** The acceptance report Marie signed on 3 March, without reserve (KO-1010). */
  acceptanceSigned: {
    path: "/dev/shell?open=acceptance&acceptance=signed",
    ready: async (page) => {
      await page.getByRole("heading", { name: "Procès-verbal de recette" }).waitFor();
      await page.getByText("TK-115 corrigé").waitFor();
      await parkPointer(page);
    },
  },
  /** A project whose idea is not published yet: Acceptance opens on its coming-up screen (KO-012). */
  "acceptance-coming-up": {
    path: "/dev/shell?stage=idee",
    steps: async (page) => {
      await dock(page).getByRole("button", { name: "Recette", exact: true }).click();
      await page.getByRole("button", { name: "Ouvrir l’Idée", exact: true }).waitFor();
      await parkPointer(page);
    },
  },
  "search-annul": {
    // The search board shows the project being built: Tickets and Versions are its current apps (KO-107).
    path: "/dev/shell?status=build",
    steps: async (page) => {
      await page.getByRole("button", { name: "Rechercher (⌘K)" }).click();
      await page.getByRole("combobox", { name: "Rechercher" }).fill("annul");
      await page.getByRole("listbox", { name: "Résultats" }).waitFor();
      await parkPointer(page);
    },
  },
  notifications: {
    path: "/dev/shell",
    steps: async (page) => {
      await page.getByRole("button", { name: /^Notifications/ }).click();
      await page.getByRole("dialog", { name: "Notifications" }).waitFor();
      await parkPointer(page);
    },
  },
  "toast-over-versions": {
    path: "/dev/shell?toast=1",
    steps: async (page) => {
      await openVersions(page);
      await page.getByRole("button", { name: "Fermer la notification" }).waitFor();
    },
  },
  "desktop-menu": {
    path: "/dev/shell",
    steps: async (page) => {
      await page.mouse.click(700, 330, { button: "right" });
      await page.getByRole("menu").waitFor();
      await parkPointer(page);
    },
  },
  "quick-actions": {
    path: "/dev/shell",
    steps: async (page) => {
      await page.getByRole("button", { name: "Awa Diallo, actions rapides" }).click();
      await page.getByRole("dialog", { name: "Actions rapides" }).waitFor();
      await parkPointer(page);
    },
  },
  "quick-actions-marie": {
    path: "/dev/shell?who=marie&dnd=1",
    steps: async (page) => {
      await page.getByRole("button", { name: /^Marie Lefèvre, actions rapides/ }).click();
      await page.getByRole("dialog", { name: "Actions rapides" }).waitFor();
      await parkPointer(page);
    },
  },
};

/** A team's Design state in the dark theme: no board draws them, the sprint's dark check opens them (KO-711). */
const DESIGN_DARK = [
  "designOverview",
  "designFige",
  "designProposition",
  "designCharte",
  "designSupports",
  "designListe",
  "designEcrans",
  "designParcours",
  "designFiche",
  // The Mockups app (KO-801): its dark board is KO-811's (FinMaquettesSombre).
  "mockupsADessiner",
  "mockupsNoList",
  "mockupsRelire",
  "mockupsOrdinateur",
  "mockupsUnSupport",
  "mockupsAlertes",
  "mockupsSansControle",
  "mockupsEnCours",
  "mockupsSilencieux",
  "mockupsSansAgent",
  // Koklo draws the screen (KO-805).
  "mockupsKokloDessine",
  "mockupsSansCle",
  // Reviewing and playing a drawn screen (KO-806).
  "mockupsJouer",
  "mockupsRefus",
  // Retouching a screen (KO-807).
  "mockupsRetouche",
  "mockupsRetoucheRien",
  "mockupsRetoucheUnSupport",
  "mockupsRetoucheErreur",
  // Marie's change request in the Avis tab (KO-808).
  "mockupsDemande",
  // Marie's pinned words in the Avis tab (KO-809).
  "mockupsAvis",
  "mockupsAvisPlusieurs",
  // The engine's deliverables (KO-1312): FinLivrablesSombre draws the sheet of a table, the others have no dark board.
  "dataDiagramme",
  "dataTables",
  "dataGroupe",
  "dataYaml",
  "dataJeux",
  "dataResume",
  "technicalStack",
  "technicalApi",
  "technicalOperation",
  "technicalEnv",
  "technicalExigences",
  "technicalSms",
  "architectureSchema",
  "architectureComposants",
  "architectureDecision",
  "architectureFlux",
  // The Tickets and Agents apps and Marie's Avancement (KO-913): FinTicketsSombre draws sprint 2 in columns,
  // FinAgentsSombre an agent's sheet and FinMarieAvancementSombre her overview; the other screens have no dark board.
  "ticketsDecoupage",
  "ticketsSprints",
  "ticketsSprintList",
  "ticketsTicket",
  "ticketsSession",
  "ticketsPullRequest",
  "ticketsEcart",
  "ticketsComparer",
  "ticketsAgents",
  "agentsList",
  "agentsLea",
  "agentsPause",
  "agentsActions",
  "agentsRights",
  "agentsConnect",
  "agentsAuthorize",
  "agentsConnected",
  "client-progress-group",
  "client-progress-feature",
  // The Acceptance app, the project's desktop at the acceptance and Marie's trials (KO-1013): FinRecetteSombre draws the
  // campaign's overview (`acceptanceCampaignDark`) and FinMarieEssaisSombre her overview; the others have no dark board.
  "acceptanceProposal",
  "acceptanceCampaign",
  "acceptanceReady",
  "acceptanceGroup",
  "acceptanceFeature",
  "acceptanceTrial",
  "acceptanceReturns",
  "acceptanceClassify",
  "acceptanceNotes",
  "acceptanceReport",
  "acceptanceSigned",
  "acceptanceDesk",
  "client-desktop-trials",
  "client-trials-group",
  "client-trial",
  "client-trial-answer",
  "client-trial-return",
  "client-trials-done",
  "client-report-sign",
  "client-report-signed",
] as const;

export const DEMO_STATES: Readonly<Record<string, DemoState>> = {
  ...DEMO_STATES_BASE,
  ...Object.fromEntries(
    DESIGN_DARK.map((name) => {
      const state = DEMO_STATES_BASE[name] as DemoState;
      return [`${name}Dark`, { ...state, path: `${state.path}&theme=dark` }];
    }),
  ),
};

/**
 * Opens a board's screen in its demo state, at the board's size, time and colour scheme, and waits until nothing moves.
 * The comparison captures it (screens.spec.ts); the accessibility check audits it (a11y/axe.spec.ts, KO-025).
 */
export async function openBoardState(
  page: Page,
  entry: BoardEntry,
  variant: Variant,
): Promise<void> {
  const state = DEMO_STATES[entry.demoState ?? ""];
  if (!state) throw new Error(`Unknown demo state ${entry.demoState}`);
  await page.setViewportSize(viewportOf(entry, variant));
  await page.emulateMedia({
    colorScheme: variant === "dark" ? "dark" : "light",
    reducedMotion: "reduce",
  });
  await page.clock.setFixedTime(BOARD_NOW);
  await page.mouse.move(POINTER_PARK.x, POINTER_PARK.y);
  await page.goto(state.path);
  await (state.ready ?? ((current: Page) => dock(current).waitFor()))(page);
  await page.evaluate(() => document.fonts.ready);
  await state.steps?.(page);
  // Nothing should still be moving: transitions are short and reduced motion is on.
  await page.waitForTimeout(400);
  await dockSettled(page);
}

/** Frames in a row the dock must keep the same entries at the same places before the capture. */
const SETTLED_FRAMES = 5;

/**
 * The dock settled and drawn afresh (KO-913). A demo module's stand-in shows in the dock for a moment while the real
 * module loads (`/dev/shell?open=mockups`, `?open=agents`…): the dock, centred and as wide as its entries, first stands
 * on a half pixel (x 339.5 with the stand-in), then moves to its place once the entry leaves. Chromium moves the
 * dock's layer (its backdrop blur gives it one) without drawing it again, so on a slow machine the icons kept the
 * raster of the half pixel: 1.1 to 1.22 % on the dock of random boards in CI, reproduced with 8x CPU throttling. The
 * capture waits until the dock's buttons keep their labels and boxes for a few frames, then takes the dock out of the
 * layout for a frame so it is laid out and rastered again where it stands: what a freshly opened page draws.
 */
async function dockSettled(page: Page): Promise<void> {
  const nav = dock(page);
  if ((await nav.count()) === 0) return;
  const settled = await nav.evaluate(
    (element: HTMLElement, frames: number) =>
      new Promise<boolean>((resolve) => {
        const nextFrame = () => new Promise((done) => requestAnimationFrame(done));
        const layout = () =>
          [...element.querySelectorAll("button")]
            .map((button) => {
              const box = button.getBoundingClientRect();
              return `${button.getAttribute("aria-label")}@${box.x},${box.y},${box.width},${box.height}`;
            })
            .join("|");
        const deadline = performance.now() + 10_000;
        void (async () => {
          let last = layout();
          let same = 0;
          while (same < frames) {
            if (performance.now() > deadline) return resolve(false);
            await nextFrame();
            const now = layout();
            same = now === last ? same + 1 : 0;
            last = now;
          }
          const display = element.style.display;
          element.style.display = "none";
          element.getBoundingClientRect();
          await nextFrame();
          element.style.display = display;
          element.getBoundingClientRect();
          await nextFrame();
          await nextFrame();
          resolve(true);
        })();
      }),
    SETTLED_FRAMES,
  );
  if (!settled)
    throw new Error("The dock kept changing for 10 s: an entry keeps appearing or leaving");
}
