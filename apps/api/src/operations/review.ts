import type { FramingOverview } from "@koklo/framing";
import {
  type AnyModule,
  type AnyOperation,
  defineOperation,
  Forbidden,
  NotFound,
  type ReviewableDeliverable,
  type ReviewSummary,
} from "@koklo/kit";
import { type Counts, overviewSpec, reviewOf } from "@koklo/review";

/** The person may not read that module's counts there: its card stays closed, the others are still given. */
const isRefusal = (error: unknown) => error instanceof Forbidden || error instanceof NotFound;

/**
 * `review.overview` (KO-501): the framing's version and what is set aside (`framing.overview`), then each enabled module
 * that takes part in the review (`review` in its manifest) asked for its counts through the same pipeline (`ctx.call`),
 * so each one checks its own permission. The door has checked `review.read` on the project.
 */
export function reviewOperations(modules: readonly AnyModule[]): readonly AnyOperation[] {
  const taking = modules.flatMap((module) => (module.review ? [module.review] : []));
  const overview = defineOperation({
    ...overviewSpec,
    async run({ input, ctx }) {
      const framing = await ctx.call<FramingOverview>("framing.overview", {
        projectId: input.projectId,
        ...(input.version === undefined ? {} : { version: input.version }),
      });
      const number = framing.version.number;
      const counts = new Map<ReviewableDeliverable, Counts>();
      await Promise.all(
        taking.map(async (participation) => {
          const { deliverable, summary, groups, acceptGroup } = participation;
          try {
            const read = await ctx.call<ReviewSummary>(summary, {
              projectId: input.projectId,
              version: number,
            });
            counts.set(deliverable, {
              toReview: read.toReview,
              reviewed: read.reviewed,
              total: read.total,
              proposedAt: read.proposedAt,
              groups: groups ?? null,
              acceptGroup: acceptGroup ?? null,
              proposal: participation.proposal ?? null,
              acceptProposal: participation.acceptProposal ?? null,
              dismissProposal: participation.dismissProposal ?? null,
            });
          } catch (error) {
            // One deliverable that fails to answer leaves its card closed; the others still load.
            if (!isRefusal(error)) {
              ctx.log.error("review summary failed", { operation: summary, error: String(error) });
            }
          }
        }),
      );
      const dismissed = new Set<string>(
        framing.deliverables.filter((line) => line.state === "dismissed").map((line) => line.id),
      );
      return {
        version: { number, state: framing.version.state },
        ...reviewOf({ dismissed, counts }),
      };
    },
  });
  return [overview];
}
