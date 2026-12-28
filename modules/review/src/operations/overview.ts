import { REVIEWABLE_DELIVERABLES, z } from "@koklo/kit";

/**
 * `review.overview`, without its `run`: it asks every enabled module that takes part in the review (`review` in its
 * manifest) for its counts, and the Framing module for the deliverables set aside. A module only knows itself, so the
 * API implements it (`apps/api/src/operations/review.ts`), like the core's search asks every module's search.
 */
export const overviewSpec = {
  id: "review.overview",
  summary:
    "Gives what waits for the team's review in one version of a project (the current one unless `version` names another, such as 0.2.0): for each deliverable of the framing folder but Versions (functional, data, architecture, technical, security, design, quality), whether it takes part in the review yet, whether it is set aside for the version, and what Koklo proposed there (to review, reviewed, total, when Koklo last proposed), with the operations of its module that list its groups of proposals, accept a whole group, and read, accept or set aside one proposal; and how many proposals wait in all. The counts of one deliverable come from its own module (functional.reviewSummary for the Functional spec).",
  permission: "review.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    /** `0.2.0` or `v0.2.0`; the current version when left out. */
    version: z.string().trim().max(32).optional(),
  }),
  output: z.object({
    version: z.object({ number: z.string(), state: z.string() }),
    deliverables: z.array(
      z.object({
        id: z.enum(REVIEWABLE_DELIVERABLES),
        /** A module of this instance answers for it and the person may read its counts: its card opens. */
        takesPart: z.boolean(),
        /** Set aside for the version during the framing ("Not for this version"). */
        dismissed: z.boolean(),
        toReview: z.number().int(),
        reviewed: z.number().int(),
        total: z.number().int(),
        /** When Koklo last proposed there (ISO 8601); null if never. */
        proposedAt: z.string().nullable(),
        /** Its module's operation giving its groups and their proposals (KO-502); null: the page says the counts. */
        groups: z.string().nullable(),
        /** Its module's operation accepting a whole group; null when it has none. */
        acceptGroup: z.string().nullable(),
        /** Its module's operations over one proposal (KO-503): read it whole, accept it, set it aside; null: none. */
        proposal: z.string().nullable(),
        acceptProposal: z.string().nullable(),
        dismissProposal: z.string().nullable(),
      }),
    ),
    /** The proposals still to review in the deliverables not set aside. */
    toReview: z.number().int(),
  }),
} as const;

export type ReviewOverview = z.infer<typeof overviewSpec.output>;
export type ReviewLine = ReviewOverview["deliverables"][number];
