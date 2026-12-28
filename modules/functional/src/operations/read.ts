import { defineOperation, NotFound, type OperationContext, z } from "@koklo/kit";
import { byNumber, isIn } from "../domain/spec.ts";
import {
  FeatureId,
  FeatureOut,
  featureOf,
  featureOut,
  GroupOut,
  storedFeatures,
  storedGroups,
  VersionNumber,
} from "./shared.ts";

const SpecVersion = z.object({
  number: z.string(),
  current: z.boolean(),
  signed: z.boolean(),
});

/**
 * The spec being written is the agency's: the client side, who also holds `*.read`, is given nothing until a version is
 * submitted to them (sprint 6). `team.members` is what only the people who work on the project hold.
 */
const worksOnIt = (ctx: OperationContext) => ctx.can("team.members");

export const listSpec = defineOperation({
  id: "functional.list",
  summary:
    "Lists the project's Functional spec: its groups in order, each with its feature and criteria counts, and its features (number, group, title, summary, criteria count, planned version). With `version` (such as 0.1.0) only the features planned for that version or a lower one are listed and counted; groups are always all listed. Also gives the project's versions.",
  permission: "functional.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), version: VersionNumber.optional() }),
  output: z.object({
    canWrite: z.boolean(),
    versions: z.array(SpecVersion),
    groups: z.array(
      GroupOut.extend({ featureCount: z.number().int(), criteriaCount: z.number().int() }),
    ),
    features: z.array(
      z.object({
        id: z.string(),
        group: z.string(),
        title: z.string(),
        summary: z.string(),
        criteriaCount: z.number().int(),
        plannedFor: z.string().nullable(),
      }),
    ),
  }),
  async run({ input, ctx }) {
    if (!(await worksOnIt(ctx))) {
      return { canWrite: false, versions: [], groups: [], features: [] };
    }
    const [canWrite, versions, groups, all] = await Promise.all([
      ctx.can("functional.write"),
      ctx.spec.versions(),
      storedGroups(ctx),
      storedFeatures(ctx),
    ]);
    const { version } = input;
    const features = all
      .filter((feature) => version === undefined || isIn(feature.plannedFor, version))
      .sort(byNumber);
    // A folder pushed to git with features and no group file still shows them, under its name.
    const orphans = [...new Set(all.map((feature) => feature.group))]
      .filter((id) => !groups.some((group) => group.id === id))
      .sort()
      .map((id) => ({ id, title: id, description: "", version: null }));
    return {
      canWrite,
      versions: [...versions],
      groups: [...groups, ...orphans].map((group) => {
        const own = features.filter((feature) => feature.group === group.id);
        return {
          id: group.id,
          title: group.title,
          description: group.description,
          version: group.version,
          featureCount: own.length,
          criteriaCount: own.reduce((sum, feature) => sum + feature.criteria.length, 0),
        };
      }),
      features: features.map(({ id, group, title, summary, criteria, plannedFor }) => ({
        id,
        group,
        title,
        summary,
        criteriaCount: criteria.length,
        plannedFor,
      })),
    };
  },
});

export const getFeature = defineOperation({
  id: "functional.get",
  summary:
    "Gives one feature of the Functional spec by its number (such as F-001): title, summary, description, acceptance criteria, planned version, and `version`, to give back as baseVersion when changing it.",
  permission: "functional.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), feature: FeatureId }),
  output: z.object({
    canWrite: z.boolean(),
    versions: z.array(SpecVersion),
    feature: FeatureOut,
  }),
  async run({ input, ctx }) {
    if (!(await worksOnIt(ctx))) throw new NotFound();
    const [canWrite, versions, feature] = await Promise.all([
      ctx.can("functional.write"),
      ctx.spec.versions(),
      featureOf(ctx, input.feature),
    ]);
    return { canWrite, versions: [...versions], feature: featureOut(feature) };
  },
});
