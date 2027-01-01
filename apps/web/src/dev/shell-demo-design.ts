import type { ModuleHost } from "@koklo/shell";
import { GROUPS } from "./shell-demo-functional.ts";

/**
 * The Design module's reads for /dev/shell (KO-701): `?open=design` opens its window on board FinDesign, Marie having
 * validated the design system on 3 February and the list of 14 screens on the 4th; `&design=empty` before anything is
 * proposed, with the client's logo place; `&design=proposed` on the design system Koklo has just proposed, to review
 * (board FinDesignProposition, KO-702), the window opening on its page; `accepted`, `sent` and `change` after it
 * (KO-703, below). `design.proposeSystem` and `design.dismissSystem` act in memory: proposing again answers the same system after a short wait, so the progress shows.
 * `supports` opens the Supports page (board FinDesignSupports, KO-706). `list` and `list-empty` open the list of screens
 * (board FinDesignListe, KO-707, below). `screens`, `journey` and `v2` browse the screens by journey and by version
 * (boards FinDesignEcrans, FinDesignParcours and FinDesignV2, KO-708, below). `sheet` opens S-04's sheet, what the
 * coding agent receives (board FinDesignFiche, KO-709, below). `frozen` is board FinDesignFige (KO-711): the Design
 * frozen for v0.1.0 on 6 February, its 14 screens validated by Marie; the charte and the supports read without their
 * edit buttons.
 */
export type DesignDemo =
  | "overview"
  | "empty"
  | "proposed"
  | "accepted"
  | "sent"
  | "change"
  | "validated"
  | "edit"
  | "edit-conflict"
  | "supports"
  | "list"
  | "list-empty"
  | "screens"
  | "journey"
  | "v2"
  | "sheet"
  | "frozen";

const DEMOS: readonly DesignDemo[] = [
  "empty",
  "proposed",
  "accepted",
  "sent",
  "change",
  "validated",
  "edit",
  "edit-conflict",
  "supports",
  "list",
  "list-empty",
  "screens",
  "journey",
  "v2",
  "sheet",
  "frozen",
];

/**
 * `&design=accepted` (KO-703): the proposal accepted by Léa, to send to Marie (board FinDesignPropositionAcceptee);
 * `sent`, sent to Marie on 4 February; `change`, Marie asked for a change the next morning. "Accepter" and "Envoyer à
 * Marie" act in memory. `validated` (KO-704): the charte Marie validated on 3 February (board FinDesignCharte), the
 * window opening on its page; the overview's Charte opens the same charte.
 */
export const designDemoOf = (value: string | null): DesignDemo =>
  DEMOS.find((demo) => demo === value) ?? "overview";

/** The page the Design window opens on for a demo. */
export const designDemoAt = (demo: DesignDemo): string | undefined =>
  demo === "overview" || demo === "empty" || demo === "frozen"
    ? undefined
    : isBrowse(demo)
      ? BROWSE_AT[demo]
      : demo === "supports"
        ? "/supports"
        : isList(demo)
          ? "/screens"
          : demo === "edit" || demo === "edit-conflict"
            ? "/system/edit"
            : "/system";

/**
 * `&design=supports` (KO-706): the Supports page of board FinDesignSupports, on board FinDesign's Design; a row's sheet
 * sets a support in memory (`design.setSupports`), and the overview's Supports card follows. Every demo answers
 * `design.supports`: none before anything is proposed.
 */
const BOARD_SUPPORTS = [
  { id: "phone", priority: "first", width: 390, clientValidates: true },
  { id: "desktop", priority: "then", width: 1440, clientValidates: true },
  { id: "tablet", priority: "excluded", width: 768, clientValidates: false },
] as const;

type DemoSupport = {
  id: "phone" | "desktop" | "tablet";
  priority: "first" | "then" | "excluded";
  width: number;
  clientValidates: boolean;
};

const ORDER = ["first", "then", "excluded"] as const;
const IDS = ["phone", "desktop", "tablet"] as const;

/** The supports once one is set, as `design.setSupports` applies it: one first, none validated on when excluded. */
function supportsWith(
  current: readonly DemoSupport[],
  set: DemoSupport,
): DemoSupport[] | undefined {
  let next = current.map((support) =>
    support.id === set.id
      ? {
          ...support,
          priority: set.priority,
          clientValidates: set.priority !== "excluded" && set.clientValidates,
        }
      : set.priority === "first" && support.priority === "first"
        ? { ...support, priority: "then" as const }
        : support,
  );
  const kept = next.filter((support) => support.priority !== "excluded");
  if (kept.length === 0) return undefined;
  if (!next.some((support) => support.priority === "first")) {
    const promoted = kept[0]?.id;
    next = next.map((support) =>
      support.id === promoted ? { ...support, priority: "first" as const } : support,
    );
  }
  return next.sort(
    (a, b) =>
      ORDER.indexOf(a.priority) - ORDER.indexOf(b.priority) ||
      IDS.indexOf(a.id) - IDS.indexOf(b.id),
  );
}

/**
 * `&design=list` (KO-707): the list of screens Koklo proposed on 4 February, to review (board FinDesignListe): 15
 * screens in 3 journeys, `Compte cliente` set aside by Léa, the charte validated by Marie. `Écarter`, `Rétablir`,
 * `Ajouter un écran` and `Valider la liste` act in memory; once validated, the Écrans entry opens the Écrans page.
 * `list-empty`: the charte validated, no list yet; `Demander à Koklo de proposer` answers the same 15 screens after a
 * short wait, so the progress shows.
 */
const isList = (demo: DesignDemo) => demo === "list" || demo === "list-empty";

type DemoScreen = {
  id: string;
  title: string;
  purpose: string;
  journey: string | null;
  features: string[];
  dismissed: { by: string; name: string | null; at: string; reason: string } | null;
};

