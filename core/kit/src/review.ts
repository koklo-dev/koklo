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

/** The read operation that gives one proposal whole, with where it stands in its group (KO-503). */
export const REVIEW_PROPOSAL_OPERATION_NAME = "reviewProposal";
/** The write operation that accepts one proposal, as it is or with the person's changes (KO-503). */
export const REVIEW_ACCEPT_PROPOSAL_OPERATION_NAME = "acceptProposed";
/** The write operation that sets one proposal aside (KO-503). */
export const REVIEW_DISMISS_PROPOSAL_OPERATION_NAME = "dismissProposed";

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
  /** Its read operation that gives one proposal whole, made with `defineReviewProposal` (KO-503): rows then open it. */
  readonly proposal?: string;
  /** Its write operation that accepts one proposal, made with `defineReviewAcceptProposal` (KO-503). */
  readonly acceptProposal?: string;
  /** Its write operation that sets one proposal aside, made with `defineReviewDismissProposal` (KO-503). */
  readonly dismissProposal?: string;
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
      /**
       * Why Koklo proposed it (KO-505: Koklo beside the Review answers "why these?" from one read); null for a proposal
       * written before Koklo gave its reasons, absent for a module that keeps none.
       */
      reason: z.string().nullable().optional(),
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

/** `F-031`, or an engine deliverable's `<section>.<key>` (`tables.rendez_vous`, KO-1302). */
const ProposalId = z.string().min(1).max(160);
const VersionChoice = z
  .string()
  .trim()
  .regex(/^v?\d+\.\d+\.\d+$/, "A version number such as 0.2.0")
  .transform((value) => value.replace(/^v/, ""));
/** One line, what was pasted with line breaks joined. */
const oneLine = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim());
const ProposalState = z.enum(["to_review", "accepted", "modified"]);

/** An item's sheet (KO-1302): labelled rows, then a table with its columns and rows of cells. */
export const reviewSheet = z.object({
  rows: z.array(z.object({ label: z.string(), value: z.string() })),
  table: z
    .object({
      /** Its heading (`Champs`), when the module names it (KO-1306). */
      title: z.string().optional(),
      columns: z.array(z.string()),
      rows: z.array(z.array(z.string())),
    })
    .nullable(),
});
export type ReviewSheet = z.output<typeof reviewSheet>;

export const reviewProposalInput = z.object({
  projectId: z.uuid(),
  proposal: ProposalId,
  /** `0.2.0` or `v0.2.0`: the version whose proposals the group lists; the current version when left out. */
  version: z.string().trim().max(32).optional(),
});

export const reviewProposalOutput = z.object({
  /** The version the group's proposals are counted for (`0.1.0`); null when the project has none. */
  version: z.string().nullable(),
  /** The person may accept, modify and set aside proposals (a signed or frozen version still refuses, saying why). */
  canWrite: z.boolean(),
  proposal: z.object({
    id: z.string(),
    title: z.string(),
    summary: z.string(),
    /** Its acceptance criteria, numbered (C1…): a feature's; left out for an item that has none (a table). */
    criteria: z.array(z.object({ id: z.string(), text: z.string() })).optional(),
    /** The number a new criterion takes; with `criteria`. */
    nextCriterion: z.number().int().min(1).optional(),
    /**
     * What an engine deliverable's item holds (KO-1302), shown instead of criteria: its sheet's rows (a label and a
     * value) and its table (a table's fields), as the item's page draws them, in the reader's language (KO-1306).
     */
    sheet: reviewSheet.optional(),
    /**
     * Where the item is changed, for an engine deliverable's item (KO-1306): the Review only accepts or sets it aside,
     * `Modifier dans Données` opens this page of its module's app.
     */
    open: z.object({ app: z.string(), path: z.string() }).optional(),
    /** The version it is planned for; null: later. */
    plannedFor: z.string().nullable(),
    kind: z.enum(["new"]),
    state: ProposalState,
    /** Why Koklo proposed it; null for a proposal written before Koklo gave its reasons. */
    reason: z.string().nullable(),
    /** The element's version, given back as `baseVersion` to accept, modify or set it aside. */
    baseVersion: z.number().int().min(1),
  }),
  group: z.object({ id: z.string(), title: z.string() }),
  /** The group's proposals for the version in their order, this one among them: "1 sur 4", previous, next. */
  siblings: z.array(z.object({ id: z.string(), state: ProposalState })),
  /** The versions a proposal may be planned for now, in order ("Plus tard" is null and always possible). */
  versions: z.array(z.object({ number: z.string(), current: z.boolean() })),
});

export type ReviewProposalInput = z.output<typeof reviewProposalInput>;
export type ReviewProposal = z.output<typeof reviewProposalOutput>;

export interface ReviewProposalDefinition<ModuleId extends string> {
  readonly module: ModuleId;
  readonly permission: string;
  readonly summary?: string;
  run(
    args: OperationRunArgs<ReviewProposalInput, OperationContext>,
  ): Promise<z.input<typeof reviewProposalOutput>>;
}

/** The `<module>.reviewProposal` operation: a read with the shared input and output, so the Review can call it. */
export function defineReviewProposal<const ModuleId extends string>(
  definition: ReviewProposalDefinition<ModuleId>,
): Operation<
  `${ModuleId}.${typeof REVIEW_PROPOSAL_OPERATION_NAME}`,
  typeof reviewProposalInput,
  typeof reviewProposalOutput
