import type { AiUsage } from "@koklo/domain";

/** One recorded answer: the text for a text request, the JSON for a JSON request. */
export interface RecordedAnswer {
  readonly text: string;
  readonly json?: unknown;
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