const LIST_JOURNEYS = [
  { id: "P-resa", title: "Réserver" },
  { id: "P-apres", title: "Après la réservation" },
  { id: "P-salon", title: "Espace du salon" },
];

const listed = (
  id: string,
  title: string,
  journey: string,
  features: string[],
  purpose: string,
): DemoScreen => ({ id, title, purpose, journey: `P-${journey}`, features, dismissed: null });

/** Board FinDesignListe's 15 screens, in Koklo's order (as `finScreenList` and the simulated AI give them). */
function proposedScreens(): DemoScreen[] {
  return [
    listed(
      "S-01",
      "Accueil du salon",
      "resa",
      ["F-001"],
      "Le salon, ses horaires et « Réserver ».",
    ),
    listed(
      "S-02",
      "Prestations",
      "resa",
      ["F-001", "F-002", "F-003"],
      "La liste, avec la durée et le prix.",
    ),
    listed(
      "S-03",
      "Détail d’une prestation",
      "resa",
      ["F-002", "F-014"],
      "Ce qui est compris, et « Choisir ».",
    ),
    listed(
      "S-04",
      "Choix du créneau",
      "resa",
      ["F-004", "F-005", "F-006"],
      "La semaine, les heures libres, l’employée.",
    ),
    listed("S-05", "Vos coordonnées", "resa", ["F-007"], "Nom, téléphone et e-mail, sans compte."),
    listed(
      "S-06",
      "Paiement de l’acompte",
      "resa",
      ["F-016", "F-011"],
      "L’acompte de 10 €, par Stripe.",
    ),
    listed(
      "S-07",
      "Confirmation",
      "resa",
      ["F-008", "F-012"],
      "Le rendez-vous, et l’ajout à l’agenda.",
    ),
    listed("S-08", "Compte cliente", "resa", [], "Ses rendez-vous et ses coordonnées gardées."),
    listed(
      "S-09",
      "Votre rendez-vous",
      "apres",
      ["F-009", "F-010", "F-015"],
      "Annuler ou déplacer depuis l’e-mail.",
    ),
    listed("S-10", "Connexion de l’équipe", "salon", ["F-027"], "Un lien reçu par e-mail."),
    listed("S-11", "Agenda du jour", "salon", ["F-023", "F-025"], "Par employée, heure par heure."),
    listed(
      "S-12",
      "Bloquer un créneau",
      "salon",
      ["F-024"],
      "Une pause, une formation, un jour fermé.",
    ),
    listed("S-13", "Accès des employées", "salon", ["F-028"], "Ajouter ou retirer une employée."),
    listed("S-14", "Impression de la semaine", "salon", ["F-026"], "Une page par jour."),
    listed(
      "S-15",
      "E-mails et SMS",
      "apres",
      ["F-008", "F-020", "F-021"],
      "Confirmation, reçu et rappels.",
    ),
  ];
}

/** The 28 features of v0.1.0, as the Functional demo numbers them. */
const LIST_FEATURES = GROUPS.flatMap(([, , , lines]) => lines.map(([title]) => title)).map(
  (title, index) => ({ id: `F-${String(index + 1).padStart(3, "0")}`, title: String(title) }),
);

const byId = (a: DemoScreen, b: DemoScreen) => a.id.localeCompare(b.id, "en", { numeric: true });

/**
 * `&design=screens` (KO-708): the Écrans page once the list is validated (board FinDesignEcrans), v0.1.0 being framed
 * and v0.2.0 opened; `journey` opens the journey Réserver (board FinDesignParcours); `v2` opens the journey P-apres for
 * v0.2.0 (board FinDesignV2): v0.1.0 is being built, its screens validated, S-14 changed for v0.2.0 and S-15 new there.
 * `design.screens` answers the screens a version touches, as the module does; the version filter reads again.
 */
export type BrowseDemo = "screens" | "journey" | "v2" | "sheet";
const isBrowse = (demo: DesignDemo): demo is BrowseDemo =>
  demo === "screens" || demo === "journey" || demo === "v2" || demo === "sheet";
const BROWSE_AT: Record<BrowseDemo, string> = {
  screens: "/screens",
  journey: "/journey/P-resa",
  v2: "/journey/P-apres?for=0.2.0",
  sheet: "/screen/S-04",
};

/**
 * `&design=sheet` (KO-709): S-04's sheet as board FinDesignFiche fills it, its mockup drawn (version 2, KO-810). Its
 * components, texts, states, data and per-support notes are edited in memory (`design.updateScreen`); the features'
 * criteria are the Functional demo's (F-004, F-005, F-006: 3, 3 and 2).
 */
type SheetFields = {
  components: string[];
  texts: string[];
  states: string[];
  data: string[];
  notes: Partial<Record<"phone" | "desktop" | "tablet", string>>;
};
const BOARD_SHEET: SheetFields = {
  components: [
    "Barre d’étapes",
    "Puce de jour",
    "Bouton d’heure",
    "Liste déroulante",
    "Bouton principal",
  ],
  texts: [
    "Choisissez un créneau",
    "Étape 2 sur 4",
    "Coupe femme · 45 min · 38 €",
    "Avec : la première libre",
    "Aucun créneau libre cette semaine",
    "Voir la semaine suivante",
    "Ce créneau vient d’être pris",
    "Choisissez-en un autre",
    "Continuer",
  ],
  states: ["Chargement", "Aucun créneau libre cette semaine", "Créneau pris entre-temps"],
  data: ["Créneau.début", "Créneau.libre", "Employée.prénom", "Prestation.durée"],
  notes: {
    phone: "trois heures par ligne, bouton collé en bas.",
    desktop: "le résumé à gauche, la semaine à droite.",
  },
};
const SHEET_FEATURES: Record<string, { title: string; criteria: number }> = {
  "F-004": { title: "Voir les créneaux libres", criteria: 3 },
  "F-005": { title: "Choisir un créneau", criteria: 3 },
  "F-006": { title: "Choisir une employée", criteria: 2 },
};

