import { z } from "zod";
import type { OperationContext } from "./context.ts";
import { DELIVERABLES, type Deliverable } from "./deliverables.ts";
import { defineOperation, type Operation, type OperationRunArgs } from "./operation.ts";

/**
 * The Review (KO-501): Koklo proposes, the team decides. A module whose deliverable Koklo writes proposals for takes part
 * in the Review app by declaring `review` in its definition: its deliverable, and the read operation that counts its
 * proposals for a version, made with `defineReviewSummary`. The Review reads the declared modules only, so a deliverable
 * joins it without the `review` module changing.
 */
export const REVIEW_SUMMARY_OPERATION_NAME = "reviewSummary";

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

/** A module's `review` names one of its own read operations, made with `defineReviewSummary`. */
export function reviewIssues(module: {
  readonly id: string;
  readonly review?: { readonly deliverable: string; readonly summary: string } | undefined;
  readonly operations: readonly {
    readonly id: string;
    readonly effect: string;
    readonly input: unknown;
    readonly output: unknown;
  }[];
}): string[] {
  const { review } = module;
  if (review === undefined) return [];
  const op = module.operations.find((item) => item.id === review.summary);
  if (op === undefined) {
    return [
      `Module ${module.id} takes part in the review with ${review.summary}, which is not one of its operations.`,
    ];
  }
  if (op.effect === "read" && op.input === reviewSummaryInput && op.output === reviewSummaryOutput)
    return [];
  return [
    `Operation ${op.id} counts the module's proposals for the review: declare it with defineReviewSummary({ module, permission, run }).`,
  ];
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
