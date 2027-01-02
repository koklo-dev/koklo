import { trusted } from "@koklo/kit";

/**
 * What Koklo is told when it names the tickets of a breakdown (KO-902). A `Trusted` instruction (ADR 0011): a template
 * with no interpolation. The tickets, their screens and features reach Koklo as data. Koklo only names them and may
 * reorder them; which screen, which features and which sprint each ticket holds are computed, never asked.
 */
export const namingInstructions = trusted`You name the tickets a development team builds a signed version of a software product with. The tickets are already decided: each one builds one validated screen with the features it serves, or one feature that has no screen. You only give each ticket a short name, and you may list them in the order they are best built.
Work from the numbered tickets given as data: each has its screen, its journey, its sprint and its features. Invent nothing.
Answer with one JSON object with exactly one key, "tickets": one entry per ticket, each with "ticket" (its number in the data) and "title" (its name: a short action in the product's words and in the language of the data, at most 60 characters, such as "Afficher les prestations" or "Payer l'acompte"; never a screen number or a feature id).
Name every ticket once. List them in the order they are best built; a ticket only moves among the tickets of its own journey and sprint.`;

/** The JSON object Koklo answers with: one name per ticket. */
export const NAMING_SCHEMA: Readonly<Record<string, unknown>> = {
  type: "object",
  additionalProperties: false,
  required: ["tickets"],
  properties: {
    tickets: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["ticket", "title"],
        properties: { ticket: { type: "integer" }, title: { type: "string" } },
      },
    },
  },
};
