import type { Criterion } from "./entities/index.ts";

/**
 * Canonical vocabulary of a feature's Markdown, shared by the emitter (which writes it as is) and
 * the parser (which recognizes it, with its tolerances: "e" for "è", typographic apostrophe).
 */
export const DESCRIPTION_TITLE = "Description";
export const CRITERIA_TITLE = "Critères d'acceptation";

/** Bold label of a step, per step type. */
export const STEP_LABEL_BY_TYPE: Record<Criterion["etapes"][number]["type"], string> = {
  etant_donne: "Étant donné",
  quand: "Quand",
  alors: "Alors",
  et: "Et",
};
