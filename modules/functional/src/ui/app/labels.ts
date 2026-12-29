import type { bindMessages } from "@koklo/kit";
import type { functionalMessages } from "../../messages.ts";
import type { FeatureState } from "./api.ts";

export type Messages = ReturnType<typeof bindMessages<typeof functionalMessages>>;

export const paginationLabels = (m: Messages, navigation: string) => ({
  navigation,
  previous: m["functional.page.previous"](),
  next: m["functional.page.next"](),
  page: (page: number) => m["functional.page.page"]({ page }),
});

/** `v0.2.0`, or "Later". */
export const versionLabel = (m: Messages, number: string | null) =>
  number === null ? m["functional.version.later"]() : `v${number}`;

/**
 * "À relire" (amber), "À cadrer" (amber: written, its version not frozen yet, as the boards of sprint 6 say it), "Figée"
 * (green): the word and its colour.
 */
export const STATES = {
  to_review: { label: "functional.feature.toReview", color: "var(--ko-amber-text)" },
  written: { label: "functional.feature.toFrame", color: "var(--ko-amber-text)" },
  frozen: { label: "functional.feature.frozen", color: "var(--ko-green-text)" },
} as const satisfies Record<FeatureState, { label: keyof Messages; color: string }>;
