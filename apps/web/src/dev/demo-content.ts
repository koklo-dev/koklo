import type { AppColor } from "@koklo/ui";

/**
 * Sample data for the /dev/ui page, taken from the demo sheet (FinFiche). Development only: real screens get their
 * texts from the message catalogs (KO-013).
 */
export interface DemoFeature {
  id: string;
  name: string;
  version: string;
  change: "new" | "changed" | "retired" | null;
}

const names = [
  "Réserver un créneau",
  "Payer un acompte",
  "Annuler jusqu’à 24 h avant",
  "Recevoir un rappel par SMS",
  "Voir l’agenda du salon",
  "Suivre le tableau de bord",
  "Gagner des points de fidélité",
  "Choisir le montant de l’acompte",
];
const changes: DemoFeature["change"][] = ["new", "changed", null, null, "retired", null];

export const demoFeatures: DemoFeature[] = Array.from({ length: 24 }, (_, index) => ({
  id: `F-${String(index + 1).padStart(3, "0")}`,
  name: names[index % names.length] ?? "",
  version: index < 18 ? "v0.1.0" : "v0.2.0",
  change: changes[index % changes.length] ?? null,
}));

export const text = {
  title: "Composants communs",
  lead: "Ce que toutes les scènes réutilisent. Chaque composant à gauche en clair, à droite en sombre.",
  light: "Clair",
  dark: "Sombre",
  sections: {
    buttons: "Boutons",
    badges: "Badges",
    table: "Tableau et pagination",
    search: "Recherche",
    empty: "États vides",
    error: "Erreurs",
    loading: "Chargement",
    proposal: "Carte de proposition",
    dialog: "Dialogue de confirmation",
    tabs: "Onglets et choix",
    menu: "Menus et sélection",
    apps: "Une couleur par app",
  },
  buttons: {
    primary: "Valider la version 0.1.0",
    koklo: "Proposer avec Koklo",
    secondary: "Plus tard",
    quiet: "Modifier",
    danger: "Retirer Léa",
    close: "Fermer",
    more: "Plus d’actions",
  },
  badges: { new: "Nouveau", changed: "Modifié", retired: "Retiré", neutral: "en construction" },
  table: {
    label: "Fonctionnalités de v0.1.0",
    id: "Id",
    name: "Fonctionnalité",
    version: "Version",
    change: "Changement",
    opened: "Ouverte",
  },
  pagination: {
    navigation: "Pagination des fonctionnalités",
    previous: "Page précédente",
    next: "Page suivante",
    page: (page: number) => `Page ${page}`,
    range: ({ from, to, total }: { from: number; to: number; total: number }) =>
      `${from}–${to} sur ${total}`,
  },
  search: {
    label: "Rechercher une fonctionnalité",
    placeholder: "Rechercher",
    clear: "Effacer la recherche",
    noResult: (query: string) => `Aucune fonctionnalité pour « ${query} »`,
    noResultLead: "Elle n’est peut-être pas dans cette version.",
    ask: "Demander à Koklo",
    clearShort: "Effacer",
  },
  empty: {
    title: "Pas encore de tickets",
    description:
      "Les tickets se créent à partir de la version signée. Koklo les découpe, vous les relisez.",
    generate: "Générer les tickets",
    manual: "Créer à la main",
  },
  error: {
    title: "GitHub ne répond pas.",
    description: "Koklo réessaie dans 30 s. Vos changements sont gardés.",
    retry: "Réessayer",
  },
  loading: "Chargement des tickets",
  proposal: {
    context: "Fonctionnel › F-003 · Annuler un rendez-vous",
    kind: "Nouveau critère",
    body: "Après 24 h, le bouton explique pourquoi l’annulation est fermée et propose d’appeler le salon.",
    reason: "Marie a posé la question pendant la relecture du Fonctionnel.",
    note: "Rien ne change sans votre accord",
    labels: {
      dismiss: "Ignorer",
      edit: "Modifier",
      accept: "Appliquer",
      why: "Pourquoi Koklo le propose",
    },
  },
  dialog: {
    open: "Figer le Fonctionnel",
    title: "Figer le Fonctionnel pour v0.1.0 ?",
    description:
      "Les 7 fonctionnalités ne bougeront plus pour cette version. Un changement partira dans v0.2.0.",
    confirm: "Figer",
    cancel: "Annuler",
  },
  tabs: {
    view: "Vue",
    sheet: "Fiche",
    yaml: "YAML",
    sheetBody: "F-003 · Annuler un rendez-vous, prévue pour v0.1.0.",
    yamlBody: "id: F-003\ntitle: Annuler un rendez-vous\nversion: 0.1.0",
    ticket: "Parties du ticket",
    build: "À construire",
    session: "Session",
    pullRequest: "Pull request",
    history: "Historique",
    compare: "Comparaison",
    sideBySide: "Côte à côte",
    overlay: "Superposé",
  },
  menu: {
    environment: "Environnement",
    staging: "Recette",
    production: "Production",
    local: "Développement local",
    untracked: "non suivi",
  },
};

/** One colour per app, as on the boards; purple stays with Koklo. */
export const demoApps: { name: string; color: AppColor; icon: string }[] = [
  { name: "Idée", color: "yellow", icon: "lightbulb" },
  { name: "Relecture", color: "blue", icon: "rate_review" },
  { name: "Versions", color: "red", icon: "sell" },
  { name: "Tickets", color: "orange", icon: "confirmation_number" },
  { name: "Recette", color: "green", icon: "rocket_launch" },
  { name: "Livraison", color: "teal", icon: "cloud_done" },
  { name: "Équipe", color: "pink", icon: "group" },
  { name: "Qualité", color: "cyan", icon: "fact_check" },
];