> {
  return defineOperation({
    id: `${definition.module}.${REVIEW_PROPOSAL_OPERATION_NAME}` as const,
    summary:
      definition.summary ??
      `Gives one proposal of Koklo in ${definition.module} whole (title, summary, criteria, planned version, state, Koklo's reason), its group's proposals in order and the versions it may be planned for.`,
    permission: definition.permission,
    input: reviewProposalInput,
    output: reviewProposalOutput,
    effect: "read",
    run: definition.run,
  });
}

export const reviewAcceptProposalInput = z.object({
  projectId: z.uuid(),
  proposal: ProposalId,
  /** The proposal's version you read: if it changed since, nothing is written. */
  baseVersion: z.number().int().min(1),
  /** The version it enters (`0.2.0`), or null for later; it stays where it is planned when left out. */
  plannedFor: VersionChoice.nullable().optional(),
  /** The person's changes ("Modifier"): it is then accepted as modified. */
  title: oneLine(200).pipe(z.string().min(1)).optional(),
  summary: oneLine(500).optional(),
  /** The whole list of criteria in order: keep each one's id, leave it out for a new one. */
  criteria: z
    .array(
      z.object({
        id: z.string().max(8).optional(),
        text: oneLine(1000).pipe(z.string().min(1)),
      }),
    )
    .max(100)
    .optional(),
});

export const reviewAcceptProposalOutput = z.object({
  id: z.string(),
  title: z.string(),
  /** Where it was planned once accepted; null: later. */
  plannedFor: z.string().nullable(),
  /** Accepted as it was, or modified (its content changed). */
  reviewed: z.enum(["accepted", "modified"]),
  /** The element's new version. */
  version: z.number().int().min(1),
});

export type ReviewAcceptProposalInput = z.output<typeof reviewAcceptProposalInput>;
export type ReviewAcceptProposal = z.output<typeof reviewAcceptProposalOutput>;

export interface ReviewAcceptProposalDefinition<ModuleId extends string> {
  readonly module: ModuleId;
  readonly permission: string;
  readonly summary?: string;
  run(
    args: OperationRunArgs<ReviewAcceptProposalInput, OperationContext>,
  ): Promise<z.input<typeof reviewAcceptProposalOutput>>;
  log(args: OperationLogArgs<ReviewAcceptProposalInput, ReviewAcceptProposal>): MessageRef | null;
}

/** The `<module>.acceptProposed` operation: a write with the shared input and output, so the Review can call it. */
export function defineReviewAcceptProposal<const ModuleId extends string>(
  definition: ReviewAcceptProposalDefinition<ModuleId>,
): Operation<
  `${ModuleId}.${typeof REVIEW_ACCEPT_PROPOSAL_OPERATION_NAME}`,
  typeof reviewAcceptProposalInput,
  typeof reviewAcceptProposalOutput
> {
  return defineOperation({
    id: `${definition.module}.${REVIEW_ACCEPT_PROPOSAL_OPERATION_NAME}` as const,
    summary:
      definition.summary ??
      `Accepts one proposal of Koklo in ${definition.module}, as it is or with changes, optionally planning it for another version.`,
    permission: definition.permission,
    input: reviewAcceptProposalInput,
    output: reviewAcceptProposalOutput,
    effect: "write",
    run: definition.run,
    log: definition.log,
  });
}

export const reviewDismissProposalInput = z.object({
  projectId: z.uuid(),
  proposal: ProposalId,
  /** The proposal's version you read: if it changed since, nothing is removed. */
  baseVersion: z.number().int().min(1),
});

export const reviewDismissProposalOutput = z.object({
  id: z.string(),
  title: z.string(),
  /** The group it was in. */
  group: z.string(),
});

export type ReviewDismissProposalInput = z.output<typeof reviewDismissProposalInput>;
export type ReviewDismissProposal = z.output<typeof reviewDismissProposalOutput>;

export interface ReviewDismissProposalDefinition<ModuleId extends string> {
  readonly module: ModuleId;
  readonly permission: string;
  readonly summary?: string;
  run(
    args: OperationRunArgs<ReviewDismissProposalInput, OperationContext>,
  ): Promise<z.input<typeof reviewDismissProposalOutput>>;
  log(args: OperationLogArgs<ReviewDismissProposalInput, ReviewDismissProposal>): MessageRef | null;
}

/** The `<module>.dismissProposed` operation: a write with the shared input and output, so the Review can call it. */
export function defineReviewDismissProposal<const ModuleId extends string>(
  definition: ReviewDismissProposalDefinition<ModuleId>,
): Operation<
  `${ModuleId}.${typeof REVIEW_DISMISS_PROPOSAL_OPERATION_NAME}`,
  typeof reviewDismissProposalInput,
  typeof reviewDismissProposalOutput
> {
  return defineOperation({
    id: `${definition.module}.${REVIEW_DISMISS_PROPOSAL_OPERATION_NAME}` as const,
    summary:
      definition.summary ??
      `Sets aside one proposal of Koklo in ${definition.module}: it is removed.`,
    permission: definition.permission,
    input: reviewDismissProposalInput,
    output: reviewDismissProposalOutput,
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
  proposal: {
    effect: "read",
    input: reviewProposalInput,
    output: reviewProposalOutput,
    says: "gives one proposal for the review: declare it with defineReviewProposal({ module, permission, run })",
  },
  acceptProposal: {
    effect: "write",
    input: reviewAcceptProposalInput,
    output: reviewAcceptProposalOutput,
    says: "accepts one proposal for the review: declare it with defineReviewAcceptProposal({ module, permission, run, log })",
  },
  dismissProposal: {
    effect: "write",
    input: reviewDismissProposalInput,
    output: reviewDismissProposalOutput,
    says: "sets one proposal aside for the review: declare it with defineReviewDismissProposal({ module, permission, run, log })",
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