export type BrowseState = "to_draw" | "to_review" | "with_client" | "validated";
export type BrowseScreen = {
  id: string;
  title: string;
  purpose: string;
  journey: string;
  features: string[];
  plannedFor: string;
};

/** Board FinDesign's 14 screens, then S-15, new in v0.2.0. */
export const BROWSE_SCREENS: BrowseScreen[] = [
  ["S-01", "Accueil du salon", "resa", ["F-001"], "Le salon, ses horaires et « Réserver »."],
  [
    "S-02",
    "Prestations",
    "resa",
    ["F-001", "F-002", "F-003"],
    "La liste, avec la durée et le prix.",
  ],
  [
    "S-03",
    "Détail d’une prestation",
    "resa",
    ["F-002", "F-014"],
    "Ce qui est compris, et « Choisir ».",
  ],
  [
    "S-04",
    "Choix du créneau",
    "resa",
    ["F-004", "F-005", "F-006"],
    "La semaine, les heures libres, l’employée.",
  ],
  ["S-05", "Vos coordonnées", "resa", ["F-007"], "Nom, téléphone et e-mail, sans compte."],
  ["S-06", "Paiement de l’acompte", "resa", ["F-016", "F-011"], "L’acompte de 10 €, par Stripe."],
  ["S-07", "Confirmation", "resa", ["F-008", "F-012"], "Le rendez-vous, et l’ajout à l’agenda."],
  [
    "S-08",
    "Votre rendez-vous",
    "apres",
    ["F-009", "F-010", "F-015"],
    "Annuler ou déplacer depuis l’e-mail.",
  ],
  ["S-09", "Connexion de l’équipe", "salon", ["F-027"], "Un lien reçu par e-mail."],
  ["S-10", "Agenda du jour", "salon", ["F-023", "F-025"], "Par employée, heure par heure."],
  ["S-11", "Bloquer un créneau", "salon", ["F-024"], "Une pause, une formation, un jour fermé."],
  ["S-12", "Accès des employées", "salon", ["F-028"], "Ajouter ou retirer une employée."],
  ["S-13", "Impression de la semaine", "salon", ["F-026"], "Une page par jour."],
  [
    "S-14",
    "E-mails et SMS",
    "apres",
    ["F-008", "F-020", "F-021"],
    "Confirmation, reçu et rappels.",
  ],
  ["S-15", "Vos points de fidélité", "apres", ["F-029"], "Les points gagnés et la remise."],
].map(([id, title, journey, features, purpose]) => ({
  id: id as string,
  title: title as string,
  purpose: purpose as string,
  journey: `P-${journey as string}`,
  features: features as string[],
  plannedFor: id === "S-15" ? "0.2.0" : "0.1.0",
}));

export const BROWSE_JOURNEYS = [
  { id: "P-resa", title: "Réserver", description: "De l’accueil à la confirmation." },
  {
    id: "P-apres",
    title: "Après la réservation",
    description: "Ce que la cliente reçoit ensuite.",
  },
  { id: "P-salon", title: "Espace du salon", description: "Ce que voit l’équipe du salon." },
];

/** The versions of a browse demo: v0.1.0 framed with v0.2.0 opened, or v0.1.0 built with v0.2.0 and v0.3.0. */
function browseVersions(demo: BrowseDemo) {
  return demo === "v2"
    ? [
        { number: "0.1.0", signed: true, current: false, frozen: true },
        { number: "0.2.0", signed: false, current: true, frozen: false },
        { number: "0.3.0", signed: false, current: false, frozen: false },
      ]
    : [
        { number: "0.1.0", signed: false, current: true, frozen: false },
        { number: "0.2.0", signed: false, current: false, frozen: false },
      ];
}

/** A screen's state in a browse demo: board FinDesign's, or all of v0.1.0 validated once it is built. */
export function browseState(demo: BrowseDemo, id: string): BrowseState {
  if (id === "S-15") return "to_draw";
  if (demo === "v2") return "validated";
  if (["S-01", "S-02", "S-03"].includes(id)) return "validated";
  return id === "S-04" ? "with_client" : id === "S-05" ? "to_review" : "to_draw";
}

/** `design.screens` for a browse demo: the screens a version touches (S-14 changed for v0.2.0), or all of them. */
function browseRead(demo: BrowseDemo, versionId: string | undefined) {
  const versions = browseVersions(demo);
  const browseRow = (screen: BrowseScreen) => ({
    ...screen,
    states: [] as string[],
    data: [] as string[],
    state: browseState(demo, screen.id),
    dismissed: null,
    version: 1,
    revision: 0,
    change: null as "new" | "modified" | null,
    changedIn: screen.id === "S-14" ? ["0.2.0"] : ([] as string[]),
  });
  const rows = BROWSE_SCREENS.flatMap((screen) => {
    const row = browseRow(screen);
    if (versionId === undefined) return [row];
    if (screen.plannedFor === versionId) {
      return [{ ...row, change: versionId === "0.1.0" ? null : ("new" as const) }];
    }
    if (screen.id === "S-14" && versionId === "0.2.0") {
      return [{ ...row, change: "modified" as const, changedIn: [], revision: 1 }];
    }
    return [];
  });
  return {
    canWrite: true,
    list: null,
    screens: rows,
    versions,
    version: versions.find((version) => version.current)?.number ?? null,
    journeys: BROWSE_JOURNEYS.map((journey) => {
      const own = rows.filter((row) => row.journey === journey.id);
      return {
        ...journey,
        count: own.length,
        validated: own.filter((row) => row.state === "validated").length,
        started: own.some((row) => row.state !== "to_draw"),
      };
    }),
  };
}

