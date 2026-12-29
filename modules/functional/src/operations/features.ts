import { Conflict, defineOperation, Invalid, type OperationContext, z } from "@koklo/kit";
import { contentOf } from "../domain/review.ts";
import { FEATURE_KIND, nextFeatureId, numbered } from "../domain/spec.ts";
import { message } from "../messages.ts";
import {
  BaseVersion,
  CriterionText,
  Description,
  dataOf,
  FeatureId,
  FeatureOut,
  featureOf,
  featureOut,
  GroupId,
  groupOf,
  lockSpec,
  refuseDismissed,
  refuseLocked,
  Summary,
  Title,
  VersionNumber,
} from "./shared.ts";

/** What a signed or frozen version holds does not change. */
async function refuseChange(ctx: OperationContext, ...numbers: (string | null)[]): Promise<void> {
  const versions = await ctx.spec.versions();
  for (const number of numbers) refuseLocked(versions, number);
}

/** Two people adding a feature at the same moment take the same number: the second takes the next one. */
const NUMBER_TRIES = 5;

export const createFeature = defineOperation({
  id: "functional.createFeature",
  summary:
    "Adds a feature to a group of the Functional spec. Koklo numbers it (F-001…) and its criteria (C1…). Without plannedFor it takes the version the person's desktop follows (picked in the version badge), else the current version.",
  permission: "functional.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    group: GroupId,
    title: Title,
    summary: Summary.default(""),
    description: Description.default(""),
    /** One sentence each. */
    criteria: z.array(CriterionText).max(100).default([]),
    plannedFor: VersionNumber.optional(),
  }),
  output: z.object({ feature: FeatureOut }),
  async run({ input, ctx }) {
    await lockSpec(ctx, input.projectId);
    const group = await groupOf(ctx, input.group);
    const versions = await ctx.spec.versions();
    const addedIn = versions.find((item) => item.current)?.number;
    // A new feature takes the version the person's desktop follows, unless the client signed it (ADR 0003, KO-603).
    const followed = versions.find((item) => item.followed && !item.signed)?.number;
    const target = input.plannedFor ?? followed ?? addedIn ?? null;
    refuseLocked(versions, target);
    refuseDismissed(versions, target);
    let used = await ctx.spec.keys(FEATURE_KIND);
    for (let tries = 1; ; tries += 1) {
      const data = {
        id: nextFeatureId(used),
        group: group.id,
        title: input.title,
        summary: input.summary,
        description: input.description,
        ...numbered(input.criteria.map((text) => ({ text }))),
        ...(addedIn === undefined ? {} : { addedIn }),
      };
      try {
        await ctx.spec.write({
          op: "create",
          kind: FEATURE_KIND,
          data,
          ...(target === null ? {} : { plannedFor: target }),
        });
      } catch (error) {
        if (!(error instanceof Conflict) || tries >= NUMBER_TRIES) throw error;
        used = [...used, data.id];
        continue;
      }
      return { feature: featureOut(await featureOf(ctx, data.id)) };
    }
  },
  log: ({ output }) =>
    message("functional.log.featureCreated", {
      id: output.feature.id,
      title: output.feature.title,
    }),
});

