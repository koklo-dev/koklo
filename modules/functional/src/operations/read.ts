import {
  defineOperation,
  type KitSpecVersion,
  NotFound,
  type OperationContext,
  z,
} from "@koklo/kit";
import { reviewOf } from "../domain/review.ts";
import { byNumber } from "../domain/spec.ts";
import { latestRun, RunOut } from "./run.ts";
import {
  FeatureId,
  FeatureOut,
  featureOf,
  featureOut,
  GroupId,
  GroupOut,
  lockedNumbers,
  type StoredFeature,
  stateOf,
  storedFeatures,
  storedGroups,
  VersionNumber,
} from "./shared.ts";

const SpecVersion = z.object({
  number: z.string(),
  current: z.boolean(),
  signed: z.boolean(),
  /** The Functional spec is frozen for it (KO-407): what it holds does not change until it is reopened. */
  frozen: z.boolean(),
  /** The Functional spec is set aside for it ("Not for this version"). */
  dismissed: z.boolean(),
});

const specVersions = (versions: readonly KitSpecVersion[]) =>
  versions.map(({ number, current, signed, deliverables }) => ({
    number,
    current,
    signed,
    frozen: deliverables?.functional === "frozen",
    dismissed: deliverables?.functional === "dismissed",
  }));

/**
 * The spec being written is the agency's: the client side, who also holds `*.read`, is given nothing until a version is
 * submitted to them (sprint 6). `team.members` is what only the people who work on the project hold.
 */
export const worksOnIt = (ctx: OperationContext) => ctx.can("team.members");

/** A feature's state (`stateOf`). */
export const FeatureState = z.enum(["to_review", "written", "frozen"]);

export const PAGE_SIZE = 10;

export const listSpec = defineOperation({
  id: "functional.list",
  summary:
    'Lists the project\'s Functional spec: its groups in order, each with its feature and criteria counts, and its features (number, group, title, summary, criteria count, planned version, state). Filters: `group` (one group\'s features), `version` (only the features planned for that version, such as 0.2.0; "current" for the lowest unsigned one; "all" or nothing for every feature), and `page` with `pageSize` (10 by default, 0 for the groups and counts alone). `total` counts the features that match, on every page. Groups are always all listed, their counts following `version`. Also gives the project\'s versions, how many features are still to review, and `proposal`, the latest run of functional.propose with its progress.',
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
        /** `reviewed`: it holds Koklo's proposals and every one of them was reviewed (KO-504). */
        state: z.enum(["empty", "to_review", "reviewed", "written", "frozen"]),
        /** Holds a feature of a signed or frozen version: it cannot be renamed or deleted. */
        locked: z.boolean(),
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
    /** The features Koklo proposed and nobody reviewed yet, in the version shown. */
    toReview: z.number().int(),
    /** The latest proposal run of the project (`functional.propose`); null when Koklo was never asked. */
    proposal: RunOut.nullable(),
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
        toReview: 0,
        proposal: null,
        page: 1,
        pageSize: null,
      };
    }
    const userId = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    const [canWrite, versions, groups, all, proposal] = await Promise.all([
      ctx.can("functional.write"),
      ctx.spec.versions(),
      storedGroups(ctx),
      storedFeatures(ctx),
      latestRun(ctx, input.projectId, userId),
    ]);
    const version =
      input.version === "current"
        ? (versions.find((item) => item.current && !item.signed)?.number ?? null)
        : input.version === "all"
          ? null
          : (input.version ?? null);
    const locked = lockedNumbers(versions);
    const isHeld = (feature: StoredFeature) => locked.has(feature.plannedFor ?? "");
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
      versions: specVersions(versions),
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
            // A frozen version has no group left to write.
            own.length === 0 && !locked.has(version ?? "")
              ? ("empty" as const)
              : own.every(isHeld)
                ? ("frozen" as const)
                : own.some((feature) => stateOf(feature, locked) === "to_review")
                  ? ("to_review" as const)
                  : own.some((feature) => reviewOf(feature) !== null)
                    ? ("reviewed" as const)
                    : ("written" as const),
          locked: all.some((feature) => feature.group === group.id && isHeld(feature)),
        };
      }),
      features: features.map((feature) => ({
        id: feature.id,
        group: feature.group,
        title: feature.title,
        summary: feature.summary,
        criteriaCount: feature.criteria.length,
        plannedFor: feature.plannedFor,
        state: stateOf(feature, locked),
      })),
      total: matching.length,
      toReview: shown.filter((feature) => stateOf(feature, locked) === "to_review").length,
      proposal,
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
    const state = stateOf(feature, lockedNumbers(versions));
    return { canWrite, versions: specVersions(versions), feature: featureOut(feature), state };
  },
});