type DrawnDocuments = { support: "phone" | "tablet" | "desktop"; html: string }[];

/**
 * The Mockups module's own sample (`modules/mockups/src/demo/fin-mockups.ts`), read the way the desktop finds the
 * modules: S-04's version 2 on the phone and the computer, what board FinDesignFiche shows drawn (KO-810).
 */
const MOCKUPS_SAMPLE = import.meta.glob<{ S04_PHONE: string; S04_DESKTOP: string }>(
  "../../../../modules/mockups/src/demo/fin-mockups.ts",
);

/** S-04's drawn documents, the phone first; null where the Mockups module's sample is not in this repository. */
async function s04Drawn(): Promise<DrawnDocuments | null> {
  const load = Object.values(MOCKUPS_SAMPLE)[0];
  if (!load) return null;
  const sample = await load();
  return [
    { support: "phone", html: sample.S04_PHONE },
    { support: "desktop", html: sample.S04_DESKTOP },
  ];
}

/** `design.brief` for a demo screen: its sheet, S-04's as the board fills it, the others with nothing said yet. */
function demoBrief(
  demo: BrowseDemo,
  screenId: string,
  sheets: Map<string, SheetFields & { version: number }>,
  drawn: DrawnDocuments | null = null,
) {
  const screen = BROWSE_SCREENS.find((item) => item.id === screenId);
  if (!screen) return undefined;
  const sheet = sheets.get(screenId) ?? {
    components: [],
    texts: [],
    states: [],
    data: [],
    notes: {},
    version: 1,
  };
  const system = charteSystem();
  const features = screen.features.map((id) => ({
    id,
    title: SHEET_FEATURES[id]?.title ?? null,
    criteria: SHEET_FEATURES[id]?.criteria ?? null,
  }));
  const kept = BOARD_SUPPORTS.filter((support) => support.priority !== "excluded");
  return {
    canWrite: true,
    screen: {
      id: screen.id,
      title: screen.title,
      purpose: screen.purpose,
      journey: BROWSE_JOURNEYS.find((journey) => journey.id === screen.journey) ?? null,
      state: browseState(demo, screen.id),
      plannedFor: screen.plannedFor,
      at: null,
      baseVersion: sheet.version,
      locked: demo === "v2" && screen.plannedFor === "0.1.0",
    },
    mockup: drawn
      ? {
          state: "drawn" as const,
          supports: kept.map((support) => support.id),
          revision: 2,
          documents: drawn,
        }
      : {
          state: "not_drawn" as const,
          supports: kept.map((support) => support.id),
          revision: null,
          documents: [] as DrawnDocuments,
        },
    components: sheet.components.map((name) => {
      const held = system.components.find((component) => component.name === name);
      return { name, role: held?.role ?? null, inSystem: held !== undefined };
    }),
    system: {
      revision: system.revision,
      state: system.state,
      colors: system.colors.map(({ name, value, usage }) => ({ name, value, usage })),
      // `validée par Marie le 3 févr.` (KO-804's Agent tab).
      validated: { name: system.validated.name, at: system.validated.at },
    },
    texts: sheet.texts,
    states: sheet.states,
    // The demo's project has no Data or Technical module (KO-1311): the sheet's own list, no operation.
    data: { from: "screen", fields: sheet.data, typed: [], missing: [] },
    operations: [],
    features,
    criteria: features.every((feature) => feature.criteria !== null)
      ? features.reduce((sum, feature) => sum + (feature.criteria ?? 0), 0)
      : null,
    notes: kept.flatMap((support) => {
      const text = sheet.notes[support.id];
      return text ? [{ support: support.id, text }] : [];
    }),
    supports: kept.map((support) => ({ ...support })),
    instructions: null,
    command: `koklo design pull ${screen.id}`,
    driftLimit: 4,
  };
}

/**
 * `&design=edit` (KO-705): `Modifier la charte` on the charte Marie validated (boards FinDesignModifier,
 * FinDesignModifierComposant, FinDesignModifierTypo); "Enregistrer" writes revision 2 in memory, accepted by Awa, to send
 * to Marie again. `edit-conflict`: Léa saved revision 2 meanwhile, so the first save is refused and the page offers to
 * start again from it.
 */
const isEdit = (demo: DesignDemo) => demo === "edit" || demo === "edit-conflict";

/** A failure the demo's host reads as the operation's message key, as the real client's errors are. */
class DemoError extends Error {
  readonly key: string;
  constructor(key: string) {
    super(key);
    this.key = key;
  }
}

/** The usages board FinDesignCharte gives the colours once Marie validated them. */
const CHARTE_USAGES: Record<string, string> = {
  Prune: "Boutons, titres, ce qui se touche",
  "Rose poudré": "Fonds de sélection, puces",
  Crème: "Fond des pages",
  Or: "Détails, jamais de texte",
  Encre: "Texte",
};

/**
 * The charte of board FinDesignCharte (KO-704), as `design.system` gives it: Koklo's proposal reviewed by Léa, sent by
 * Awa and validated by Marie, all on 3 February; titles in 28 px (23 px on a phone), text in 15 px, as the board says.
 */
