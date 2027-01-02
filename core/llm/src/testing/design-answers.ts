import {
  CLASS_INSTRUCTIONS_MARK,
  classAnswer,
  NOTES_INSTRUCTIONS_MARK,
  notesAnswer,
  TRIALS_INSTRUCTIONS_MARK,
  trialsAnswer,
} from "./acceptance-answers.ts";
import { ARCHITECTURE_INSTRUCTIONS_MARK, architectureAnswer } from "./architecture-answers.ts";
import { DATA_INSTRUCTIONS_MARK, dataModelAnswer } from "./data-answers.ts";
import { DRAWING_INSTRUCTIONS_MARK, drawingFor } from "./mockups-answers.ts";
import type { RecordedAnswer } from "./recorded-answers.ts";
import { SUMMARY_INSTRUCTIONS_MARK, summaryAnswer } from "./summary-answers.ts";
import { TECHNICAL_INSTRUCTIONS_MARK, technicalAnswer } from "./technical-answers.ts";

/**
 * The simulated answers to Koklo's draft of a design system (KO-702, `trace.purpose` `koklo-draft`), for the demo
 * project, in French like the rest of the demo world: board FinDesignProposition's system (Prune from the salon's logo,
 * Fraunces and Inter, 8 components), and a soberer one when the person's direction asks for it ("plus sobre"); and to
 * Koklo's list of screens (KO-707): board FinDesignListe's 15 screens in 3 journeys.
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

/**
 * Board FinDesignListe's list (KO-707): 15 screens in 3 journeys, in the order Koklo proposes them. "Compte cliente"
 * comes after the confirmation; once Léa sets it aside and the list is validated, the 14 others are board FinDesign's.
 */
const screen = (title: string, journey: string, features: string[], purpose: string) => ({
  title,
  purpose,
  journey,
  features,
});
const RESA = "Réserver";
const APRES = "Après la réservation";
const SALON_SPACE = "Espace du salon";

const SCREENS = {
  journeys: [
    { title: RESA, description: "De l’accueil à la confirmation." },
    { title: APRES, description: "Ce que la cliente reçoit ensuite." },
    { title: SALON_SPACE, description: "Ce que voit l’équipe du salon." },
  ],
  screens: [
    screen("Accueil du salon", RESA, ["F-001"], "Le salon, ses horaires et « Réserver »."),
    screen("Prestations", RESA, ["F-001", "F-002", "F-003"], "La liste, avec la durée et le prix."),
    screen(
      "Détail d’une prestation",
      RESA,
      ["F-002", "F-014"],
      "Ce qui est compris, et « Choisir ».",
    ),
    screen(
      "Choix du créneau",
      RESA,
      ["F-004", "F-005", "F-006"],
      "La semaine, les heures libres, l’employée.",
    ),
    screen("Vos coordonnées", RESA, ["F-007"], "Nom, téléphone et e-mail, sans compte."),
    screen("Paiement de l’acompte", RESA, ["F-016", "F-011"], "L’acompte de 10 €, par Stripe."),
    screen("Confirmation", RESA, ["F-008", "F-012"], "Le rendez-vous, et l’ajout à l’agenda."),
    screen("Compte cliente", RESA, [], "Ses rendez-vous et ses coordonnées gardées."),
    screen(
      "Votre rendez-vous",
      APRES,
      ["F-009", "F-010", "F-015"],
      "Annuler ou déplacer depuis l’e-mail.",
    ),
    screen("Connexion de l’équipe", SALON_SPACE, ["F-027"], "Un lien reçu par e-mail."),
    screen("Agenda du jour", SALON_SPACE, ["F-023", "F-025"], "Par employée, heure par heure."),
    screen(
      "Bloquer un créneau",
      SALON_SPACE,
      ["F-024"],
      "Une pause, une formation, un jour fermé.",
    ),
    screen("Accès des employées", SALON_SPACE, ["F-028"], "Ajouter ou retirer une employée."),
    screen("Impression de la semaine", SALON_SPACE, ["F-026"], "Une page par jour."),
    screen("E-mails et SMS", APRES, ["F-008", "F-020", "F-021"], "Confirmation, reçu et rappels."),
  ],
};

export const DESIGN_ANSWERS: Readonly<Record<string, RecordedAnswer>> = {
  koklo_draft: {
    text: "Proposition simulée.",
    json: {},
    // The Design's instructions name the list of screens (KO-707) or the design system; the person's direction is in
    // the framed data (`user`). The Mockups' drawing (KO-805) is computed from the framed data; the data model (KO-1305)
    // is the salon's.
    respond: ({ system, text }) => {
      // The Acceptance module's proposals (sprint 10): the client's trials, a return's class, the release notes.
      if (system.includes(TRIALS_INSTRUCTIONS_MARK)) return trialsAnswer(text);
      if (system.includes(CLASS_INSTRUCTIONS_MARK)) return classAnswer(text);
      if (system.includes(NOTES_INSTRUCTIONS_MARK)) return notesAnswer(text);
      if (system.includes(DRAWING_INSTRUCTIONS_MARK)) {
        return drawingFor((JSON.parse(text) as { user?: string }).user ?? "");
      }
      // A deliverable's summary for the client (KO-1307): Marie's words of the boards.
      if (system.includes(SUMMARY_INSTRUCTIONS_MARK)) return summaryAnswer(system);
      // The Data module's proposal (KO-1305): the salon's 6 tables in 4 domains.
      if (system.includes(DATA_INSTRUCTIONS_MARK)) return dataModelAnswer(system);
      // The Technical module's proposal (KO-1308): the salon's stack, requirements and environments.
      if (system.includes(TECHNICAL_INSTRUCTIONS_MARK)) return technicalAnswer(system);
      // The Architecture module's proposal (KO-1310): the salon's components, one decision per settled choice.
      if (system.includes(ARCHITECTURE_INSTRUCTIONS_MARK)) return architectureAnswer(system, text);
      if (system.includes("list of screens")) return SCREENS;
      if (!system.includes("design system")) return {};
      const { user } = JSON.parse(text) as { user?: string };
      return /sobre/i.test(user ?? "") ? SOBER : SALON;
    },
  },
};
