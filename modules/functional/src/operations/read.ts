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
  changeLineOf,
  dataOf,
  evolutionsOf,
  FeatureId,
  FeatureOut,
  featureAt,
  featureOut,
  GroupId,
  GroupOut,
  isLocked,
  lockedNumbers,
  rankOf,
  type StoredEvolution,
  type StoredFeature,
  stateOf,
  storedGroups,
  storedHistory,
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
    'Lists the project\'s Functional spec: its groups in order, each with its feature and criteria counts, and its features (number, group, title, summary, criteria count, planned version, state). Filters: `group` (one group\'s features), `version` (only the features planned for that version, such as 0.2.0, and those whose modification is planned for it, each as it will be in that version; "current" for the lowest unsigned one; "all" or nothing for every feature, each as it is in its own version), and `page` with `pageSize` (10 by default, 0 for the groups and counts alone). `total` counts the features that match, on every page. Groups are all listed, their counts following `version`, except, for one version, the groups that only hold features of other versions. Also gives the project\'s versions, how many features are still to review, and `proposal`, the latest run of functional.propose with its progress.',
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
        /** The versions a modification of it is planned for (KO-604), lowest first. */
        evolvedIn: z.array(z.string()),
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
    const versions = await ctx.spec.versions();
    const [canWrite, groups, { features: all, evolutions }, proposal] = await Promise.all([
      ctx.can("functional.write"),
      storedGroups(ctx),
      storedHistory(ctx, versions),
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
    const evolvedIn = (feature: StoredFeature) =>
      evolutionsOf(feature, evolutions, versions).map((item) => item.at);
    // A version's list holds what is new in it and what it modifies, each in its state at that version (KO-604).
    const modified = new Set<string>();
    const shown = all
      .flatMap((feature) => {
        if (version === null || feature.plannedFor === version) return [feature];
        if (!evolvedIn(feature).includes(version)) return [];
        modified.add(feature.id);
        return [featureAt(feature, evolutions, versions, version).feature];
      })
      .sort(byNumber);
    const stateIn = (feature: StoredFeature) =>
      modified.has(feature.id)
        ? locked.has(version ?? "")
          ? ("frozen" as const)
          : ("written" as const)
        : stateOf(feature, locked);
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
    // A group that holds features of other versions only is left out of a version's list (boards FinParFicheV2,
    // FinParFonctionnelV2); an empty group, or the one asked for, stays.
    const listed = [...groups, ...orphans].filter(
      (group) =>
        version === null ||
        group.id === input.group ||
        shown.some((feature) => feature.group === group.id) ||
        !all.some((feature) => feature.group === group.id),
    );
    return {
      canWrite,
      versions: specVersions(versions),
      version,
      groups: listed.map((group) => {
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
              : own.every((feature) => stateIn(feature) === "frozen")
                ? ("frozen" as const)
                : own.some((feature) => stateIn(feature) === "to_review")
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
        evolvedIn: evolvedIn(feature),
        state: stateIn(feature),
      })),
      total: matching.length,
      toReview: shown.filter((feature) => stateIn(feature) === "to_review").length,
      proposal,
      page,
      pageSize: pageSize ?? null,
    };
  },
});

/** A modification of the feature planned for a later version (KO-604), as the sheet says it. */
const PlannedChange = z.object({
  /** `0.2.0`. */
  version: z.string(),
  /** What it changes, in one line: its new title, summary, first criterion changed or description. */
  line: z.string(),
  /** The modification's version, to give back as `baseVersion` when changing or removing it. */
  revision: z.number().int(),
});

export const getFeature = defineOperation({
  id: "functional.get",
  summary:
    "Gives one feature of the Functional spec by its number (such as F-001): title, summary, description, acceptance criteria, planned version, and `version`, to give back as baseVersion when changing it. Also gives the modifications of it planned for later versions (`changes`, each with what it changes) and the versions a modification may still be planned for (`plannable`: above its own, neither signed nor frozen, without one yet). With `at` (such as 0.2.0, a version above the feature's), gives the feature as it will be in that version, its modifications applied: `version` is then that version's modification's (0 when none is planned there yet), to give back with functional.updateFeature's `forVersion`.",
  permission: "functional.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), feature: FeatureId, at: VersionNumber.optional() }),
  output: z.object({
    canWrite: z.boolean(),
    versions: z.array(SpecVersion),
    feature: FeatureOut,
    state: FeatureState,
    /** The version the feature is read at; null: as it is in its own version. */
    at: z.string().nullable(),
    changes: z.array(PlannedChange),
    plannable: z.array(z.string()),
  }),
  async run({ input, ctx }) {
    if (!(await worksOnIt(ctx))) throw new NotFound();
    const versions = await ctx.spec.versions();
    const [canWrite, { features, evolutions }] = await Promise.all([
      ctx.can("functional.write"),
      storedHistory(ctx, versions),
    ]);
    const feature = features.find((item) => item.id === input.feature);
    if (!feature) throw new NotFound({ message: `No feature ${input.feature} in this project` });
    const planned = evolutionsOf(feature, evolutions, versions);
    const changes = planned.map((item) => ({
      version: item.at,
      line: changeLineOf(previousOf(feature, planned, item), item),
      revision: item.revision,
    }));
    const base = rankOf(versions, feature.plannedFor);
    const plannable =
      feature.plannedFor === null
        ? []
        : versions
            .filter(
              (item, index) =>
                index > base &&
                !isLocked(item) &&
                item.deliverables?.functional !== "dismissed" &&
                !planned.some((change) => change.at === item.number),
            )
            .map((item) => item.number);
    const common = { canWrite, versions: specVersions(versions), changes, plannable };
    const at = input.at === feature.plannedFor ? undefined : input.at;
    if (at === undefined) {
      const state = stateOf(feature, lockedNumbers(versions));
      return { ...common, feature: featureOut(feature), state, at: null };
    }
    if (feature.plannedFor === null || rankOf(versions, at) <= base) {
      throw new NotFound({ message: `${feature.id} has no state in v${at}` });
    }
    const resolved = featureAt(feature, evolutions, versions, at);
    return {
      ...common,
      feature: featureOut({ ...resolved.feature, version: resolved.revision }),
      state: lockedNumbers(versions).has(at) ? ("frozen" as const) : ("written" as const),
      at,
    };
  },
});

/** What a planned modification starts from: the one planned below it, else the feature itself. */
function previousOf(
  feature: StoredFeature,
  planned: readonly StoredEvolution[],
  change: StoredEvolution,
) {
  return planned[planned.indexOf(change) - 1] ?? dataOf(feature);
}
