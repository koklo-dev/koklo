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
      { id: "desktop", priority: "then", width: 1280, clientValidates: true },
      { id: "tablet", priority: "excluded", width: 834, clientValidates: false },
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
    states: [],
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
