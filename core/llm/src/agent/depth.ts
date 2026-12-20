/**
 * The proportion rule (KO-204): Koklo proposes what is useful, not everything possible. Shared by every module; a
 * module never sets its own numbers.
 * - `essential` ("L'essentiel"): the default, one call, at most 8 items.
 * - `complete` ("Complet"): on request, one call, at most 60 items.
 * "Aller plus loin" is not a depth: it is a new run (`proposalRequestOf` with `alreadyProposed`).
 */
export const PROPOSAL_DEPTHS = ["essential", "complete"] as const;
export type ProposalDepth = (typeof PROPOSAL_DEPTHS)[number];

export const DEFAULT_PROPOSAL_DEPTH: ProposalDepth = "essential";

export const PROPOSAL_MAX_ITEMS: Readonly<Record<ProposalDepth, number>> = {
  essential: 8,
  complete: 60,
};

export const isProposalDepth = (value: unknown): value is ProposalDepth =>
  (PROPOSAL_DEPTHS as readonly unknown[]).includes(value);

/** A request without depth gets the default; an unknown depth is refused rather than guessed. */
export function proposalDepthOf(value: unknown): ProposalDepth {
  if (value === undefined) return DEFAULT_PROPOSAL_DEPTH;
  if (!isProposalDepth(value)) throw new RangeError("Unknown proposal depth.");
  return value;
}