function charteSystem() {
  const proposed = proposedSystem();
  const { titles, text } = proposed.typography;
  return {
    ...proposed,
    state: "validated",
    typography: {
      titles: { ...titles, sizes: { phone: 23, desktop: 28 } },
      text: { ...text, sizes: { phone: 15, desktop: 15 } },
    },
    colors: COLORS.map((color) => ({ ...color, usage: CHARTE_USAGES[color.name] ?? color.usage })),
    accepted: { ...LEA, at: "2027-02-03T11:00:00Z" },
    sent: { ...AWA, at: "2027-02-03T11:30:00Z" },
    validated: marie("2027-02-03T17:00:00Z"),
  };
}

/** Where the reviewed system stands in a demo (KO-703). */
type Review = "proposed" | "accepted" | "sent" | "change";

const LEA = { by: "lea", name: "Léa Martin", at: "2027-02-04T09:00:00Z" };
const AWA = { by: "awa", name: "Awa Diallo", at: "2027-02-04T11:00:00Z" };
const CHANGE = {
  id: "00000000-0000-4000-8000-000000000703",
  text: "Le rose poudré est un peu pâle : pouvez-vous le rendre plus soutenu ?",
  at: "2027-02-05T08:30:00Z",
  author: "Marie Lefèvre",
  revision: 1,
  open: true,
};

/** The system of a demo as `design.system` gives it: Koklo's proposal, accepted by Léa, sent by Awa. */
function reviewedSystem(review: Review) {
  const system = proposedSystem();
  if (review === "proposed") return system;
  return {
    ...system,
    state: "accepted",
    accepted: LEA,
    sent: review === "accepted" ? null : AWA,
  };
}

