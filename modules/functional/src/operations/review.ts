import {
  defineReviewAcceptGroup,
  defineReviewAcceptProposal,
  defineReviewDismissProposal,
  defineReviewGroups,
  defineReviewProposal,
  defineReviewSummary,
  Invalid,
  type KitSpecVersion,
  NotFound,
  type OperationContext,
  z,
} from "@koklo/kit";
import { functionalRuns } from "../db/tables.ts";
import {
  contentOf,
  proposalStateOf,
  proposalsOf,
  reviewCounts,
  reviewedHow,
} from "../domain/review.ts";
import { byNumber, FEATURE_KIND, matches, nextCriterionNumber, numbered } from "../domain/spec.ts";
import { message } from "../messages.ts";
import { PAGE_SIZE, worksOnIt } from "./read.ts";
import {
  dataOf,
  featureOf,
  groupOf,
  isLocked,
  lockSpec,
  refuseDismissed,
  refuseLocked,
  storedFeatures,
  storedGroups,
} from "./shared.ts";

const notProposed = () =>
  new Invalid({ key: "functional.error.notProposed", message: "Not a feature to review" });

/**
 * `functional.acceptProposed` (KO-503): "Accepter" on a proposal's page of the Review, and saving its form. The proposal
 * is accepted as it is, or with the person's changes (it then counts as modified), and enters the version chosen in
 * `Prévu pour`. It replaces sprint 4's `functional.keepProposed`.
 */
export const acceptProposed = defineReviewAcceptProposal({
  module: "functional",
  permission: "functional.write",
  summary:
    "Accepts a feature Koklo proposed that is still to review: it stays Koklo's proposal and counts as reviewed. Give `plannedFor` to plan it for another unsigned version (0.2.0) or null for later; give `title`, `summary` or the whole `criteria` list (keep each criterion's id, leave it out for a new one) to accept it with your changes, and it counts as modified. baseVersion is the feature's version you read: if it was saved since, nothing is written.",
  async run({ input, ctx }) {
    await lockSpec(ctx, input.projectId);
    const current = await featureOf(ctx, input.proposal);
    if (!current.toReview) throw notProposed();
    const versions = await ctx.spec.versions();
    refuseLocked(versions, current.plannedFor);
    const moved = input.plannedFor !== undefined && input.plannedFor !== current.plannedFor;
    if (moved) {
      refuseLocked(versions, input.plannedFor ?? null);
      refuseDismissed(versions, input.plannedFor ?? null);
    }
    const { toReview: _, ...stored } = dataOf(current);
    const { nextCriterion: __, ...kept } = stored;
    const edited = {
      ...(input.criteria ? kept : stored),
      title: input.title ?? stored.title,
      summary: input.summary ?? stored.summary,
      ...(input.criteria ? numbered(input.criteria, stored) : {}),
    };
    const reviewed = contentOf(edited) === contentOf(current) ? "accepted" : "modified";
    await ctx.spec.write({
      op: "update",
      kind: FEATURE_KIND,
      key: current.id,
      baseVersion: input.baseVersion,
      data: { ...edited, reviewed },
      ...(moved ? { plannedFor: input.plannedFor ?? null } : {}),
    });
    const saved = await featureOf(ctx, current.id);
    return {
      id: saved.id,
      title: saved.title,
      plannedFor: saved.plannedFor,
      reviewed,
      version: saved.version,
    };
  },
  log: ({ output }) =>
    message(
      output.reviewed === "modified"
        ? "functional.log.featureAcceptedModified"
        : "functional.log.featureAccepted",
      { id: output.id, title: output.title },
    ),
});

export const dismissProposed = defineReviewDismissProposal({
  module: "functional",
  permission: "functional.write",
  summary:
    "Sets aside a feature Koklo proposed that is still to review: it is removed from the spec (its number is not given again). baseVersion is the feature's version you read.",
  async run({ input, ctx }) {
    await lockSpec(ctx, input.projectId);
    const current = await featureOf(ctx, input.proposal);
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
    const version = versionAsked(versions, input.version);
    return { version, ...reviewCounts(features, version), proposedAt };
  },
});

