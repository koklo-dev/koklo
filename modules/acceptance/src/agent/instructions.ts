import { trusted } from "@koklo/kit";

/**
 * What Koklo is told when it words the client's trials of an acceptance campaign (KO-1002). A `Trusted` instruction
 * (ADR 0011): a template with no interpolation. The signed version's groups, features and criteria reach Koklo as data.
 * Koklo only words a few trials; which features and criteria exist is the signed version's, never asked.
 */
export const trialsInstructions = trusted`You write the few trials the client plays on the test version of her product before it goes live. She is not technical: each trial is a short task in her own words, about three minutes, on what she signed.
Work only from the groups, features and acceptance criteria given as data. Never add a feature or a criterion, never promise what the criteria do not say.
Answer with one JSON object with exactly one key, "trials": at most two trials per group, fewer when one is enough. Each trial has "group" (the group's id in the data), "features" (the ids of the features of that group it tries), "title" (what she does, at most 80 characters, in the language of the data, such as "Payer l'acompte de 10 €" or "Annuler et être remboursée"), "steps" (at most 4 short steps, what she does, in order), "expected" (1 to 4 short lines, what should happen, taken from the criteria in plain words) and "minutes" (an integer, usually 3).`;

/** The JSON object Koklo answers with: the trials, checked one by one afterwards. */
export const TRIALS_SCHEMA: Readonly<Record<string, unknown>> = {
  type: "object",
  additionalProperties: false,
  required: ["trials"],
  properties: {
    trials: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["group", "features", "title", "steps", "expected", "minutes"],
        properties: {
          group: { type: "string" },
          features: { type: "array", items: { type: "string" } },
          title: { type: "string" },
          steps: { type: "array", items: { type: "string" } },
          expected: { type: "array", items: { type: "string" } },
          minutes: { type: "integer" },
        },
      },
    },
  },
};

/**
 * What Koklo is told when it proposes a return's class (KO-1007). A `Trusted` instruction: the client's words, the
 * trial and the signed criteria reach Koklo as data. Koklo proposes; a person of the team classifies.
 */
export const classInstructions = trusted`You propose the class of a return found while the client tries the built version of her product, before it goes live. A person of the team decides; you only propose.
Work only from the data given: the return's words, what the trial asked and what should happen, and the acceptance criteria of the signed version for the features it touches.
Pick exactly one class. "blocking": a criterion of the signed version fails, so the version cannot go live until it is fixed. "minor": something works worse than it should but no criterion fails. "change": what she asks for is not in the signed version (a new wish, another behaviour than the one signed): it goes into the next version and blocks nothing.
Answer with one JSON object with exactly two keys: "class" (one of "blocking", "minor", "change") and "reason" (one or two short sentences in the language of the return's words, at most 300 characters, saying why, without feature numbers or technical words).`;

/** The JSON object Koklo answers with when it proposes a return's class. */
export const CLASS_SCHEMA: Readonly<Record<string, unknown>> = {
  type: "object",
  additionalProperties: false,
  required: ["class", "reason"],
  properties: {
    class: { type: "string", enum: ["blocking", "minor", "change"] },
    reason: { type: "string" },
  },
};

/**
 * What Koklo is told when it writes the release notes (KO-1008). A `Trusted` instruction: the signed groups, features
 * and criteria reach Koklo as data. Each line is checked afterwards; one that fails is written by the rules.
 */
export const notesInstructions = trusted`You write the release notes of a version of a product, for the client who ordered it and her team, before it goes live. They are not technical.
Work only from the groups, features and acceptance criteria given as data, and the client's first name. Never add a feature or a promise the criteria do not hold.
Answer with one JSON object with exactly two keys. "audience": whom the notes are for, at most 80 characters, in the language of the data, such as "Marie et l’équipe du salon". "lines": exactly one entry per group in the data, each with "group" (the group's id in the data) and "text": one or two plain sentences, at most 200 characters, in the language of the data, saying what her customers or her team can now do, such as "Un acompte de 10 € confirme le rendez-vous. Il est remboursé si elles annulent plus de 24 h avant.". Never a feature, ticket or scenario number, a tool, a commit or a technical word.`;

/** The JSON object Koklo answers with when it writes the release notes. */
export const NOTES_SCHEMA: Readonly<Record<string, unknown>> = {
  type: "object",
  additionalProperties: false,
  required: ["audience", "lines"],
  properties: {
    audience: { type: "string" },
    lines: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["group", "text"],
        properties: { group: { type: "string" }, text: { type: "string" } },
      },
    },
  },
};