const COLORS = [
  { name: "Prune", value: "#4A2545", usage: "Repris du logo du salon" },
  { name: "Rose poudré", value: "#F3D9D6", usage: "Fonds de sélection" },
  { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
  { name: "Or", value: "#C08A3E", usage: "Petits détails" },
  { name: "Encre", value: "#1D1B1F", usage: "Texte" },
];

const component = (name: string, role: string, tokens: string[], states: string[]) => ({
  name,
  role,
  tokens,
  states,
});

/** The design system of board FinDesignProposition, as `design.system` gives it. */
function proposedSystem() {
  return {
    revision: 1,
    state: "proposed",
    proposed: koklo("2027-02-03T09:12:00Z"),
    accepted: null as typeof LEA | null,
    sent: null as typeof AWA | null,
    validated: null,
    colors: COLORS,
    typography: {
      titles: {
        font: "Fraunces",
        fallback: "Georgia",
        weight: 400,
        sizes: { phone: 28, desktop: 32 },
        lineHeight: 1.15,
      },
      text: {
        font: "Inter",
        fallback: "system-ui",
        weight: 400,
        sizes: { phone: 15, desktop: 16 },
        lineHeight: 1.5,
      },
    },
    components: [
      // As Koklo proposes them (finProposedSystem): the renderer draws each from its tokens and states (KO-704).
      component(
        "Bouton principal",
        "L’action de l’écran",
        ["Prune", "Crème"],
        ["pressed", "disabled"],
      ),
      component(
        "Bouton secondaire",
        "Une action de plus, moins forte",
        ["Prune", "Crème"],
        ["pressed"],
      ),
      component("Champ de saisie", "Ce que la cliente écrit", ["Encre", "Rose poudré"], ["error"]),
      component("Case à cocher", "Accepter, recevoir un rappel", ["Prune"], ["checked"]),
      component("Puce de jour", "Le jour du rendez-vous", ["Rose poudré", "Prune"], ["selected"]),
      component("Bouton d’heure", "Un créneau libre", ["Prune", "Crème"], ["selected", "disabled"]),
      component(
        "Barre d’étapes",
        "Où en est la réservation",
        ["Prune", "Rose poudré"],
        ["current"],
      ),
      component("Carte de prestation", "Une prestation, sa durée, son prix", ["Crème", "Or"], []),
    ],
    why: [
      "Le prune vient du logo que Marie a déposé avec l’idée.",
      "Un titre avec empattement donne le ton d’un salon, le texte reste très lisible.",
      "Téléphone d’abord : 8 clientes sur 10 réservent depuis leur téléphone (idée, page « Pour qui »).",
      "8 composants suffisent pour les 28 fonctionnalités de v0.1.0.",
    ],
    sample: { title: "Choisissez un créneau", text: "Coupe femme · 45 min · 38 €" },
    basis: { logo: true, features: 28 },
  };
}

const koklo = (at: string) => ({ by: "koklo", name: null, at });
const marie = (at: string) => ({ by: "marie", name: "Marie Lefèvre", at });

function overview(demo: DesignDemo, logo: string | null, proposed: boolean, review: Review) {
  if (demo === "frozen") return frozenOverview(logo);
  if (
    demo === "overview" ||
    demo === "validated" ||
    demo === "supports" ||
    isEdit(demo) ||
    isList(demo) ||
    isBrowse(demo)
  )
    return demo === "overview"
      ? { ...validatedOverview(logo), drawn: DRAWN_S05 }
      : validatedOverview(logo);
  if (demo === "empty" || !proposed) {
    return {
      canWrite: true,
      empty: true,
      system: null,
      supports: [],
      list: null,
      screens: { total: 0, validated: 0, withClient: 0, toReview: 0 },
      journeys: [],
      version: "0.1.0",
      frozenFor: null,
      frozenAt: null,
      canFreeze: false,
      client: null,
      logo,
      drawn: null,
    };
  }
  const system = reviewedSystem(review);
  return {
    ...validatedOverview(logo),
    system: {
      state: system.state,
      proposed: system.proposed,
      accepted: system.accepted,
      sent: system.sent,
      validated: null,
      revision: 1,
      colors: COLORS.map(({ name, value }) => ({ name, value })),
      changeRequested: review === "change",
    },
    list: null,
    screens: { total: 14, validated: 0, withClient: 0, toReview: 0 },
    client: null,
  };
}

/** Board FinDesign's overview: the system and the list validated by Marie, 3 screens on 14. */
function validatedOverview(logo: string | null) {
  return {
    canWrite: true,
    empty: false,
    system: {
      state: "validated",
      proposed: koklo("2027-01-31T10:00:00Z"),
      accepted: koklo("2027-02-01T10:00:00Z"),
      sent: koklo("2027-02-01T10:00:00Z"),
      validated: marie("2027-02-03T10:00:00Z"),
      revision: 2,
      colors: [
        { name: "Prune", value: "#4A2545" },
        { name: "Rose poudré", value: "#F3D9D6" },
        { name: "Crème", value: "#FBF6F1" },
        { name: "Or", value: "#C08A3E" },
        { name: "Encre", value: "#1D1B1F" },
      ],
      changeRequested: false,
    },
    supports: BOARD_SUPPORTS.map((support) => ({ ...support })),
    list: {
      state: "validated",
      proposed: koklo("2027-02-03T10:00:00Z"),
      accepted: koklo("2027-02-04T10:00:00Z"),
      sent: null,
      validated: marie("2027-02-04T10:00:00Z"),
    },
    screens: { total: 14, validated: 3, withClient: 1, toReview: 1 },
    journeys: [
      { id: "P-resa", title: "Réserver", count: 7 },
      { id: "P-apres", title: "Après la réservation", count: 2 },
      { id: "P-salon", title: "Espace du salon", count: 5 },
    ],
    version: "0.1.0",
    frozenFor: null as string | null,
    frozenAt: null as string | null,
    canFreeze: false,
    client: "Marie",
    logo,
    drawn: null as typeof DRAWN_S05 | null,
  };
}

/**
 * Board FinDesign's banner (KO-810): S-05 drawn by Léa's Claude Code on the phone and the computer, to review before it
 * goes to Marie.
 */
const DRAWN_S05 = {
  screenId: "S-05",
  title: "Vos coordonnées",
  drawnBy: { kind: "agent" as const, name: "Claude Code · poste de Léa" },
  sentBy: "Léa",
  supports: ["phone", "desktop"],
};

/** Board FinDesignFige (KO-711): the same Design frozen for v0.1.0 on 6 February, its 14 screens validated by Marie. */
function frozenOverview(logo: string | null) {
  return {
    ...validatedOverview(logo),
    screens: { total: 14, validated: 14, withClient: 0, toReview: 0 },
    frozenFor: "0.1.0",
    frozenAt: "2027-02-06T10:00:00Z",
  };
}

/**
 * Answers `design.overview`, `design.system`, `design.setLogo`, `design.proposeSystem`, `design.dismissSystem`,
 * `design.acceptSystem` and `design.sendSystem` (kept in memory) for the demo project.
 */
export function withDemoDesign(host: ModuleHost, demo: DesignDemo): ModuleHost {
  let logo: string | null = null;
  // The screens' sheets as the team edited them in memory (KO-709): S-04's as the board fills it.
  const sheets = new Map<string, SheetFields & { version: number }>([
    ["S-04", { ...BOARD_SHEET, version: 1 }],
  ]);
  let proposed = demo !== "overview" && demo !== "empty" && demo !== "frozen";
  let review: Review =
    demo === "overview" ||
    demo === "frozen" ||
    demo === "empty" ||
    demo === "validated" ||
    demo === "supports" ||
    isEdit(demo) ||
    isList(demo) ||
    isBrowse(demo)
      ? "proposed"
      : demo;
  // The list of screens (KO-707): Koklo's 15, "Compte cliente" set aside by Léa; none yet in `list-empty`.
  let screens: DemoScreen[] =
    demo === "list"
      ? proposedScreens().map((screen) =>
          screen.id === "S-08"
            ? {
                ...screen,
                dismissed: {
                  ...LEA,
                  at: "2027-02-04T10:30:00Z",
                  reason: "pas de compte en v0.1.0.",
                },
              }
            : screen,
        )
      : [];
  let listState: "proposed" | "accepted" | null = demo === "list" ? "proposed" : null;
  let listAccepted: typeof AWA | null = null;
  const listRead = () => {
    let kept = 0;
    const rows = [...screens].sort(byId).map((screen) => {
      const number = screen.dismissed
        ? null
        : listState === "accepted"
          ? screen.id
          : `S-${String(++kept).padStart(2, "0")}`;
      return {
        id: screen.id,
        number,
        title: screen.title,
        purpose: screen.purpose,
        journey: LIST_JOURNEYS.find((journey) => journey.id === screen.journey) ?? null,
        features: screen.features,
        state: listState === "accepted" && !screen.dismissed ? "to_draw" : "proposed",
        dismissed: screen.dismissed,
      };
    });
    const covered = new Set(screens.filter((s) => !s.dismissed).flatMap((s) => s.features));
    return {
      canWrite: true,
      systemReady: true,
      list: listState
        ? {
            state: listState,
            proposed: koklo("2027-02-04T09:00:00Z"),
            accepted: listAccepted,
            validated: null,
          }
        : null,
      rows,
      journeys: LIST_JOURNEYS.map((journey) => ({
        ...journey,
        count: screens.filter((s) => s.journey === journey.id && !s.dismissed).length,
      })),
      version: "0.1.0",
      features: LIST_FEATURES,
      uncovered: LIST_FEATURES.filter((feature) => !covered.has(feature.id)),
    };
  };
  const listOverview = (read: ReturnType<typeof overview>) => {
    const live = screens.filter((screen) => !screen.dismissed);
    return {
      ...read,
      list: listState
        ? {
            state: listState,
            proposed: koklo("2027-02-04T09:00:00Z"),
            accepted: listAccepted,
            sent: null,
            validated: null,
          }
        : null,
      screens: { total: live.length, validated: 0, withClient: 0, toReview: 0 },
      journeys: LIST_JOURNEYS.map((journey) => ({
        ...journey,
        count: live.filter((screen) => screen.journey === journey.id).length,
      })).filter((journey) => journey.count > 0),
    };
  };
  // The charte as the edit left it (KO-705): null until saved; Léa's revision 2 in the conflict demo, once refused.
  let edited: ReturnType<typeof charteSystem> | null = null;
  let conflict = demo === "edit-conflict";
  // The supports as a row's sheet left them (KO-706): null until one is set.
  let supports: DemoSupport[] | null = null;
  const overviewRead = () => {
    const base = overview(demo, logo, proposed, review);
    const read = isList(demo) ? listOverview(base) : base;
    return supports ? { ...read, supports } : read;
  };
  return {
    ...host,
    errorOf: (error) =>
      error instanceof DemoError ? { key: error.key, params: {} } : host.errorOf(error),
    call: <Output>(operation: string, input: unknown) => {
      const answer = (value: unknown) => Promise.resolve(value as Output);
      if (operation === "design.screenList") return answer(listRead());
      if (operation === "design.brief") {
        const { screenId } = input as { screenId: string };
        const browse = isBrowse(demo) ? demo : "screens";
        // `&design=sheet` (KO-810): S-04 is drawn, version 2 with Marie, as board FinDesignFiche shows it.
        const drawn =
          browse === "sheet" && screenId === "S-04" ? s04Drawn() : Promise.resolve(null);
        return drawn.then((documents) => {
          const read = demoBrief(browse, screenId, sheets, documents);
          if (!read) throw new DemoError("design.error.noScreen");
          return read as Output;
        });
      }
      if (operation === "design.updateScreen") {
        const { screenId, baseVersion, ...patch } = input as Partial<SheetFields> & {
          screenId: string;
          baseVersion: number;
        };
        const before = sheets.get(screenId) ?? {
          components: [],
          texts: [],
          states: [],
          data: [],
          notes: {},
          version: 1,
        };
        if (baseVersion !== before.version) {
          return Promise.reject(new DemoError("kit.error.conflict"));
        }
        const notes = patch.notes
          ? Object.fromEntries(
              Object.entries({ ...before.notes, ...patch.notes }).filter(([, text]) => text),
            )
          : before.notes;
        const next = {
          components: patch.components ?? before.components,
          texts: patch.texts ?? before.texts,
          states: patch.states ?? before.states,
          data: patch.data ?? before.data,
          notes,
          version: before.version + 1,
        };
        sheets.set(screenId, next);
        return answer({ screen: { id: screenId, ...next }, changed: true, versionId: null });
      }
      if (operation === "design.screens") {
        const versionId = (input as { versionId?: string }).versionId;
        if (isBrowse(demo)) return answer(browseRead(demo, versionId));
        if (!isList(demo)) return answer(browseRead("screens", versionId));
        // The list once validated in memory (KO-707): its kept screens, to draw, all for v0.1.0.
        const kept = [...screens].sort(byId).filter((screen) => !screen.dismissed);
        const rows = kept.map((screen) => ({
          ...screen,
          states: [],
          data: [],
          state: "to_draw",
          plannedFor: "0.1.0",
          change: null,
          changedIn: [],
          version: 1,
          revision: 0,
        }));
        return answer({
          canWrite: true,
          list: null,
          screens: versionId === undefined || versionId === "0.1.0" ? rows : [],
          versions: [{ number: "0.1.0", signed: false, current: true, frozen: false }],
          version: "0.1.0",
          journeys: LIST_JOURNEYS.map((journey) => ({
            ...journey,
            description: "",
            count: rows.filter((row) => row.journey === journey.id).length,
            validated: 0,
            started: false,
          })),
        });
      }
      if (operation === "design.proposeScreens") {
        // Koklo takes a moment, as a model run does, so the progress shows.
        return new Promise<Output>((resolve) =>
          setTimeout(() => {
            screens = proposedScreens();
            listState = "proposed";
            resolve({ screens: 15, journeys: 3, notices: [] } as Output);
          }, 1500),
        );
      }
      if (operation === "design.addScreen") {
        const add = input as {
          title: string;
          purpose: string;
          journey: string | null;
          features: string[];
        };
        const id = `S-${String(screens.length + 1).padStart(2, "0")}`;
        screens = [
          ...screens,
          {
            id,
            title: add.title,
            purpose: add.purpose,
            journey: add.journey,
            features: add.features,
            dismissed: null,
          },
        ];
        listState = listState ?? "proposed";
        return answer({ id, journey: add.journey });
      }
      if (operation === "design.dismissScreen" || operation === "design.restoreScreen") {
        const { screenId, reason } = input as { screenId: string; reason?: string };
        const found = screens.find((screen) => screen.id === screenId);
        if (!found) return Promise.reject(new DemoError("design.error.noScreen"));
        screens = screens.map((screen) =>
          screen.id === screenId
            ? {
                ...screen,
                dismissed: reason ? { ...AWA, at: new Date().toISOString(), reason } : null,
              }
            : screen,
        );
        return answer({ id: found.id, title: found.title });
      }
      if (operation === "design.validateScreenList") {
        const ordered = [...screens].sort(byId);
        const next = [
          ...ordered.filter((screen) => !screen.dismissed),
          ...ordered.filter((screen) => screen.dismissed),
        ].map((screen, index) => ({ ...screen, id: `S-${String(index + 1).padStart(2, "0")}` }));
        screens = next;
        listState = "accepted";
        listAccepted = { ...AWA, at: new Date().toISOString() };
        const kept = next.filter((screen) => !screen.dismissed).length;
        return answer({ screens: kept, renamed: [], uncovered: [] });
      }
      if (operation === "design.supports") {
        const read = overviewRead();
        return answer({
          canWrite: demo !== "frozen",
          supports: read.empty ? [] : read.supports,
        });
      }
      if (operation === "design.setSupports") {
        const [set] = (input as { supports: DemoSupport[] }).supports;
        const current = overviewRead().supports as DemoSupport[];
        const next = set ? supportsWith(current, set) : undefined;
        if (!next) return Promise.reject(new DemoError("design.error.supportsNoneKept"));
        supports = next;
        return answer({ supports: next });
      }
      if (operation === "design.overview") {
        const read = overviewRead();
        if (!edited || !read.system) return answer(read);
        return answer({
          ...read,
          system: {
            ...read.system,
            state: edited.state,
            accepted: edited.accepted,
            sent: edited.sent,
            validated: edited.validated,
            revision: edited.revision,
            colors: edited.colors.map(({ name, value }) => ({ name, value })),
          },
        });
      }
      if (operation === "design.updateSystem") {
        const edit = input as Pick<
          ReturnType<typeof charteSystem>,
          "colors" | "typography" | "components"
        >;
        if (conflict) {
          conflict = false;
          // Léa saved her own change meanwhile: Or is a touch darker in revision 2.
          edited = {
            ...charteSystem(),
            revision: 2,
            colors: charteSystem().colors.map((color) =>
              color.name === "Or" ? { ...color, value: "#B07A30" } : color,
            ),
          };
          return Promise.reject(new DemoError("design.error.systemChanged"));
        }
        const before = edited ?? charteSystem();
        // Saving takes a moment, as a write does, so "Enregistrement…" shows.
        return new Promise<Output>((resolve) =>
          setTimeout(() => {
            edited = {
              ...before,
              ...edit,
              revision: before.revision + 1,
              state: "accepted",
              accepted: { ...AWA, at: new Date().toISOString() },
              sent: null,
              validated: null,
            } as unknown as ReturnType<typeof charteSystem>;
            resolve({ system: edited, backToClient: true } as Output);
          }, 600),
        );
      }
      if (operation === "design.system") {
        if (edited) {
          return answer({
            canWrite: true,
            system: edited,
            client: "Marie",
            product: "Salon Lumière",
            changes: [],
          });
        }
        // The validated charte (KO-704): board FinDesignCharte, also the overview's Charte. Frozen (KO-711), it reads.
        if (demo === "frozen") {
          return answer({
            canWrite: false,
            system: charteSystem(),
            client: "Marie",
            product: "Salon Lumière",
            changes: [],
          });
        }
        if (
          demo === "overview" ||
          demo === "validated" ||
          demo === "supports" ||
          isEdit(demo) ||
          isList(demo) ||
          isBrowse(demo)
        ) {
          return answer({
            canWrite: true,
            system: charteSystem(),
            client: "Marie",
            product: "Salon Lumière",
            changes: [],
          });
        }
        return answer({
          canWrite: true,
          system: proposed ? reviewedSystem(review) : null,
          client: "Marie",
          product: "Salon Lumière",
          changes: review === "change" ? [CHANGE] : [],
        });
      }
      if (operation === "design.acceptSystem") {
        review = "accepted";
        return answer({ system: reviewedSystem(review) });
      }
      if (operation === "design.sendSystem") {
        review = "sent";
        if (edited) {
          edited = { ...edited, sent: { ...AWA, at: new Date().toISOString() } };
        }
        return answer({ sentAt: AWA.at, client: "Marie" });
      }
      if (operation === "design.proposeSystem") {
        // Koklo takes a moment, as a model run does, so the progress shows.
        return new Promise<Output>((resolve) =>
          setTimeout(() => {
            proposed = true;
            resolve({ system: proposedSystem(), supportsProposed: false, notices: [] } as Output);
          }, 1500),
        );
      }
      if (operation === "design.dismissSystem") {
        proposed = false;
        return answer({ dismissed: true });
      }
      if (operation === "design.setLogo") {
        logo = (input as { logo: string | null }).logo;
        return answer({ logo });
      }
      return host.call<Output>(operation, input);
    },
  };
}

/**
 * `design.clientScreens` as Marie reads it on /dev/shell?who=marie&design=screens (KO-710, board FinMarieEcrans): board
 * FinDesign's 14 screens of v0.1.0 by journey, S-01 to S-03 validated, S-04 waiting for her, the others not ready (S-05,
 * drawn, is still with the team); she validates on phone and desktop.
 */
export function demoClientScreens() {
  const stateOf = (id: string) => {
    const state = browseState("screens", id);
    return state === "validated"
      ? "validated"
      : state === "with_client"
        ? "to_validate"
        : "not_ready";
  };
  const screens = BROWSE_SCREENS.filter((screen) => screen.plannedFor === "0.1.0");
  const journeys = BROWSE_JOURNEYS.map((journey) => ({
    id: journey.id,
    title: journey.title,
    screens: screens
      .filter((screen) => screen.journey === journey.id)
      .map(({ id, title, purpose }) => ({ id, title, purpose, state: stateOf(id) })),
  }));
  const all = journeys.flatMap((journey) => journey.screens);
  return {
    shared: true,
    version: "0.1.0",
    counts: {
      total: all.length,
      validated: all.filter((screen) => screen.state === "validated").length,
      toValidate: all.filter((screen) => screen.state === "to_validate").length,
    },
    validatesOn: ["phone", "desktop"],
    canValidate: true,
    next:
      all
        .filter((screen) => screen.state === "to_validate")
        .map(({ id, title }) => ({ id, title }))[0] ?? null,
    journeys,
  };
}
