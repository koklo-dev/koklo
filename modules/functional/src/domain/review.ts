/** What the Review counts of the Functional spec (KO-501, KO-502). Pure: the operations read, these rules count. */
import type { Reviewed } from "./spec.ts";

export interface ReviewCounts {
  readonly toReview: number;
  readonly reviewed: number;
  readonly total: number;
}

interface Proposable {
  readonly proposedBy?: "koklo";
  readonly toReview?: true;
  readonly reviewed?: Reviewed;
  readonly plannedFor: string | null;
}

/** A proposal's state in the Review: still to review, accepted as it was, or modified. */
export type ProposalState = "to_review" | Reviewed;

/**
 * How a person reviewed one of Koklo's proposals; null while it is to review or for a feature a person wrote. A
 * proposal kept before `reviewed` existed (KO-405) counts as accepted.
 */
export function reviewOf(feature: Omit<Proposable, "plannedFor">): Reviewed | null {
  if (feature.proposedBy !== "koklo" || feature.toReview === true) return null;
  return feature.reviewed ?? "accepted";
}

export const proposalStateOf = (feature: Omit<Proposable, "plannedFor">): ProposalState =>
  reviewOf(feature) ?? "to_review";

/**
 * The features Koklo proposed for `version`: those still to review, and those a person kept (they lose `toReview` and
 * keep `proposedBy`). A feature a person wrote is no proposal; one set aside is gone from the spec. `version` null: none.
 */
export function proposalsOf<Feature extends Proposable>(
  features: readonly Feature[],
  version: string | null,
): Feature[] {
  return features.filter(
    (feature) =>
      version !== null && feature.proposedBy === "koklo" && feature.plannedFor === version,
  );
}

export function reviewCounts(
  features: readonly Proposable[],
  version: string | null,
): ReviewCounts {
  const proposed = proposalsOf(features, version);
  const toReview = proposed.filter((feature) => feature.toReview === true).length;
  return { toReview, reviewed: proposed.length - toReview, total: proposed.length };
}

/** How the reviewed proposals were reviewed: accepted as they were, or modified (the banner of FinRelectureFin). */
export function reviewedHow(proposals: readonly Omit<Proposable, "plannedFor">[]) {
  const how = proposals.map(reviewOf);
  return {
    accepted: how.filter((item) => item === "accepted").length,
    modified: how.filter((item) => item === "modified").length,
  };
}

/** What a person reads and changes of a feature: a change there makes Koklo's proposal "modified" (KO-503). */
export const contentOf = (feature: {
  readonly title: string;
  readonly summary: string;
  readonly description: string;
  readonly criteria: readonly { readonly id: string; readonly text: string }[];
}) =>
  JSON.stringify([
    feature.title,
    feature.summary,
    feature.description,
    feature.criteria.map((item) => [item.id, item.text]),
  ]);
