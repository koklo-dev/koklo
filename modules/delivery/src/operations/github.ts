/**
 * What Delivery records of GitHub's webhooks (KO-1102), run as the platform by the API's webhook route: the runs of a
 * deployment workflow started by an environment's trigger, the pull requests towards the default branch or a followed
 * branch, and the conclusion of `koklo/version` on their head. It reads and writes its own tables only, and goes by the
 * settings a person's last read kept (`delivery_settings`). Koklo never deploys, merges nor tags: it only reads.
 */
import type { OperationContext } from "@koklo/kit";
import {
  type DeploymentFailure,
  deliveryDeployments,
  deliveryPullRequests,
  type HealthState,
} from "../db/tables.ts";
import {
  environmentOfRun,
  goLiveEnvironment,
  type RunRef,
  versionOfTag,
} from "../domain/environments.ts";
import {
  deploymentStateOf,
  headlineOf,
  isDeploymentWorkflow,
  releaseVersionOf,
  VERSION_CHECK,
} from "../domain/github.ts";
import { keptSettings } from "./settings.ts";
import { repositoryKey } from "./shared.ts";

/** A workflow run as GitHub's `workflow_run` webhook gives it. */
export interface WorkflowRunFact {
  readonly id: number;
  readonly attempt: number;
  readonly name: string;
  readonly path: string;
  /** The branch pushed, or the tag's name for a run a tag started (GitHub puts it there). */
  readonly headBranch: string;
  readonly headSha: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly url: string;
  readonly startedAt: string;
  readonly updatedAt: string;
  /** The head commit's message. */
  readonly message: string;
  /** Who pushed or tagged (a GitHub login). */
  readonly actor: string | null;
}

/** A pull request as GitHub's `pull_request` webhook gives it. */
export interface PullRequestFact {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly base: string;
  readonly head: string;
  readonly headSha: string;
  readonly state: "open" | "closed";
  readonly merged: boolean;
  readonly mergedBy: string | null;
  readonly mergedAt: string | null;
  readonly mergeSha: string | null;
  readonly changedFiles: number | null;
}

/** What Delivery reads of a GitHub webhook. */
export type DeliveryEvent =
  | { readonly kind: "workflow_run"; readonly repository: string; readonly run: WorkflowRunFact }
  | {
      readonly kind: "pull_request";
      readonly repository: string;
      readonly defaultBranch: string | null;
      readonly pullRequest: PullRequestFact;
    }
  | {
      readonly kind: "check_run";
      readonly repository: string;
      readonly check: {
        readonly name: string;
        readonly headSha: string;
        readonly status: string;
        readonly conclusion: string | null;
        readonly at: string;
      };
    };

/** What the API does once the write committed: check the site of a go-live, read the log of a failed run. */
export interface DeliveryOutcome {
  readonly changed: boolean;
  /** A go-live deployment just succeeded: its site to check (`address` null: nothing to ask, it is live). */
  readonly goLive?: {
    readonly deploymentId: string;
    readonly address: string | null;
    readonly version: string | null;
  };
  /** A deployment just failed: its run's log to read. */
  readonly failed?: {
    readonly deploymentId: string;
    readonly repository: string;
    readonly runId: number;
  };
}

const NOTHING: DeliveryOutcome = { changed: false };

/**
 * Records one GitHub event for a project. `owned` says the repository is the project's own: it is followed before anyone
 * opened Delivery (no repository kept yet); another repository of the installation only once Delivery follows it.
 */
export async function applyDeliveryEvent(
  ctx: OperationContext,
  projectId: string,
  event: DeliveryEvent,
  owned: boolean,
): Promise<DeliveryOutcome> {
  const settings = await keptSettings(ctx, projectId);
  const followed = settings.repository
    ? repositoryKey(settings.repository) === repositoryKey(event.repository)
    : owned;
  if (!followed) return NOTHING;
  const outcome =
    event.kind === "workflow_run"
      ? await recordRun(ctx, projectId, event.repository, event.run, settings.environments)
      : event.kind === "pull_request"
        ? await recordPullRequest(ctx, projectId, event, settings.environments)
        : await recordCheck(ctx, projectId, event);
  if (outcome.changed) await ctx.emit("delivery.changed", {});
  return outcome;
}

