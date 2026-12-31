import type { AiUsage } from "@koklo/domain";
import { DESIGN_ANSWERS } from "./design-answers.ts";
import { FUNCTIONAL_ANSWERS } from "./functional-answers.ts";

/** One recorded answer: the text for a text request, the JSON for a JSON request. */
export interface RecordedAnswer {
  readonly text: string;
  readonly json?: unknown;
  /**
   * JSON answers for a module's own instructions: the first entry whose `contains` appears in the framed prompt's
   * system text replaces `json` (the simulated AI answers each module's proposal in that module's terms).
   */
  readonly byInstructions?: readonly { readonly contains: string; readonly json: unknown }[];
  /** JSON computed from the framed prompt, when the answer depends on the data (one group among several). */
  readonly respond?: (prompt: { readonly system: string; readonly text: string }) => unknown;
}

/**
 * Answers recorded for the demo project ("Portail de réservation" of Salon Lumière), by AI usage (`trace.purpose`).
 * They are in French, the language of the demo world. A module adds its own with `new SimulatedLlm({ ... })`.
 */
export const RECORDED_ANSWERS: Readonly<Record<AiUsage, RecordedAnswer>> = {
  idea_space: {
    text: "Pour le portail de réservation du Salon Lumière, je propose de commencer par la prise de rendez-vous en ligne : choix de la prestation, de la coiffeuse et du créneau, puis confirmation par SMS. Les rappels la veille réduiront les rendez-vous manqués.",
  },
  spec_deliverables: {
    text: "Livrables proposés : parcours de réservation, gestion des créneaux par le salon, rappels automatiques.",
    json: {
      deliverables: [
        {
          title: "Parcours de réservation",
          summary: "Prestation, coiffeuse, créneau, confirmation.",
        },
        { title: "Planning du salon", summary: "Ouvrir, fermer et déplacer les créneaux." },
        { title: "Rappels automatiques", summary: "SMS la veille du rendez-vous." },
      ],
    },
  },
  baseline_summary: {
    text: "Version 1 : réservation en ligne des prestations du salon, planning des coiffeuses et rappels par SMS.",
  },
  ticket_breakdown: {
    text: "Découpage proposé : écran de choix de prestation, sélection du créneau, confirmation, envoi du rappel.",
    json: {
      tickets: [
        { title: "Choisir une prestation", estimate: 2 },
        { title: "Choisir un créneau disponible", estimate: 3 },
        { title: "Confirmer la réservation", estimate: 2 },
        { title: "Envoyer le rappel la veille", estimate: 2 },
      ],
    },
  },
};

/** For a purpose nobody recorded: a neutral answer, so the screen still shows something. */
export const DEFAULT_RECORDED_ANSWER: RecordedAnswer = {
  text: "Réponse simulée : aucune réponse n'est enregistrée pour cet usage.",
  json: {},
};

/**
 * The simulated answer to a Koklo proposal run (`trace.purpose` `koklo-proposal`, KO-204): the shared structured output,
 * in French like the rest of the demo world; and to a draft (`koklo-draft`, KO-702): the Design's system. Passed to `new SimulatedLlm(...)` by the development stack.
 */
export const KOKLO_PROPOSAL_ANSWERS: Readonly<Record<string, RecordedAnswer>> = {
  ...FUNCTIONAL_ANSWERS,
  ...DESIGN_ANSWERS,
  koklo_proposal: {
    text: "Proposition simulée.",
    json: {
      items: [
        {
          title: "Qui réserve",
          body: "Les clientes du salon, depuis leur téléphone.",
          why: "Sans public clair, le reste du besoin reste flou.",
        },
        {
          title: "Quand elles réservent",
          body: "Le soir et le week-end, hors des heures d'ouverture.",
          why: "Cela décide du rappel et de la confirmation.",
        },
      ],
      questions: ["Le salon prend-il déjà des rendez-vous par téléphone ?"],
      leftOut: [
        { title: "Paiement en ligne", reason: "Pas nécessaire pour une première version." },
      ],
    },
    // The Idea module's pages (KO-205): the title of an item is the id of a page.
    byInstructions: [
      {
        contains: "the idea of a software project",
        json: {
          items: [
            {
              title: "pour-qui",
              body: "Les clientes du salon, surtout sur téléphone, souvent entre deux rendez-vous.\n\nMarie et ses deux employées, qui voient le planning du jour.",
              why: "Le besoin parle de réservation en ligne : il faut dire qui réserve et qui gère le planning.",
            },
            {
              title: "objectifs",
              body: "Moitié moins de rendez-vous manqués dans six mois.\n\nUne heure de téléphone gagnée chaque jour.",
              why: "Le besoin vise les rendez-vous oubliés et le temps passé au téléphone.",
            },
            {
              title: "perimetre",
              body: "Pas de vente de produits en ligne dans cette version.\n\nPas de programme de fidélité pour l’instant.",
              why: "Garder la première version petite : le besoin ne parle que de réservation.",
            },
            {
              title: "concurrence",
              body: "Deux salons voisins prennent déjà les réservations en ligne, sans acompte.",
              why: "Savoir ce qui existe aide à décider ce qui distingue ce projet.",
            },
          ],
          questions: ["Le salon prend-il déjà des rendez-vous par téléphone ?"],
          leftOut: [],
        },
      },
      // The Team app's invitations (KO-302): the addresses of the sentence the demo suggests, and one person with no
      // address, so Koklo asks for it.
      {
        contains: "invite people to the team",
        json: {
          items: [
            {
              title: "lea@example.org",
              body: "designer",
              why: "La phrase dit « Léa en designer », à lea@example.org.",
            },
            {
              title: "karim@example.org",
              body: "dev",
              why: "La phrase dit « Karim en développeur », à karim@example.org.",
            },
          ],
          questions: ["Quelle est l'adresse e-mail de Nadia ?"],
          leftOut: [],
        },
      },
    ],
  },
};
