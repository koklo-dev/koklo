import { z } from "zod";
import type { MessageRef, OperationContext } from "./context.ts";
import { DELIVERABLES, type Deliverable } from "./deliverables.ts";
import {
  defineOperation,
  type Operation,
  type OperationLogArgs,
  type OperationRunArgs,
} from "./operation.ts";

/**
 * The Review (KO-501): Koklo proposes, the team decides. A module whose deliverable Koklo writes proposals for takes part
 * in the Review app by declaring `review` in its definition: its deliverable, and the read operation that counts its
 * proposals for a version, made with `defineReviewSummary`. The Review reads the declared modules only, so a deliverable
 * joins it without the `review` module changing.
 */
export const REVIEW_SUMMARY_OPERATION_NAME = "reviewSummary";
/** The read operation that gives a deliverable's groups and their proposals (KO-502). */
export const REVIEW_GROUPS_OPERATION_NAME = "reviewGroups";
/** The write operation that accepts every proposal still to review in a group (KO-502). */
export const REVIEW_ACCEPT_GROUP_OPERATION_NAME = "acceptGroup";

/** The deliverables that may take part: every one of the framing folder but Versions, which holds no proposal. */
export const REVIEWABLE_DELIVERABLES = DELIVERABLES.filter(
  (id): id is Exclude<Deliverable, "versions"> => id !== "versions",
);
export type ReviewableDeliverable = Exclude<Deliverable, "versions">;

export interface ReviewParticipation {
  /** The deliverable of the framing folder the module writes (`functional`). */
  readonly deliverable: ReviewableDeliverable;
  /** The module's own read operation that counts its proposals, made with `defineReviewSummary`. */
  readonly summary: string;
  /**
   * Its read operation that gives the deliverable's groups and their proposals, made with `defineReviewGroups` (KO-502):
   * the Review then opens the deliverable's page with them. Without it the page says the counts only.
   */
  readonly groups?: string;
  /** Its write operation that accepts a whole group, made with `defineReviewAcceptGroup` (KO-502). */
  readonly acceptGroup?: string;
}

export const reviewSummaryInput = z.object({
  projectId: z.uuid(),
  /** `0.2.0` or `v0.2.0`; the current version when left out. */
  version: z.string().trim().max(32).optional(),
});

export const reviewSummaryOutput = z.object({
  /** The version counted (`0.1.0`); null when the project has none. */
  version: z.string().nullable(),
  /** What Koklo proposed for the version that nobody reviewed yet. */
  toReview: z.number().int().min(0),
  /** What Koklo proposed for the version and a person accepted (as it was or modified). */
  reviewed: z.number().int().min(0),
  /** Everything Koklo proposed for the version that is still there: to review plus reviewed. */
  total: z.number().int().min(0),
  /** When Koklo last proposed for the project (ISO 8601), to say "proposées par Koklo ce matin"; null if never. */
  proposedAt: z.string().nullable(),
});

export type ReviewSummaryInput = z.output<typeof reviewSummaryInput>;
export type ReviewSummary = z.output<typeof reviewSummaryOutput>;

export interface ReviewSummaryDefinition<ModuleId extends string> {
  readonly module: ModuleId;
  /** Usually `<module>.read`: the counts are what the person may read. */
  readonly permission: string;
  readonly summary?: string;
  run(
    args: OperationRunArgs<ReviewSummaryInput, OperationContext>,
  ): Promise<z.input<typeof reviewSummaryOutput>>;
}

/** The `<module>.reviewSummary` operation: a read with the shared input and output, so the Review can call it. */
export function defineReviewSummary<const ModuleId extends string>(
  definition: ReviewSummaryDefinition<ModuleId>,
): Operation<
  `${ModuleId}.${typeof REVIEW_SUMMARY_OPERATION_NAME}`,
  typeof reviewSummaryInput,
  typeof reviewSummaryOutput