/** The version a review speaks of: the one asked (`0.2.0` or `v0.2.0`), else the current one; null with none. */
function versionAsked(versions: readonly KitSpecVersion[], asked: string | undefined) {
  const number = asked?.replace(/^v/, "");
  const version =
    number === undefined
      ? (versions.find((item) => item.current) ?? versions.at(-1))?.number
      : versions.find((item) => item.number === number)?.number;
  if (number !== undefined && version === undefined) {
    throw new NotFound({ message: `No version ${number} in this project` });
  }
  return version ?? null;
}

const NO_GROUPS = {
  version: null,
  proposedAt: null,
  toReview: 0,
  reviewed: 0,
  total: 0,
  accepted: 0,
  modified: 0,
  canAccept: false,
  groups: [],
  items: [],
  itemTotal: 0,
  page: 1,
};

/**
 * `functional.reviewGroups` (KO-502): the Functional page of the Review and its group pages. The groups holding one of
 * Koklo's proposals for the version, with what is reviewed, and the proposals of one group or those the words find.
 */
export const reviewGroups = defineReviewGroups({
  module: "functional",
  permission: "functional.read",
  summary:
    "Gives the review of the Functional spec for one version (the current one unless `version` names another): how many of Koklo's proposals are to review, reviewed (accepted as they were, or modified) and in all, when Koklo last proposed, and the groups holding a proposal with their own counts. With `group`, that group's proposals (number, title, summary, state: to_review, accepted or modified), ten a `page`, each with `reason`, why Koklo proposed it (null for a proposal made before Koklo gave its reasons); with `query`, the proposals whose number, title, summary or criteria hold the words, in every group. Features a person wrote are not proposals and are left out.",
  async run({ input, ctx }) {
    if (!(await worksOnIt(ctx))) return NO_GROUPS;
    const [versions, groups, features, proposedAt, canWrite] = await Promise.all([
      ctx.spec.versions(),
      storedGroups(ctx),
      storedFeatures(ctx),
      lastProposedAt(ctx, input.projectId),
      ctx.can("functional.write"),
    ]);
    const version = versionAsked(versions, input.version);
    const proposals = proposalsOf(features, version).sort(byNumber);
    const counts = reviewCounts(features, version);
    const words = input.query ?? "";
    const asked =
      input.group === undefined && words === ""
        ? []
        : proposals.filter(
            (feature) =>
              (input.group === undefined || feature.group === input.group) &&
              (words === "" || matches(feature, words)),
          );
    const page = Math.min(input.page ?? 1, Math.max(1, Math.ceil(asked.length / PAGE_SIZE)));
    return {
      version,
      proposedAt,
      ...counts,
      ...reviewedHow(proposals),
      canAccept: canWrite,
      groups: groups.flatMap((group) => {
        const own = proposals.filter((feature) => feature.group === group.id);
        if (own.length === 0) return [];
        const toReview = own.filter((feature) => feature.toReview === true).length;
        return [
          {
            id: group.id,
            title: group.title,
            description: group.description,
            toReview,
            reviewed: own.length - toReview,
            total: own.length,
          },
        ];
      }),
      items: asked.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((feature) => ({
        id: feature.id,
        group: feature.group,
        title: feature.title,
        summary: feature.summary,
        kind: "new" as const,
        state: proposalStateOf(feature),
        reason: feature.proposedWhy ?? null,
      })),
      itemTotal: asked.length,
      page,
    };
  },
});

/**
 * `functional.acceptGroup` (KO-502): `Accepter les N` of a group page. Every proposal still to review in the group and
 * planned for the version is accepted as it is, in one change under the spec's lock; a signed or frozen version
 * refuses it as it refuses any change.
 */
