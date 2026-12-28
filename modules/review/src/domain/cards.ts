import { REVIEWABLE_DELIVERABLES, type ReviewableDeliverable } from "@koklo/kit";

/**
 * The cards of the Review's home (boards FinRelecture, FinRelectureAccueilMilieu): one per deliverable of the framing
 * folder but Versions, and what each one says. Pure: the API gives the facts, the screen gives the words.
 */
export { REVIEWABLE_DELIVERABLES as REVIEW_DELIVERABLES };

export interface Counts {
  readonly toReview: number;
  readonly reviewed: number;
  readonly total: number;
  readonly proposedAt: string | null;
  /** The module's operations for the deliverable's page (KO-502), when it has them. */
  readonly groups: string | null;
  readonly acceptGroup: string | null;
  /** The module's operations over one proposal (KO-503), when it has them. */
  readonly proposal: string | null;
  readonly acceptProposal: string | null;
  readonly dismissProposal: string | null;
}

export interface ReviewFacts {
  /** The deliverables set aside for the version during the framing. */
  readonly dismissed: ReadonlySet<string>;
  /** The counts of each deliverable whose module takes part in the review and answered for the person. */
  readonly counts: ReadonlyMap<ReviewableDeliverable, Counts>;
}

const NONE: Counts = {
  toReview: 0,
  reviewed: 0,
  total: 0,
  proposedAt: null,
  groups: null,
  acceptGroup: null,
  proposal: null,
  acceptProposal: null,
  dismissProposal: null,
};

/** Every deliverable in the folder's order, with its counts, and how many proposals wait in all. */
export function reviewOf({ dismissed, counts }: ReviewFacts) {
  const deliverables = REVIEWABLE_DELIVERABLES.map((id) => ({
    id,
    takesPart: counts.has(id),
    dismissed: dismissed.has(id),
    ...(counts.get(id) ?? NONE),
  }));
  return {
    deliverables,
    // What is set aside for the version does not wait for anyone.
    toReview: deliverables
      .filter((line) => !line.dismissed)
      .reduce((sum, line) => sum + line.toReview, 0),
  };
}

export type CardState = "to_review" | "reviewed" | "nothing" | "dismissed";

interface Line {
  readonly takesPart: boolean;
  readonly dismissed: boolean;
  readonly toReview: number;
  readonly total: number;
}

/** Proposals to review, all reviewed, nothing to review, or set aside for the version (board wording in the catalog). */
export function cardStateOf(line: Line): CardState {
  if (line.dismissed) return "dismissed";
  if (line.toReview > 0) return "to_review";
  return line.total > 0 ? "reviewed" : "nothing";
}

/** A card opens its deliverable's page only when a module takes part in the review for it, and it is not set aside. */
export const opensPage = (line: Line): boolean => line.takesPart && !line.dismissed;