> {
  return defineOperation({
    id: `${definition.module}.${REVIEW_SUMMARY_OPERATION_NAME}` as const,
    summary:
      definition.summary ??
      `Counts what Koklo proposed in ${definition.module} for one version of a project (the current one unless \`version\` names another): to review, reviewed, total, and when Koklo last proposed.`,
    permission: definition.permission,
    input: reviewSummaryInput,
    output: reviewSummaryOutput,
    effect: "read",
    run: definition.run,
  });
}

const SearchWords = z.string().trim().max(200);

export const reviewGroupsInput = reviewSummaryInput.extend({
  /** One group's proposals, ten a page. */
  group: z.string().min(1).max(120).optional(),
  /** The proposals whose number, title, summary or criteria hold these words, in every group (proposals only). */
  query: SearchWords.optional(),
  page: z.number().int().min(1).optional(),
});

const reviewCountsOutput = {
  toReview: z.number().int().min(0),
  reviewed: z.number().int().min(0),
  total: z.number().int().min(0),
};

export const reviewGroupsOutput = z.object({
  /** The version shown (`0.1.0`); null when the project has none. */
  version: z.string().nullable(),
  /** When Koklo last proposed for the project (ISO 8601); null if never. */
  proposedAt: z.string().nullable(),
  ...reviewCountsOutput,
  /** Of the reviewed proposals: accepted as they were, and modified. */
  accepted: z.number().int().min(0),
  modified: z.number().int().min(0),
  /** The person may accept proposals (a signed or frozen version still refuses it, saying why). */
  canAccept: z.boolean(),
  /** The groups holding a proposal for the version, in their order, with their counts. */
  groups: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      description: z.string(),
      ...reviewCountsOutput,
    }),
  ),
  /** The page of proposals asked for (a group's, or those the words find); empty when neither was asked. */
  items: z.array(
    z.object({
      id: z.string(),
      group: z.string(),
      title: z.string(),
      summary: z.string(),
      /** A new element; sprint 6 adds the changes Koklo proposes to an existing one. */
      kind: z.enum(["new"]),
      state: z.enum(["to_review", "accepted", "modified"]),
    }),
  ),
  /** The proposals asked for, on every page. */
  itemTotal: z.number().int().min(0),
  /** The page given back: the last one when the page asked for is past it. */
  page: z.number().int().min(1),
});

export type ReviewGroupsInput = z.output<typeof reviewGroupsInput>;
export type ReviewGroups = z.output<typeof reviewGroupsOutput>;

export interface ReviewGroupsDefinition<ModuleId extends string> {
  readonly module: ModuleId;
  readonly permission: string;
  readonly summary?: string;
  run(
    args: OperationRunArgs<ReviewGroupsInput, OperationContext>,
  ): Promise<z.input<typeof reviewGroupsOutput>>;
}

/** The `<module>.reviewGroups` operation: a read with the shared input and output, so the Review can call it. */
export function defineReviewGroups<const ModuleId extends string>(
  definition: ReviewGroupsDefinition<ModuleId>,
): Operation<
  `${ModuleId}.${typeof REVIEW_GROUPS_OPERATION_NAME}`,
  typeof reviewGroupsInput,
  typeof reviewGroupsOutput
> {
  return defineOperation({
    id: `${definition.module}.${REVIEW_GROUPS_OPERATION_NAME}` as const,
    summary:
      definition.summary ??
      `Gives the groups of what Koklo proposed in ${definition.module} for one version, with their counts, and the proposals of one \`group\` or those found by \`query\`, ten a \`page\`.`,
    permission: definition.permission,
    input: reviewGroupsInput,
    output: reviewGroupsOutput,
    effect: "read",
    run: definition.run,
  });
}

export const reviewAcceptGroupInput = z.object({
  projectId: z.uuid(),
  group: z.string().min(1).max(120),
  /** `0.2.0` or `v0.2.0`: the proposals planned for it; the current version when left out. */
  version: z.string().trim().max(32).optional(),
});

export const reviewAcceptGroupOutput = z.object({
  /** The group's title. */
  group: z.string(),
  /** How many proposals were accepted. */
  accepted: z.number().int().min(0),
});

export type ReviewAcceptGroupInput = z.output<typeof reviewAcceptGroupInput>;
export type ReviewAcceptGroup = z.output<typeof reviewAcceptGroupOutput>;

