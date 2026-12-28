/** Pure rules of a proposal run (KO-405): what it may do, how much it keeps, and what the dialog can say beforehand. */

/**
 * - `essential`: the features the product is useless without (the default);
 * - `questions`: two or three questions first, then the essentials;
 * - `complete`: everything that can be imagined, edge cases included;
 * - `further`: what an earlier run left aside.
 */
export const RUN_MODES = ["essential", "questions", "complete", "further"] as const;
export type RunMode = (typeof RUN_MODES)[number];

/** `queued` and `writing` run in the worker; `asking` waits for the person; the three others are over. */
export const RUN_STATUSES = ["queued", "writing", "asking", "done", "stopped", "failed"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const isRunning = (status: RunStatus): boolean =>
  status === "queued" || status === "writing";

/** One group of the run, listed first, written when its features are ready. */
export interface RunGroup {
  readonly title: string;
  readonly description: string;
  /** The group element it was written in, once written; null until then. */
  readonly groupId: string | null;
  readonly features: number;
  readonly criteria: number;
  /** Its features are in the spec (a group whose features were all left aside is written with none). */
  readonly written: boolean;
}

/**
 * The most one run keeps, whatever the model returns: groups, features per group and features in all. What goes beyond
 * is listed as left aside, never dropped without a word.
 */
export const RUN_LIMITS = {
  essential: { groups: 8, perGroup: 12, features: 40 },
  complete: { groups: 10, perGroup: 16, features: 100 },
} as const;

export const limitsOf = (mode: RunMode) =>
  mode === "complete" ? RUN_LIMITS.complete : RUN_LIMITS.essential;

export interface Estimate {
  readonly groups: number;
  readonly features: number;
  readonly complete: number;
}

/**
 * What the dialog says before anything ran: no model is called to open a dialog, so the size is read from the idea
 * itself (how much was written, its pages being the things Koklo works from). About 30 features in 6 groups for a
 * well written idea, the board's figures; fewer for a few sentences; the complete spec is about 2.5 times more.
 */
export function estimateOf(pages: readonly string[]): Estimate {
  const words = pages.join(" ").split(/\s+/).filter(Boolean).length;
  const groups = Math.min(6, Math.max(3, 3 + Math.floor(words / 60)));
  const features = groups * 5;
  return { groups, features, complete: Math.round((features * 2.7) / 10) * 10 };
}

/** How long the person's line of guidance may be. */
export const INSTRUCTION_MAX = 2000;
export const ANSWER_MAX = 1000;
export const QUESTIONS_MAX = 3;

/** The pg-boss queue of the runs: the API sends, the worker writes. */
export const PROPOSAL_QUEUE = "functional.proposal";
/** One job per run at a time (`singletonKey`), and a dead worker's job is noticed within a minute. */
export const PROPOSAL_QUEUE_OPTIONS = { policy: "exclusive", heartbeatSeconds: 60 } as const;

/** A queued or writing run with no progress for this long is taken as failed: the person can try again. */
export const STALLED_AFTER_MS = 10 * 60 * 1000;

/** The run's status and error as the person sees them, a stalled run counting as failed. */
export function seenAs(
  run: { readonly status: string; readonly errorKey?: string | null; readonly updatedAt: Date },
  now: number = Date.now(),
): { status: RunStatus; errorKey: string | null } {
  const status = run.status as RunStatus;
  if (isRunning(status) && now - run.updatedAt.getTime() > STALLED_AFTER_MS) {
    return { status: "failed", errorKey: "functional.run.errorStalled" };
  }
  return { status, errorKey: run.errorKey ?? null };
}

export interface ProposalJob {
  readonly runId: string;
  readonly organizationId: string;
  readonly spaceId: string;
}
