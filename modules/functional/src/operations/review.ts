import {
  defineOperation,
  defineReviewSummary,
  Invalid,
  NotFound,
  type OperationContext,
  z,
} from "@koklo/kit";
import { functionalRuns } from "../db/tables.ts";
import { reviewCounts } from "../domain/review.ts";
import { FEATURE_KIND } from "../domain/spec.ts";
import { message } from "../messages.ts";
import { worksOnIt } from "./read.ts";
import {
  BaseVersion,
  dataOf,
  FeatureId,
  FeatureOut,
  featureOf,
  featureOut,
  lockSpec,
  refuseLocked,
  storedFeatures,
} from "./shared.ts";

const input = z.object({ projectId: z.uuid(), feature: FeatureId, baseVersion: BaseVersion });

const notProposed = () =>
  new Invalid({ key: "functional.error.notProposed", message: "Not a feature to review" });

export const keepProposed = defineOperation({
  id: "functional.keepProposed",
  summary:
    "Keeps a feature Koklo proposed: it becomes a written feature. baseVersion is the feature's version you read.",
  permission: "functional.write",
  effect: "write",
  input,
  output: z.object({ feature: FeatureOut }),
  async run({ input, ctx }) {
    await lockSpec(ctx, input.projectId);
    const current = await featureOf(ctx, input.feature);
    if (!current.toReview) throw notProposed();
    refuseLocked(await ctx.spec.versions(), current.plannedFor);
    const { toReview: _, ...data } = dataOf(current);
    await ctx.spec.write({
      op: "update",
      kind: FEATURE_KIND,
      key: current.id,
      baseVersion: input.baseVersion,
      data,
    });
    return { feature: featureOut(await featureOf(ctx, current.id)) };
  },
  log: ({ output }) =>
    message("functional.log.featureKept", { id: output.feature.id, title: output.feature.title }),
});

export const dismissProposed = defineOperation({
  id: "functional.dismissProposed",
  summary:
    "Sets aside a feature Koklo proposed: it is removed from the spec (its number is not given again). baseVersion is the feature's version you read.",
  permission: "functional.write",
  effect: "write",
  input,
  output: z.object({ id: z.string(), title: z.string(), group: z.string() }),
  async run({ input, ctx }) {
    await lockSpec(ctx, input.projectId);
    const current = await featureOf(ctx, input.feature);
    if (!current.toReview) throw notProposed();
    refuseLocked(await ctx.spec.versions(), current.plannedFor);
    await ctx.spec.write({
      op: "delete",
      kind: FEATURE_KIND,
      key: current.id,
      baseVersion: input.baseVersion,
    });
    return { id: current.id, title: current.title, group: current.group };
  },
  log: ({ output }) =>
    message("functional.log.featureDismissed", { id: output.id, title: output.title }),
});

/** How many runs back Koklo's last writing is looked for: a run that wrote nothing (stopped, failed) is passed over. */
const RUNS_LOOKED_AT = 10;

/** When Koklo last wrote proposals in the project: the end of its latest run that wrote a group. */
async function lastProposedAt(ctx: Pick<OperationContext, "db">, projectId: string) {
  const runs = await ctx.db.select(functionalRuns, {
    where: { projectId },
    orderBy: [{ column: "createdAt", direction: "desc" }],
    limit: RUNS_LOOKED_AT,
  });
  const run = runs.find((item) => (item.groups ?? []).some((group) => group.written));
  return run ? run.updatedAt.toISOString() : null;
}

/**
 * `functional.reviewSummary` (KO-501): what the Review app's Functional card counts. The Functional module takes part in
 * the review (`review` in its manifest) with this operation.
 */
export const reviewSummary = defineReviewSummary({
  module: "functional",
  permission: "functional.read",
  summary:
    "Counts the features Koklo proposed for one version of the project (the current one unless `version` names another, such as 0.2.0): `toReview` (nobody kept them yet), `reviewed` (kept, as they were or modified), `total`, and `proposedAt`, when Koklo last wrote proposals. What the Review app shows on the Functional card.",
  async run({ input, ctx }) {
    if (!(await worksOnIt(ctx))) {
      return { version: null, toReview: 0, reviewed: 0, total: 0, proposedAt: null };
    }
    const [versions, features, proposedAt] = await Promise.all([
      ctx.spec.versions(),
      storedFeatures(ctx),
      lastProposedAt(ctx, input.projectId),
    ]);
    const asked = input.version?.replace(/^v/, "");
    const version =
      asked === undefined
        ? (versions.find((item) => item.current) ?? versions.at(-1))?.number
        : versions.find((item) => item.number === asked)?.number;
    if (asked !== undefined && version === undefined) {
      throw new NotFound({ message: `No version ${asked} in this project` });
    }
    return { version: version ?? null, ...reviewCounts(features, version ?? null), proposedAt };
  },
});
