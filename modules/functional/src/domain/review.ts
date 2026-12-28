/** What the Review counts of the Functional spec (KO-501). Pure: the operation reads, this rule counts. */

export interface ReviewCounts {
  readonly toReview: number;
  readonly reviewed: number;
  readonly total: number;
}

/**
 * The features Koklo proposed for `version`: those still to review, and those a person kept (they lose `toReview` and
 * keep `proposedBy`). A feature a person wrote is no proposal; one set aside is gone from the spec. `version` null: none.
 */
export function reviewCounts(
  features: readonly {
    readonly proposedBy?: "koklo";
    readonly toReview?: true;
    readonly plannedFor: string | null;
  }[],
  version: string | null,
): ReviewCounts {
  const proposed = features.filter(
    (feature) =>
      version !== null && feature.proposedBy === "koklo" && feature.plannedFor === version,
  );
  const toReview = proposed.filter((feature) => feature.toReview === true).length;
  return { toReview, reviewed: proposed.length - toReview, total: proposed.length };
}
