import {
  type DesignSystem,
  JOURNEY_KIND,
  type Journey,
  SCREEN_KIND,
  SCREEN_LIST_KIND,
  type Screen,
  type ScreenState,
  type Steps,
  SUPPORTS_KIND,
  type Support,
  SYSTEM_KIND,
} from "../domain/spec.ts";

/** The salon's design system: Prune from its logo, Fraunces and Inter, validated by Marie on 3 Feb. */
function finSystem(client: string, at: (day: string) => string): DesignSystem {
  return {
    revision: 2,
    state: "validated",
    proposed: { by: "koklo", at: at("01-31") },
    accepted: { by: "koklo", at: at("02-01") },
    validated: { by: client, at: at("02-03") },
    colors: [
      { name: "Prune", value: "#4A2545", usage: "Boutons, titres, ce qui se touche" },
      { name: "Rose poudré", value: "#F3D9D6", usage: "Fonds de sélection, puces" },
      { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
      { name: "Or", value: "#C08A3E", usage: "Détails, jamais de texte" },
      { name: "Encre", value: "#1D1B1F", usage: "Texte" },
    ],
    typography: {
      titles: {
        font: "Fraunces",
        fallback: "Georgia",
        weight: 400,
        sizes: { phone: 28, desktop: 28 },
        lineHeight: 1.15,
      },
      text: {
        font: "Inter",
        fallback: "system-ui",
        weight: 400,
        sizes: { phone: 15, desktop: 15 },
        lineHeight: 1.5,
      },
    },
    components: [
      {
        name: "Bouton principal",
        role: "L’action de l’écran",
        tokens: ["Prune", "Crème"],
        states: ["normal", "pressed", "disabled"],
      },
      {
        name: "Champ de saisie",
        role: "Ce que la cliente écrit",
        tokens: ["Encre", "Rose poudré"],
        states: ["empty", "filled", "error"],
      },
      {
        name: "Barre d’étapes",
        role: "Où en est la réservation",
        tokens: ["Prune", "Rose poudré"],
        states: ["done", "current", "todo"],
      },
    ],
    why: ["Prune reprise du logo du salon.", "Fraunces pour les titres, Inter pour le texte."],
  };
}

/** Board FinDesign's 14 screens: number, title, journey, features, purpose. */
const ROWS: [string, string, string, string[], string][] = [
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
];

/**
 * The Design of board FinDesign (sprint 7): Marie's salon, its design system validated on 3 Feb., its list of 14
 * screens validated on 4 Feb., 3 screens validated, S-04 with Marie and S-05 drawn, to review. Shared by the seed
 * (`design-overview`) and the tests; `client` is the id of whoever validates for the client.
 */
export function finDesign(client: string, year = 2027) {
  const at = (day: string) => `${year}-${day}T10:00:00.000Z`;
  const system = finSystem(client, at);
  const supports: { supports: Support[] } = {
    supports: [
      { id: "phone", priority: "first", width: 390, clientValidates: true },
      { id: "desktop", priority: "then", width: 1440, clientValidates: true },
      { id: "tablet", priority: "excluded", width: 768, clientValidates: false },
    ],
  };
  const list: Steps = {
    state: "validated",
    proposed: { by: "koklo", at: at("02-03") },
    accepted: { by: "koklo", at: at("02-04") },
    validated: { by: client, at: at("02-04") },
  };
  const stateOf = (id: string): ScreenState =>
    ["S-01", "S-02", "S-03"].includes(id)
      ? "validated"
      : id === "S-04"
        ? "with_client"
        : id === "S-05"
          ? "to_review"
          : "to_draw";
  const screens: Screen[] = ROWS.map(([id, title, journey, features, purpose]) => ({
    id,
    title,
    purpose,
    journey: `P-${journey}`,
    features,
    // S-05's one state to code, the message Koklo's check finds not drawn (board FinMaquettes, KO-803).
    states: id === "S-05" ? ["Message « téléphone mal écrit »"] : [],
    data: [],
    notes: {},
    state: stateOf(id),
  }));
  const journeys: Journey[] = [
    ["resa", "Réserver", "De l’accueil à la confirmation."],
    ["apres", "Après la réservation", "Ce que la cliente reçoit ensuite."],
    ["salon", "Espace du salon", "Ce que voit l’équipe du salon."],
  ].map(([slug, title, description], index) => ({
    id: `P-${slug}`,
    title: title as string,
    description: description as string,
    position: index + 1,
    screens: screens.filter((screen) => screen.journey === `P-${slug}`).map((screen) => screen.id),
  }));
  return { system, supports, list, screens, journeys };
}

/** The same Design as spec elements: kind, key and data, the way `writeEntity` takes them. */
export function finDesignEntities(client: string, year?: number) {
  const { system, supports, list, screens, journeys } = finDesign(client, year);
  return [
    { kind: SYSTEM_KIND, key: "system", data: system },
    { kind: SUPPORTS_KIND, key: "supports", data: supports },
    { kind: SCREEN_LIST_KIND, key: "list", data: list },
    ...screens.map((screen) => ({ kind: SCREEN_KIND, key: screen.id, data: screen })),
    ...journeys.map((journey) => ({ kind: JOURNEY_KIND, key: journey.id, data: journey })),
  ];
}

/**
 * Board FinDesignFige's Design (KO-711): board FinDesign's, its 14 screens validated by Marie, ready to freeze for
 * v0.1.0 (the seed freezes it on 6 Feb., `FROZEN_AT`).
 */
export function finDesignFrozenEntities(client: string, year?: number) {
  return finDesignEntities(client, year).map((entity) =>
    entity.kind === SCREEN_KIND
      ? { ...entity, data: { ...(entity.data as Screen), state: "validated" as ScreenState } }
      : entity,
  );
}

/** When the Design of board FinDesignFige was frozen for v0.1.0. */
export const finFrozenAt = (year = 2027) => `${year}-02-06T10:00:00.000Z`;

/**
 * The design system Koklo proposed on board FinDesignProposition (KO-702): Prune from the logo Marie gave, Fraunces and
 * Inter, 8 default components, its four reasons, proposed on 3 Feb. at 9:12 (UTC, the demo's zone), from the idea, the
 * logo and the 28 features of v0.1.0. The simulated AI answers the same (`core/llm`, `design-answers.ts`).
 */
export function finProposedSystem(year = 2027): DesignSystem {
  const component = (name: string, role: string, tokens: string[], states: string[]) => ({
    name,
    role,
    tokens,
    states,
  });
  return {
    revision: 1,
    state: "proposed",
    proposed: { by: "koklo", at: `${year}-02-03T09:12:00.000Z` },
    colors: [
      { name: "Prune", value: "#4A2545", usage: "Repris du logo du salon" },
      { name: "Rose poudré", value: "#F3D9D6", usage: "Fonds de sélection" },
      { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
      { name: "Or", value: "#C08A3E", usage: "Petits détails" },
      { name: "Encre", value: "#1D1B1F", usage: "Texte" },
    ],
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

/**
 * Board FinDesignProposition's Design as spec elements: the system Koklo proposed, to review; the window's sidebar
 * still lists the board's 14 screens in their three journeys, as the board draws them.
 */
export function finDesignPropositionEntities(client: string, year?: number) {
  return finDesignEntities(client, year).map((entity) =>
    entity.kind === SYSTEM_KIND ? { ...entity, data: finProposedSystem(year) } : entity,
  );
}

/**
 * The design system of board FinDesignPropositionAcceptee (KO-703): Koklo's proposal of 3 Feb., accepted by Léa (`lea`,
 * the id of whoever accepted it) the next morning, not sent to the client yet; with `sentBy`, sent to her the same day.
 */
export function finAcceptedSystem(lea: string, options: { sentBy?: string; year?: number } = {}) {
  const year = options.year ?? 2027;
  const system: DesignSystem = {
    ...finProposedSystem(year),
    state: "accepted",
    accepted: { by: lea, at: `${year}-02-04T09:00:00.000Z` },
    ...(options.sentBy ? { sent: { by: options.sentBy, at: `${year}-02-04T11:00:00.000Z` } } : {}),
  };
  return system;
}

/** Board FinDesignPropositionAcceptee's Design as spec elements: the accepted system and the board's 14 screens. */
export function finDesignAcceptedEntities(
  client: string,
  lea: string,
  options: { sentBy?: string; year?: number } = {},
) {
  return finDesignEntities(client, options.year).map((entity) =>
    entity.kind === SYSTEM_KIND ? { ...entity, data: finAcceptedSystem(lea, options) } : entity,
  );
}

/**
 * The design system of board FinDesignCharte (KO-704): Koklo's proposal of 3 Feb. (Prune, Fraunces and Inter, its 8
 * components), reviewed by Léa (`lea`), sent by Awa (`awa`) and validated by Marie (`client`) on the same day, as the
 * board's three steps show. Its usages and sizes are the board's.
 */
export function finCharteSystem(
  client: string,
  lea: string,
  awa: string,
  year = 2027,
): DesignSystem {
  const proposed = finProposedSystem(year);
  const usages: Record<string, string> = {
    Prune: "Boutons, titres, ce qui se touche",
    "Rose poudré": "Fonds de sélection, puces",
    Crème: "Fond des pages",
    Or: "Détails, jamais de texte",
    Encre: "Texte",
  };
  const { titles, text } = proposed.typography;
  return {
    ...proposed,
    state: "validated",
    colors: proposed.colors.map((color) => ({
      ...color,
      usage: usages[color.name] ?? color.usage,
    })),
    // The sizes the board gives (FinDesignCharte, FinDesignModifierTypo): titles 28 px, 23 px on a phone; text 15 px.
    typography: {
      titles: { ...titles, sizes: { phone: 23, desktop: 28 } },
      text: { ...text, sizes: { phone: 15, desktop: 15 } },
    },
    accepted: { by: lea, at: `${year}-02-03T11:00:00.000Z` },
    sent: { by: awa, at: `${year}-02-03T11:30:00.000Z` },
    validated: { by: client, at: `${year}-02-03T17:00:00.000Z` },
  };
}

/** Board FinDesignCharte's Design as spec elements: the validated charte and the board's 14 screens. */
export function finDesignCharteEntities(client: string, lea: string, awa: string, year?: number) {
  return finDesignEntities(client, year).map((entity) =>
    entity.kind === SYSTEM_KIND
      ? { ...entity, data: finCharteSystem(client, lea, awa, year) }
      : entity,
  );
}

/**
 * Board FinDesignListe's list (KO-707): the 15 screens Koklo proposed on 4 Feb. in its order, "Compte cliente" after
 * the confirmation, set aside by Léa ("pas de compte en v0.1.0"); the others are board FinDesign's 14, under the
 * numbers Koklo gave them (S-09 onwards take their FinDesign number once the list is validated). The list is to review.
 */
export function finScreenList(lea: string, year = 2027) {
  const at = (time: string) => `${year}-02-04T${time}:00.000Z`;
  const finished = finDesign(lea, year);
  const account: Screen = {
    id: "S-08",
    title: "Compte cliente",
    purpose: "Ses rendez-vous et ses coordonnées gardées.",
    journey: "P-resa",
    features: [],
    states: [],
    data: [],
    notes: {},
    state: "proposed",
    dismissed: { by: lea, at: at("10:30"), reason: "pas de compte en v0.1.0." },
  };
  const renumber = (id: string) => {
    const number = Number(id.slice(2));
    return number >= 8 ? `S-${String(number + 1).padStart(2, "0")}` : id;
  };
  // Koklo's order: the eight screens of Réserver, then "Votre rendez-vous", the salon's five, then the e-mails.
  const screens: Screen[] = [
    ...finished.screens.map(
      (screen): Screen => ({ ...screen, id: renumber(screen.id), state: "proposed" }),
    ),
    account,
  ].sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  const journeys: Journey[] = finished.journeys.map((journey) => ({
    ...journey,
    screens: [
      ...journey.screens.map(renumber),
      ...(journey.id === "P-resa" ? [account.id] : []),
    ].sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
  }));
  const list: Steps = { state: "proposed", proposed: { by: "koklo", at: at("09:00") } };
  return { list, screens, journeys };
}

/** Board FinDesignListe's Design as spec elements: the charte Marie validated, the supports and Koklo's list to review. */
export function finDesignListeEntities(client: string, lea: string, awa: string, year?: number) {
  const { supports } = finDesign(client, year);
  const { list, screens, journeys } = finScreenList(lea, year);
  return [
    { kind: SYSTEM_KIND, key: "system", data: finCharteSystem(client, lea, awa, year) },
    { kind: SUPPORTS_KIND, key: "supports", data: supports },
    { kind: SCREEN_LIST_KIND, key: "list", data: list },
    ...screens.map((screen) => ({ kind: SCREEN_KIND, key: screen.id, data: screen })),
    ...journeys.map((journey) => ({ kind: JOURNEY_KIND, key: journey.id, data: journey })),
  ];
}

/** S-15, new in v0.2.0 (board FinDesignV2): the client's loyalty points, after the booking. */
export function finLoyaltyScreen(): Screen {
  return {
    id: "S-15",
    title: "Vos points de fidélité",
    purpose: "Les points gagnés et la remise.",
    journey: "P-apres",
    features: ["F-029"],
    states: [],
    data: [],
    notes: {},
    state: "to_draw",
  };
}

/** A seed's spec element, with the version it is planned for when it is a screen. */
export interface PlannedEntity {
  readonly kind: string;
  readonly key: string;
  readonly data: unknown;
  readonly plannedFor?: string;
}

/**
 * Board FinDesign's Design planned by version (KO-708, boards FinDesignEcrans and FinDesignParcours): its 14 screens
 * planned for v0.1.0, and S-15 for v0.2.0 in the journey P-apres. With `built`, v0.1.0 is being built: its screens are
 * all validated by the client (board FinDesignV2).
 */
export function finDesignVersionEntities(
  client: string,
  /** `validated`: screens validated by the client beyond the board's three (S-04 on board FinMarieEcranValide). */
  options: { built?: boolean; year?: number; validated?: readonly string[] } = {},
): PlannedEntity[] {
  const loyalty = finLoyaltyScreen();
  return finDesignEntities(client, options.year)
    .map((entity): PlannedEntity => {
      if (entity.kind === SCREEN_KIND) {
        const screen = entity.data as Screen;
        return {
          ...entity,
          data:
            options.built || options.validated?.includes(screen.id)
              ? { ...screen, state: "validated" }
              : screen,
          plannedFor: "0.1.0",
        };
      }
      if (entity.kind === JOURNEY_KIND && entity.key === "P-apres") {
        const journey = entity.data as Journey;
        return { ...entity, data: { ...journey, screens: [...journey.screens, loyalty.id] } };
      }
      return entity;
    })
    .concat([{ kind: SCREEN_KIND, key: loyalty.id, data: loyalty, plannedFor: "0.2.0" }]);
}

/**
 * S-14 as v0.2.0 changes it (board FinDesignV2, "v0.2.0 · modifié"): the e-mails and SMS also show the loyalty points
 * the client earned; the rest stays.
 */
export function finEmailsChange(client: string, year?: number): Screen {
  const screen = finDesign(client, year).screens.find((item) => item.id === "S-14") as Screen;
  return { ...screen, data: ["Points de fidélité gagnés"], state: "validated" };
}

/**
 * S-04's sheet as board FinDesignFiche fills it (KO-709): the charte's components it uses ("Liste déroulante", not in
 * the charte yet, expected), its 9 exact texts in reading order, its states to code, the data it shows and what differs
 * on the phone and on the desktop.
 */
export function finSheetFields(): Pick<
  Screen,
  "components" | "texts" | "states" | "data" | "notes"
> {
  return {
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
}

/**
 * Board FinDesignFiche's Design (KO-709): board FinDesignParcours's, v0.1.0 being framed, the charte of board
 * FinDesignCharte, and S-04 "Chez Marie" with its sheet filled.
 */
export function finDesignFicheEntities(
  client: string,
  lea: string,
  awa: string,
  year?: number,
): PlannedEntity[] {
  return finDesignVersionEntities(client, { year }).map((entity) =>
    entity.kind === SYSTEM_KIND
      ? { ...entity, data: finCharteSystem(client, lea, awa, year) }
      : entity.kind === SCREEN_KIND && entity.key === "S-04"
        ? { ...entity, data: { ...(entity.data as Screen), ...finSheetFields() } }
        : entity,
  );
}
