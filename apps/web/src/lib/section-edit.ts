import type { SpecOperation } from "@koklo/contract";

/** Longueur d'une section au plus (contrat). */
export const SECTION_MAX = 8000;

export const SECTION_EDIT = "Modifier";
export const SECTION_RESUME = "Reprendre mon brouillon";
export const SECTION_WRITE = "Écrire moi-même";
export const SECTION_SAVE = "Enregistrer la section";
export const SECTION_SAVING = "Enregistrement…";
export const SECTION_CANCEL = "Annuler";
export const SECTION_ACCEPT_EDITED = "Accepter la version modifiée";
export const SECTION_CANCEL_EDITED = "Annuler les modifications";
export const SECTION_EMPTY_TEXT = "Écrivez le texte de la section avant d'enregistrer.";
export const SECTION_STALE =
  "La section a changé depuis le début de votre modification. Enregistrer remplacera la version actuelle par votre texte.";
export const SECTION_DISCARD_TITLE = "Abandonner vos modifications ?";
export const SECTION_DISCARD_TEXT = "Le texte saisi ne sera pas enregistré.";
export const SECTION_KEEP = "Continuer la saisie";
export const SECTION_DISCARD = "Abandonner";

export const sectionEditorLabel = (title: string): string => `Texte de la section ${title}`;
export const tooLongText = (length: number): string =>
  `${length - SECTION_MAX} caractères de trop (${SECTION_MAX} au plus).`;

/** Raison qui empêche d'envoyer ce texte, sinon `null`. */
export function sectionIssueOf(markdown: string): string | null {
  const text = markdown.trim();
  if (!text) return SECTION_EMPTY_TEXT;
  return text.length > SECTION_MAX ? tooLongText(text.length) : null;
}

export type SectionDeliverable = "technical" | "security";

/** Opération sur une section ; sans `deliverable` : le document d'architecture. */
export const sectionOperation = (
  specId: string,
  change: { markdown: string } | { status: "validee" },
  deliverable?: SectionDeliverable,
): SpecOperation => ({
  kind: "doc.section.update",
  specId,
  ...change,
  ...(deliverable ? { deliverable } : {}),
});
