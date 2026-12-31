import type { RecordedAnswer } from "./recorded-answers.ts";

/**
 * The simulated answers to Koklo's draft of a design system (KO-702, `trace.purpose` `koklo-draft`), for the demo
 * project, in French like the rest of the demo world: board FinDesignProposition's system (Prune from the salon's logo,
 * Fraunces and Inter, 8 components), and a soberer one when the person's direction asks for it ("plus sobre").
 */
const SALON = {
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
      phone: 28,
      desktop: 32,
      lineHeight: 1.15,
    },
    text: {
      font: "Inter",
      fallback: "system-ui",
      weight: 400,
      phone: 15,
      desktop: 16,
      lineHeight: 1.5,
    },
  },
  components: [
    {
      name: "Bouton principal",
      role: "L’action de l’écran",
      tokens: ["Prune", "Crème"],
      states: ["pressed", "disabled"],
    },
    {
      name: "Bouton secondaire",
      role: "Une action de plus, moins forte",
      tokens: ["Prune", "Crème"],
      states: ["pressed", "disabled"],
    },
    {
      name: "Champ de saisie",
      role: "Ce que la cliente écrit",
      tokens: ["Encre", "Rose poudré"],
      states: ["filled", "error"],
    },
    {
      name: "Case à cocher",
      role: "Accepter les conditions, recevoir un rappel",
      tokens: ["Prune"],
      states: ["checked", "disabled"],
    },
    {
      name: "Puce de jour",
      role: "Le jour du rendez-vous",
      tokens: ["Rose poudré", "Prune"],
      states: ["selected"],
    },
    {
      name: "Bouton d’heure",
      role: "Un créneau libre",
      tokens: ["Prune", "Crème"],
      states: ["selected", "disabled"],
    },
    {
      name: "Barre d’étapes",
      role: "Où en est la réservation",
      tokens: ["Prune", "Rose poudré"],
      states: ["done", "current"],
    },
    {
      name: "Carte de prestation",
      role: "Une prestation, sa durée et son prix",
      tokens: ["Crème", "Encre", "Or"],
      states: ["selected"],
    },
  ],
  supports: [
    { id: "phone", priority: "first", width: 390, clientValidates: true },
    { id: "desktop", priority: "then", width: 1440, clientValidates: true },
    { id: "tablet", priority: "excluded", width: 768, clientValidates: false },
  ],
  sample: { title: "Choisissez un créneau", text: "Coupe femme · 45 min · 38 €" },
  why: [
    "Le prune vient du logo que Marie a déposé avec l’idée.",
    "Un titre avec empattement donne le ton d’un salon, le texte reste très lisible.",
    "Téléphone d’abord : 8 clientes sur 10 réservent depuis leur téléphone (idée, page « Pour qui »).",
    "8 composants suffisent pour les 28 fonctionnalités de v0.1.0.",
  ],
};

const SOBER = {
  ...SALON,
  colors: [
    { name: "Prune", value: "#4A2545", usage: "Repris du logo, pour l’action seulement" },
    { name: "Gris perle", value: "#ECEAE8", usage: "Fonds de sélection" },
    { name: "Blanc", value: "#FFFFFF", usage: "Fond des pages" },
    { name: "Gris", value: "#6B6670", usage: "Textes secondaires" },
    { name: "Encre", value: "#1D1B1F", usage: "Texte" },
  ],
  typography: {
    titles: {
      font: "Inter",
      fallback: "system-ui",
      weight: 600,
      phone: 26,
      desktop: 30,
      lineHeight: 1.2,
    },
    text: SALON.typography.text,
  },
  why: [
    "Plus sobre, comme demandé : une seule couleur forte, le prune du logo, réservée aux actions.",
    "Une seule police, Inter, pour les titres et le texte : moins de caractère, plus de calme.",
    "Téléphone d’abord : 8 clientes sur 10 réservent depuis leur téléphone (idée, page « Pour qui »).",
    "Les mêmes 8 composants : les fonctionnalités n’ont pas changé.",
  ],
};

export const DESIGN_ANSWERS: Readonly<Record<string, RecordedAnswer>> = {
  koklo_draft: {
    text: "Proposition simulée.",
    json: {},
    // The Design's instructions name the design system; the person's direction is in the framed data (`user`).
    respond: ({ system, text }) => {
      if (!system.includes("design system")) return {};
      const { user } = JSON.parse(text) as { user?: string };
      return /sobre/i.test(user ?? "") ? SOBER : SALON;
    },
  },
};