export const acceptGroup = defineReviewAcceptGroup({
  module: "functional",
  permission: "functional.write",
  summary:
    "Accepts, as they are, every feature Koklo proposed that is still to review in one group of the Functional spec and planned for one version (the current one unless `version` names another), in one change. They stay Koklo's proposals and count as accepted. Refused when that version is signed or its Functional spec frozen. Gives the group's title and how many were accepted (0 when none was left).",
  async run({ input, ctx }) {
    await lockSpec(ctx, input.projectId);
    const [versions, group, features] = await Promise.all([
      ctx.spec.versions(),
      groupOf(ctx, input.group),
      storedFeatures(ctx),
    ]);
    const version = versionAsked(versions, input.version);
    refuseLocked(versions, version);
    const waiting = proposalsOf(features, version)
      .filter((feature) => feature.group === group.id && feature.toReview === true)
      .sort(byNumber);
    for (const feature of waiting) {
      const { toReview: _, ...rest } = dataOf(feature);
      await ctx.spec.write({
        op: "update",
        kind: FEATURE_KIND,
        key: feature.id,
        baseVersion: feature.version,
        data: { ...rest, reviewed: "accepted" },
      });
    }
    return { group: group.title, accepted: waiting.length };
  },
  log: ({ output }) =>
    output.accepted > 0
      ? message("functional.log.groupAccepted", { group: output.group, count: output.accepted })
      : null,
});

/**
 * `functional.reviewProposal` (KO-503): a proposal's page in the Review. The feature whole with Koklo's reason, the
 * proposals of its group for the version in their order, and the versions it may enter.
 */
export const reviewProposal = defineReviewProposal({
  module: "functional",
  permission: "functional.read",
  summary:
    "Gives one feature Koklo proposed (such as F-016) for the Review: title, summary, acceptance criteria, planned version, state (to_review, accepted or modified), `reason` (why Koklo proposed it; null for a proposal made before Koklo gave its reasons) and `baseVersion`; its group with the group's proposals for the version (the current one unless `version` names another) in their order; and the versions it may be planned for. A feature a person wrote is not a proposal.",
  async run({ input, ctx }) {
    if (!(await worksOnIt(ctx))) throw new NotFound();
    const [versions, canWrite, feature, features] = await Promise.all([
      ctx.spec.versions(),
      ctx.can("functional.write"),
      featureOf(ctx, input.proposal),
      storedFeatures(ctx),
    ]);
    if (feature.proposedBy !== "koklo") {
      throw new NotFound({ message: `${input.proposal} is not a proposal of Koklo` });
    }
    const asked = input.version === undefined ? null : versionAsked(versions, input.version);
    const version = asked ?? feature.plannedFor ?? versionAsked(versions, undefined);
    const group = await groupOf(ctx, feature.group).catch(() => ({
      id: feature.group,
      title: feature.group,
    }));
    const siblings = proposalsOf(features, version)
      .filter((item) => item.group === feature.group)
      .sort(byNumber);
    // A proposal planned for later is shown among its group's, where it would stand.
    if (!siblings.some((item) => item.id === feature.id)) siblings.push(feature);
    siblings.sort(byNumber);
    return {
      version,
      canWrite,
      proposal: {
        id: feature.id,
        title: feature.title,
        summary: feature.summary,
        criteria: [...feature.criteria],
        nextCriterion: nextCriterionNumber(feature.criteria, feature.nextCriterion),
        plannedFor: feature.plannedFor,
        kind: "new" as const,
        state: proposalStateOf(feature),
        reason: feature.proposedWhy ?? null,
        baseVersion: feature.version,
      },
      group: { id: group.id, title: group.title },
      siblings: siblings.map((item) => ({ id: item.id, state: proposalStateOf(item) })),
      versions: versions
        .filter(
          (item) =>
            !isLocked(item) &&
            (item.deliverables?.functional !== "dismissed" || item.number === feature.plannedFor),
        )
        .map((item) => ({ number: item.number, current: item.current })),
    };
  },
});