export interface ReviewAcceptGroupDefinition<ModuleId extends string> {
  readonly module: ModuleId;
  /** Usually `<module>.write`. */
  readonly permission: string;
  readonly summary?: string;
  run(
    args: OperationRunArgs<ReviewAcceptGroupInput, OperationContext>,
  ): Promise<z.input<typeof reviewAcceptGroupOutput>>;
  /** Its entry in the activity log: every write leaves one (ADR 0005). */
  log(args: OperationLogArgs<ReviewAcceptGroupInput, ReviewAcceptGroup>): MessageRef | null;
}

/** The `<module>.acceptGroup` operation: a write with the shared input and output, so the Review can call it. */
export function defineReviewAcceptGroup<const ModuleId extends string>(
  definition: ReviewAcceptGroupDefinition<ModuleId>,
): Operation<
  `${ModuleId}.${typeof REVIEW_ACCEPT_GROUP_OPERATION_NAME}`,
  typeof reviewAcceptGroupInput,
  typeof reviewAcceptGroupOutput
> {
  return defineOperation({
    id: `${definition.module}.${REVIEW_ACCEPT_GROUP_OPERATION_NAME}` as const,
    summary:
      definition.summary ??
      `Accepts, as they are, every proposal of Koklo still to review in one group of ${definition.module}, in one change.`,
    permission: definition.permission,
    input: reviewAcceptGroupInput,
    output: reviewAcceptGroupOutput,
    effect: "write",
    run: definition.run,
    log: definition.log,
  });
}

interface DeclaredOperation {
  readonly id: string;
  readonly effect: string;
  readonly input: unknown;
  readonly output: unknown;
}

/** What `review` may name, and the helper that makes each. */
const SHAPES = {
  summary: {
    effect: "read",
    input: reviewSummaryInput,
    output: reviewSummaryOutput,
    says: "counts the module's proposals for the review: declare it with defineReviewSummary({ module, permission, run })",
  },
  groups: {
    effect: "read",
    input: reviewGroupsInput,
    output: reviewGroupsOutput,
    says: "gives the module's groups of proposals for the review: declare it with defineReviewGroups({ module, permission, run })",
  },
  acceptGroup: {
    effect: "write",
    input: reviewAcceptGroupInput,
    output: reviewAcceptGroupOutput,
    says: "accepts a group of proposals for the review: declare it with defineReviewAcceptGroup({ module, permission, run })",
  },
} as const;

/** A module's `review` names its own operations, each made with its helper (`defineReviewSummary`…). */
export function reviewIssues(module: {
  readonly id: string;
  readonly review?: Partial<Record<keyof typeof SHAPES, string>> | undefined;
  readonly operations: readonly DeclaredOperation[];
}): string[] {
  const { review } = module;
  if (review === undefined) return [];
  return (Object.keys(SHAPES) as (keyof typeof SHAPES)[]).flatMap((role) => {
    const id = review[role];
    if (id === undefined) return [];
    const op = module.operations.find((item) => item.id === id);
    if (op === undefined) {
      return [
        `Module ${module.id} takes part in the review with ${id}, which is not one of its operations.`,
      ];
    }
    const shape = SHAPES[role];
    if (op.effect === shape.effect && op.input === shape.input && op.output === shape.output)
      return [];
    return [`Operation ${op.id} ${shape.says}.`];
  });
}

/** Two enabled modules cannot both answer for one deliverable. */
export function reviewDuplicateIssues(
  modules: readonly { readonly id: string; readonly review?: { readonly deliverable: string } }[],
): string[] {
  const seen = new Map<string, string>();
  const issues: string[] = [];
  for (const module of modules) {
    const deliverable = module.review?.deliverable;
    if (deliverable === undefined) continue;
    const first = seen.get(deliverable);
    if (first === undefined) seen.set(deliverable, module.id);
    else
      issues.push(
        `Modules ${first} and ${module.id} both take part in the review for the deliverable ${deliverable}.`,
      );
  }
  return issues;
}
