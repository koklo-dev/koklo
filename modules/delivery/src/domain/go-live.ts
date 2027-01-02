/**
 * The go-live of a version in six steps (KO-1104, boards FinLivraisonMiseEnLigne*): the client's signature, the
 * `koklo/version` check on the release pull request, the merge (always a person's, on GitHub), the deployment its tag
 * starts, the site check, and the switch the clients see. Pure: the operations gather the facts.
 */

export const STEP_IDS = ["signed", "check", "merge", "deploy", "site", "live"] as const;
export type StepId = (typeof STEP_IDS)[number];

/** `done`, the one running now (`current`), `failed`, or still to come (`waiting`). */
export const STEP_STATES = ["done", "current", "failed", "waiting"] as const;
export type StepState = (typeof STEP_STATES)[number];

/** Where a version is on its way to production, as the sidebar says it. */
export const GO_LIVE_STATES = ["waiting", "ready", "running", "failed", "live"] as const;
export type GoLiveState = (typeof GO_LIVE_STATES)[number];

export interface GoLiveFacts {
  /** Versions' state of the version. */
  readonly versionState: string;
  /** The client accepted its report (Acceptance), when. */
  readonly signedAt: string | null;
  readonly releasePull: {
    readonly state: "open" | "closed" | "merged";
    readonly checkConclusion: string | null;
    readonly mergedBy: string | null;
    readonly mergedAt: string | null;
  } | null;
  /** The latest deployment of the version's tag on the go-live environment. */
  readonly deployment: {
    readonly state: "queued" | "running" | "succeeded" | "failed";
    readonly startedAt: string;
    readonly finishedAt: string | null;
    readonly health: "checking" | "answers" | "silent" | null;
    readonly healthAt: string | null;
    readonly hasAddress: boolean;
  } | null;
}

export interface GoLiveStep {
  readonly id: StepId;
  readonly state: StepState;
}

export interface GoLive {
  readonly state: GoLiveState;
  readonly steps: readonly GoLiveStep[];
  /** When the clients started to see it; null while they do not. */
  readonly liveAt: string | null;
}

const step = (id: StepId, state: StepState): GoLiveStep => ({ id, state });

/** The six steps and the version's state on its way to production. */
export function goLiveOf(facts: GoLiveFacts): GoLive {
  const { releasePull: pull, deployment: run } = facts;
  const signed = facts.signedAt !== null || facts.versionState === "delivered";
  const checked = pull?.checkConclusion === "success" || pull?.state === "merged";
  // release-please tags the version once its pull request is merged: a run of the tag says it was.
  const merged = pull?.state === "merged" || run !== null || facts.versionState === "delivered";
  const deployState: StepState = !run
    ? facts.versionState === "delivered"
      ? "done"
      : "waiting"
    : run.state === "succeeded"
      ? "done"
      : run.state === "failed"
        ? "failed"
        : "current";
  const siteState: StepState =
    facts.versionState === "delivered" && run?.health !== "silent"
      ? "done"
      : run?.state !== "succeeded"
        ? "waiting"
        : !run.hasAddress || run.health === "answers"
          ? "done"
          : run.health === "silent"
            ? "failed"
            : "current";
  const live = siteState === "done";
  const liveState: StepState = live
    ? "done"
    : deployState === "failed" || siteState === "failed"
      ? "failed"
      : "waiting";
  const steps = [
    step("signed", signed ? "done" : "current"),
    step(
      "check",
      checked
        ? "done"
        : !signed
          ? "waiting"
          : pull?.checkConclusion === "failure"
            ? "failed"
            : "current",
    ),
    step("merge", merged ? "done" : checked ? "current" : "waiting"),
    step("deploy", merged || run ? deployState : "waiting"),
    step("site", siteState),
    step("live", liveState),
  ];
  const state: GoLiveState = live
    ? "live"
    : deployState === "failed" || siteState === "failed"
      ? "failed"
      : run
        ? "running"
        : signed
          ? "ready"
          : "waiting";
  const liveAt = live ? (run?.healthAt ?? run?.finishedAt ?? null) : null;
  return { state, steps, liveAt };
}
