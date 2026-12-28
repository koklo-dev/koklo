import { defineOperation, NotFound, type OperationContext, z } from "@koklo/kit";
import { byNumber } from "../domain/spec.ts";
import {
  FeatureId,
  FeatureOut,
  featureOf,
  featureOut,
  GroupId,
  GroupOut,
  type StoredFeature,
  signedNumbers,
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

/** A feature's state. "to_review" is what Koklo proposed and nobody kept yet (KO-405). */
const FeatureState = z.enum(["to_review", "written", "frozen"]);

export const PAGE_SIZE = 10;

export const listSpec = defineOperation({
  id: "functional.list",
  summary:
    'Lists the project\'s Functional spec: its groups in order, each with its feature and criteria counts, and its features (number, group, title, summary, criteria count, planned version, state). Filters: `group` (one group\'s features), `version` (only the features planned for that version, such as 0.2.0; "current" for the lowest unsigned one; "all" or nothing for every feature), and `page` with `pageSize` (10 by default, 0 for the groups and counts alone). `total` counts the features that match, on every page. Groups are always all listed, their counts following `version`. Also gives the project\'s versions.',
  permission: "functional.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    group: GroupId.optional(),
    version: z.union([z.enum(["current", "all"]), VersionNumber]).optional(),
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(0).max(100).optional(),
  }),
  output: z.object({
    canWrite: z.boolean(),
    versions: z.array(SpecVersion),
    /** The version the list is filtered on; null when it is not. */
    version: z.string().nullable(),
    groups: z.array(
      GroupOut.extend({
        featureCount: z.number().int(),
        criteriaCount: z.number().int(),
        state: z.enum(["empty", "written", "frozen"]),
        /** Holds a feature of a signed version, in any version shown: the group cannot be deleted. */
        signed: z.boolean(),
      }),
    ),
    features: z.array(
      z.object({
        id: z.string(),
        group: z.string(),
        title: z.string(),
        summary: z.string(),
        criteriaCount: z.number().int(),
        plannedFor: z.string().nullable(),
        state: FeatureState,
      }),
    ),
    total: z.number().int(),
    /** The page given back: the last one when the page asked for is past it. */
    page: z.number().int(),
    pageSize: z.number().int().nullable(),
  }),
  async run({ input, ctx }) {
    if (!(await worksOnIt(ctx))) {
      return {
        canWrite: false,
        versions: [],
        version: null,
        groups: [],
        features: [],
        total: 0,
        page: 1,
        pageSize: null,
      };
    }
    const [canWrite, versions, groups, all] = await Promise.all([
      ctx.can("functional.write"),
      ctx.spec.versions(),
      storedGroups(ctx),
      storedFeatures(ctx),
    ]);
    const version =
      input.version === "current"
        ? (versions.find((item) => item.current && !item.signed)?.number ?? null)
        : input.version === "all"
          ? null
          : (input.version ?? null);
    const signed = signedNumbers(versions);
    const isSigned = (feature: StoredFeature) => signed.has(feature.plannedFor ?? "");
    const shown = all
      .filter((feature) => version === null || feature.plannedFor === version)
      .sort(byNumber);
    const matching =
      input.group === undefined ? shown : shown.filter((feature) => feature.group === input.group);
    const pageSize = input.pageSize ?? (input.page === undefined ? undefined : PAGE_SIZE);
    const pages = pageSize ? Math.max(1, Math.ceil(matching.length / pageSize)) : 1;
    const page = Math.min(input.page ?? 1, pages);
    const features =
      pageSize === undefined ? matching : matching.slice((page - 1) * pageSize, page * pageSize);
    // A folder pushed to git with features and no group file still shows them, under its name.
    const orphans = [...new Set(all.map((feature) => feature.group))]
      .filter((id) => !groups.some((group) => group.id === id))
      .sort()
      .map((id) => ({ id, title: id, description: "", version: null }));
    return {
      canWrite,
      versions: [...versions],
      version,
      groups: [...groups, ...orphans].map((group) => {
        const own = shown.filter((feature) => feature.group === group.id);
        return {
          id: group.id,
          title: group.title,
          description: group.description,
          version: group.version,
          featureCount: own.length,
          criteriaCount: own.reduce((sum, feature) => sum + feature.criteria.length, 0),
          state:
            own.length === 0
              ? ("empty" as const)
              : own.every(isSigned)
                ? ("frozen" as const)
                : ("written" as const),
          signed: all.some((feature) => feature.group === group.id && isSigned(feature)),
        };
      }),
      features: features.map((feature) => ({
        id: feature.id,
        group: feature.group,
        title: feature.title,
        summary: feature.summary,
        criteriaCount: feature.criteria.length,
        plannedFor: feature.plannedFor,
        state: isSigned(feature) ? ("frozen" as const) : ("written" as const),
      })),
      total: matching.length,
      page,
      pageSize: pageSize ?? null,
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
    state: FeatureState,
  }),
  async run({ input, ctx }) {
    if (!(await worksOnIt(ctx))) throw new NotFound();
    const [canWrite, versions, feature] = await Promise.all([
      ctx.can("functional.write"),
      ctx.spec.versions(),
      featureOf(ctx, input.feature),
    ]);
    const state = signedNumbers(versions).has(feature.plannedFor ?? "")
      ? ("frozen" as const)
      : ("written" as const);
    return { canWrite, versions: [...versions], feature: featureOut(feature), state };
  },
});
