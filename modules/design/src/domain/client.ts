/**
 * The client's side of the design system (KO-703): where "La charte" stands for her and the words she types. Pure: the
 * operations read the spec and the requests, these functions decide.
 */
import type { DesignSystem } from "./spec.ts";

/** Where "La charte" stands for her: to validate, validated, or a change she asked for that waits for the team. */
export const CLIENT_SYSTEM_STATES = ["to_validate", "validated", "change_requested"] as const;
export type ClientSystemState = (typeof CLIENT_SYSTEM_STATES)[number];

/** The design system is with her: accepted by the team and sent to her, not validated yet. */
export const withClient = (system: DesignSystem | undefined): system is DesignSystem =>
  system?.state === "accepted" && system.sent !== undefined;

/** She reads it once it was sent to her: with her, or validated by her. */
export const sharedWithClient = (system: DesignSystem | undefined): system is DesignSystem =>
  system !== undefined &&
  ((system.state === "accepted" && system.sent !== undefined) ||
    (system.state === "validated" && system.validated !== undefined));

/** Her state of the design system, from the spec and whether a request of hers waits for the team. */
export function clientSystemState(system: DesignSystem, waiting: boolean): ClientSystemState {
  if (system.state === "validated") return "validated";
  return waiting ? "change_requested" : "to_validate";
}

const UNWANTED =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed here
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Her change request as stored and shown: the text as written, with its line breaks; control characters other than the
 * new line are dropped, and so are the invisible direction and zero-width characters that can reorder or hide what a
 * person reads; the ends are trimmed. Plain text, shown as plain text (the Functional spec's rule, KO-508).
 */
export function cleanChangeText(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(UNWANTED, "").trim();
}

/** Whether French elides before the agency's name: `l’équipe d’Atelier Lumière`. */
export const elisionOf = (name: string): "yes" | "no" =>
  /^[aeiouyhàâäéèêëîïôöùûü]/i.test(name.trim()) ? "yes" : "no";