export const updateFeature = defineOperation({
  id: "functional.updateFeature",
  summary:
    "Changes a feature of the Functional spec: title, summary, description, the whole list of acceptance criteria in order (keep each criterion's id; leave it out for a new one) or the version it is planned for. Only what you give changes. Changing the content of a feature Koklo proposed accepts it as modified. baseVersion is the feature's version you read: if it was saved since, nothing is written.",
  permission: "functional.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    feature: FeatureId,
    baseVersion: BaseVersion,
    title: Title.optional(),
    summary: Summary.optional(),
    description: Description.optional(),
    criteria: z
      .array(z.object({ id: z.string().max(8).optional(), text: CriterionText }))
      .max(100)
      .optional(),
    /** An unsigned version of the project (`0.2.0`), or null for "Later". */
    plannedFor: VersionNumber.nullable().optional(),
  }),
  output: z.object({ feature: FeatureOut, changed: z.boolean() }),
  async run({ input, ctx }) {
    // Freezing takes the same lock: a change is either in before the freeze or refused.
    await lockSpec(ctx, input.projectId);
    const current = await featureOf(ctx, input.feature);
    const stored = dataOf(current);
    const { nextCriterion: _, ...kept } = stored;
    const edited = {
      ...(input.criteria ? kept : stored),
      title: input.title ?? stored.title,
      summary: input.summary ?? stored.summary,
      description: input.description ?? stored.description,
      ...(input.criteria ? numbered(input.criteria, stored) : {}),
    };
    const moved = input.plannedFor !== undefined && input.plannedFor !== current.plannedFor;
    if (!moved && JSON.stringify(edited) === JSON.stringify(stored)) {
      return { feature: featureOut(current), changed: false };
    }
    // Koklo's proposal whose content a person changed, to review or reviewed already, counts as modified (KO-503).
    const data =
      current.proposedBy === "koklo" && contentOf(edited) !== contentOf(stored)
        ? (({ toReview: _, ...rest }) => ({ ...rest, reviewed: "modified" as const }))(edited)
        : edited;
    await refuseChange(ctx, current.plannedFor, moved ? (input.plannedFor as string | null) : null);
    if (moved) refuseDismissed(await ctx.spec.versions(), input.plannedFor as string | null);
    await ctx.spec.write({
      op: "update",
      kind: FEATURE_KIND,
      key: current.id,
      baseVersion: input.baseVersion,
      data,
      ...(moved ? { plannedFor: input.plannedFor as string | null } : {}),
    });
    return { feature: featureOut(await featureOf(ctx, current.id)), changed: true };
  },
  log: ({ output }) =>
    output.changed
      ? message("functional.log.featureSaved", {
          id: output.feature.id,
          title: output.feature.title,
        })
      : null,
  logWindowMinutes: 10,
});

export const moveFeature = defineOperation({
  id: "functional.moveFeature",
  summary: "Moves a feature to another group; it keeps its number.",
  permission: "functional.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    feature: FeatureId,
    baseVersion: BaseVersion,
    group: GroupId,
  }),
  output: z.object({ feature: FeatureOut, group: z.string(), changed: z.boolean() }),
  async run({ input, ctx }) {
    await lockSpec(ctx, input.projectId);
    const current = await featureOf(ctx, input.feature);
    const group = await groupOf(ctx, input.group);
    if (current.group === group.id) {
      return { feature: featureOut(current), group: group.title, changed: false };
    }
    await refuseChange(ctx, current.plannedFor);
    await ctx.spec.write({
      op: "update",
      kind: FEATURE_KIND,
      key: current.id,
      baseVersion: input.baseVersion,
      data: { ...dataOf(current), group: group.id },
    });
    return {
      feature: featureOut(await featureOf(ctx, current.id)),
      group: group.title,
      changed: true,
    };
  },
  log: ({ output }) =>
    output.changed
      ? message("functional.log.featureMoved", { id: output.feature.id, group: output.group })
      : null,
});

export const deleteFeature = defineOperation({
  id: "functional.deleteFeature",
  summary:
    "Deletes a feature with its criteria; its number is not given again. baseVersion is the feature's version you read.",
  permission: "functional.write",
  effect: "write",
  input: z.object({ projectId: z.uuid(), feature: FeatureId, baseVersion: BaseVersion }),
  output: z.object({ id: z.string(), title: z.string() }),
  async run({ input, ctx }) {
    await lockSpec(ctx, input.projectId);
    const current = await featureOf(ctx, input.feature);
    await refuseChange(ctx, current.plannedFor);
    await ctx.spec.write({
      op: "delete",
      kind: FEATURE_KIND,
      key: current.id,
      baseVersion: input.baseVersion,
    });
    return { id: current.id, title: current.title };
  },
  log: ({ output }) =>
    message("functional.log.featureDeleted", { id: output.id, title: output.title }),
});
