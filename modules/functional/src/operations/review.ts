import { defineOperation, Invalid, z } from "@koklo/kit";
import { FEATURE_KIND } from "../domain/spec.ts";
import { message } from "../messages.ts";
import {
  BaseVersion,
  dataOf,
  FeatureId,
  FeatureOut,
  featureOf,
  featureOut,
  lockSpec,
  refuseLocked,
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
