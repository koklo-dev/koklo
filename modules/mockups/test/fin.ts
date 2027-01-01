/**
 * Board FinMaquettesADessiner's project as the Design reads it (KO-801): the list of 14 screens validated on 4 February,
 * in 3 journeys, S-01 to S-03 validated by Marie, S-04 with her, S-05 drawn and to review, the others to draw; S-15 is
 * planned for v0.2.0; "Compte cliente" was set aside. Phone first, then desktop, no tablet.
 */
type State = "proposed" | "to_draw" | "to_review" | "with_client" | "validated";

const row = (id: string, title: string, journey: string, features: string[], state: State) => ({
  id,
  title,
  purpose: "",
  journey,
  features,
  state,
  dismissed: null as { reason: string; at: string } | null,
});

export const FIN_SCREENS = [
  row("S-01", "Accueil du salon", "P-resa", ["F-001"], "validated"),
  row("S-02", "Prestations", "P-resa", ["F-001", "F-002", "F-003"], "validated"),
  row("S-03", "Détail d’une prestation", "P-resa", ["F-002", "F-014"], "validated"),
  row("S-04", "Choix du créneau", "P-resa", ["F-004", "F-005", "F-006"], "with_client"),
  row("S-05", "Vos coordonnées", "P-resa", ["F-007"], "to_review"),
  row("S-06", "Paiement de l’acompte", "P-resa", ["F-016", "F-011"], "to_draw"),
  row("S-07", "Confirmation", "P-resa", ["F-008", "F-012"], "to_draw"),
  row("S-08", "Votre rendez-vous", "P-apres", ["F-009", "F-010", "F-015"], "to_draw"),
  row("S-09", "Connexion de l’équipe", "P-salon", ["F-027"], "to_draw"),
  row("S-10", "Agenda du jour", "P-salon", ["F-023", "F-025"], "to_draw"),
  row("S-11", "Bloquer un créneau", "P-salon", ["F-024"], "to_draw"),
  row("S-12", "Accès des employées", "P-salon", ["F-028"], "to_draw"),
  row("S-13", "Impression de la semaine", "P-salon", ["F-026"], "to_draw"),
  row("S-14", "E-mails et SMS", "P-apres", ["F-008", "F-020", "F-021"], "to_draw"),
];

/** S-15, new in v0.2.0, and the screen set aside from the list. */
export const LATER_SCREENS = [
  row("S-15", "Vos points de fidélité", "P-apres", ["F-029"], "to_draw"),
  {
    ...row("S-16", "Compte cliente", "P-resa", [], "to_draw"),
    dismissed: { reason: "Pas de compte en v0.1.0", at: "2027-02-04T10:00:00.000Z" },
  },
];

export const FIN_JOURNEYS = [
  {
    id: "P-resa",
    title: "Réserver",
    description: "De l’accueil à la confirmation.",
    position: 1,
    screens: ["S-01", "S-02", "S-03", "S-04", "S-05", "S-06", "S-07"],
    count: 7,
  },
  {
    id: "P-apres",
    title: "Après la réservation",
    description: "Ce que la cliente reçoit ensuite.",
    position: 2,
    screens: ["S-08", "S-14", "S-15"],
    count: 3,
  },
  {
    id: "P-salon",
    title: "Espace du salon",
    description: "Ce que voit l’équipe du salon.",
    position: 3,
    screens: ["S-09", "S-10", "S-11", "S-12", "S-13"],
    count: 5,
  },
];

export const FIN_SUPPORTS = [
  { id: "tablet", priority: "excluded", width: 768, clientValidates: false },
  { id: "desktop", priority: "then", width: 1440, clientValidates: true },
  { id: "phone", priority: "first", width: 390, clientValidates: true },
] as const;

/** What `design.brief` and `design.system` answer for board FinMaquettes' S-05 (the parts the check reads). */
export const S05_BRIEF = {
  texts: [],
  states: ["Message « téléphone mal écrit »"],
  features: [{ id: "F-007", title: "Coordonnées sans compte", criteria: 4 }],
};
export const S05_SYSTEM = {
  system: {
    colors: ["#4A2545", "#F3D9D6", "#FBF6F1", "#C08A3E", "#1D1B1F"].map((value) => ({ value })),
    typography: {
      titles: { font: "Fraunces", fallback: "Georgia" },
      text: { font: "Inter", fallback: "system-ui" },
    },
  },
};