async function recordRun(
  ctx: OperationContext,
  projectId: string,
  repository: string,
  run: WorkflowRunFact,
  environments: Parameters<typeof environmentOfRun>[0],
): Promise<DeliveryOutcome> {
  if (!isDeploymentWorkflow(run.name, run.path)) return NOTHING;
  const state = deploymentStateOf(run.status, run.conclusion);
  if (!state) return NOTHING;
  const onBranch = environments.some(
    (item) => item.trigger.kind === "branch" && item.trigger.branch === run.headBranch,
  );
  const ref: RunRef =
    !onBranch && versionOfTag(run.headBranch)
      ? { kind: "tag", name: run.headBranch }
      : { kind: "branch", name: run.headBranch };
  const environment = environmentOfRun(environments, ref);
  if (!environment) return NOTHING;
  const version = ref.kind === "tag" ? versionOfTag(ref.name) : null;
  const goLive = goLiveEnvironment(environments)?.id === environment.id;
  const merged = await mergeOf(ctx, projectId, repository, version, run.headSha);
  const runId = String(run.id);
  const [kept] = await ctx.db.select(deliveryDeployments, {
    where: { projectId, repository, runId },
    limit: 1,
  });
  const finishedAt = state === "succeeded" || state === "failed" ? new Date(run.updatedAt) : null;
  const facts = {
    environmentId: environment.id,
    environmentName: environment.name,
    version,
    ref: ref.name,
    refKind: ref.kind,
    commit: run.headSha,
    runAttempt: run.attempt,
    workflow: run.name,
    runUrl: run.url,
    state,
    startedAt: new Date(run.startedAt),
    finishedAt,
    headline: headlineOf(merged?.title ?? run.message),
    pullNumber: merged?.number ?? null,
    pullTitle: merged?.title ?? null,
    mergedBy: merged?.mergedBy ?? run.actor,
  };
  // An older attempt, or the same news again (GitHub may send a webhook twice): nothing changes.
  if (
    kept &&
    (kept.runAttempt > run.attempt || (kept.runAttempt === run.attempt && kept.state === state))
  ) {
    return NOTHING;
  }
  const newAttempt = kept !== undefined && kept.runAttempt < run.attempt;
  const health: HealthState | null =
    goLive && state === "succeeded" && environment.address ? "checking" : null;
  const reset = newAttempt || !kept ? { health: null, healthAt: null, failure: null } : {};
  const row = kept
    ? (
        await ctx.db.update(
          deliveryDeployments,
          { id: kept.id },
          {
            ...facts,
            ...reset,
            ...(state === "succeeded" ? { health, healthAddress: environment.address } : {}),
          },
        )
      )[0]
    : await ctx.db.insert(deliveryDeployments, {
        projectId,
        repository,
        source: "github",
        runId,
        ...facts,
        ...reset,
        ...(state === "succeeded" ? { health, healthAddress: environment.address } : {}),
      });
  if (!row) return NOTHING;
  if (state === "succeeded" && goLive) {
    return {
      changed: true,
      goLive: { deploymentId: row.id, address: environment.address, version },
    };
  }
  if (state === "failed") {
    return { changed: true, failed: { deploymentId: row.id, repository, runId: run.id } };
  }
  return { changed: true };
}

/**
 * The pull request that went live with a run: the release pull request of the tag's version, else the one whose merge
 * is the run's commit; undefined when Koklo has none.
 */
async function mergeOf(
  ctx: OperationContext,
  projectId: string,
  repository: string,
  version: string | null,
  commit: string,
) {
  const rows = await ctx.db.select(deliveryPullRequests, {
    where: version
      ? { projectId, repository, release: version, state: "merged" }
      : { projectId, repository, mergeSha: commit },
    orderBy: [{ column: "mergedAt", direction: "desc" }],
    limit: 1,
  });
  return rows[0];
}

async function recordPullRequest(
  ctx: OperationContext,
  projectId: string,
  event: Extract<DeliveryEvent, { kind: "pull_request" }>,
  environments: Parameters<typeof environmentOfRun>[0],
): Promise<DeliveryOutcome> {
  const pull = event.pullRequest;
  const towardsDefault = event.defaultBranch !== null && pull.base === event.defaultBranch;
  const towardsFollowed = environments.some(
    (item) => item.trigger.kind === "branch" && item.trigger.branch === pull.base,
  );
  if (!towardsDefault && !towardsFollowed) return NOTHING;
  const release = towardsDefault ? releaseVersionOf(pull.title, pull.head) : null;
  // A pull request towards the default branch that releases nothing, and a branch's pull request still open, say
  // nothing Delivery shows.
  if (!release && !pull.merged) return NOTHING;
  const state = pull.merged ? "merged" : pull.state;
  const facts = {
    title: pull.title,
    url: pull.url,
    baseBranch: pull.base,
    headBranch: pull.head,
    headSha: pull.headSha,
    release,
    state,
    changedFiles: pull.changedFiles,
    mergedBy: pull.mergedBy,
    mergedAt: pull.mergedAt ? new Date(pull.mergedAt) : null,
    mergeSha: pull.mergeSha,
  };
  const [kept] = await ctx.db.select(deliveryPullRequests, {
    where: { projectId, repository: event.repository, number: pull.number },
    limit: 1,
  });
  if (kept) {
    const moved = kept.headSha !== pull.headSha ? { checkConclusion: null, checkSha: null } : {};
    await ctx.db.update(deliveryPullRequests, { id: kept.id }, { ...facts, ...moved });
  } else {
    await ctx.db.insert(deliveryPullRequests, {
      projectId,
      repository: event.repository,
      number: pull.number,
      ...facts,
    });
  }
  return { changed: true };
}

async function recordCheck(
  ctx: OperationContext,
  projectId: string,
  event: Extract<DeliveryEvent, { kind: "check_run" }>,
): Promise<DeliveryOutcome> {
  if (event.check.name !== VERSION_CHECK) return NOTHING;
  const rows = await ctx.db.select(deliveryPullRequests, {
    where: { projectId, repository: event.repository, headSha: event.check.headSha },
  });
  if (rows.length === 0) return NOTHING;
  for (const row of rows) {
    await ctx.db.update(
      deliveryPullRequests,
      { id: row.id },
      {
        checkConclusion: event.check.conclusion ?? event.check.status,
        checkSha: event.check.headSha,
        checkAt: new Date(event.check.at),
      },
    );
  }
  return { changed: true };
}

/** The site check's outcome (KO-1105): `answers`, or `silent` after 2 minutes. Returns the deployment, or null. */
export async function recordHealth(
  ctx: OperationContext,
  deploymentId: string,
  health: Exclude<HealthState, "checking">,
) {
  const [row] = await ctx.db.update(
    deliveryDeployments,
    { id: deploymentId, health: "checking" },
    { health, healthAt: new Date() },
  );
  if (row) await ctx.emit("delivery.changed", {});
  return row ?? null;
}

/** What Koklo read in a failed run's log (KO-1106). */
export async function recordFailure(
  ctx: OperationContext,
  deploymentId: string,
  failure: DeploymentFailure,
): Promise<void> {
  const [row] = await ctx.db.update(deliveryDeployments, { id: deploymentId }, { failure });
  if (row) await ctx.emit("delivery.changed", {});
}
