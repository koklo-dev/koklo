import { defineTable, integer, json, person, text, timestamp, uuid } from "@koklo/kit";
import type { Environment } from "../domain/environments.ts";
import { DEPLOYMENT_STATES } from "../domain/github.ts";

/** Who recorded a deployment: GitHub's webhook, or a door (`delivery.report`: a pipeline, an agent, the CLI). */
export const DEPLOYMENT_SOURCES = ["github", "report"] as const;
/** What started a deployment: a push on a branch, or a tag. */
export const REF_KINDS = ["branch", "tag"] as const;

/** The site check's states (KO-1105). */
export const HEALTH_STATES = ["checking", "answers", "silent"] as const;
export type HealthState = (typeof HEALTH_STATES)[number];

/** What Koklo read in a failed run's log (KO-1106), secrets masked: never more than the lines that say why. */
export interface DeploymentFailure {
  readonly job: string | null;
  readonly step: string | null;
  /** The lines of the log that say why, at most 12, masked. */
  readonly lines: readonly string[];
  /** Koklo's sentence, by rules: a message key and its parameters. */
  readonly reason: { readonly key: string; readonly params?: Readonly<Record<string, string>> };
  /** The log could not be read (no access to Actions, expired): why, as a message key. */
  readonly unread?: string;
}

/**
 * The deployments Koklo recorded (sprint 11 decisions): one per workflow run of a deployment workflow started by an
 * environment's trigger (its attempts update it), or per report from a door. The environment as it was named then, the
 * version (the tag's, else the release's once it reached it), the repository, ref and commit, the run and its address,
 * its state and times, the commit's first line and the pull request that went live with who merged it. Work tracking,
 * never in the spec.
 */
export const deliveryDeployments = defineTable(
  "delivery_deployments",
  {
    projectId: uuid(),
    environmentId: text(),
    environmentName: text(),
    version: text().optional(),
    repository: text(),
    ref: text(),
    refKind: text(),
    commit: text(),
    source: text(),
    /** GitHub's workflow run id; null for a report. */
    runId: text().optional(),
    runAttempt: integer().default(1),
    workflow: text().default(""),
    runUrl: text().optional(),
    state: text(),
    startedAt: timestamp(),
    finishedAt: timestamp().optional(),
    headline: text().default(""),
    pullNumber: integer().optional(),
    pullTitle: text().optional(),
    /** The GitHub login of who merged the pull request that went live, else who pushed. */
    mergedBy: text().optional(),
    /** The person whose door reported it (`delivery.report`). */
    reportedBy: person().optional(),
    /**
     * The site check after a go-live deployment (KO-1105): `checking` while Koklo asks the address, `answers` once it
     * answered, `silent` when it did not in 2 minutes; null for a deployment that is not a go-live's.
     */
    health: text().optional(),
    healthAddress: text().optional(),
    healthAt: timestamp().optional(),
    /** What Koklo read in a failed run's log (KO-1106): the failed job and step, and the log's lines that say why. */
    failure: json<DeploymentFailure>().optional(),
  },
  {
    indexes: [
      { columns: ["organizationId", "projectId", "repository", "runId"], unique: true },
      { columns: ["organizationId", "projectId", "startedAt"] },
    ],
    checks: [
      { column: "state", oneOf: DEPLOYMENT_STATES },
      { column: "source", oneOf: DEPLOYMENT_SOURCES },
      { column: "refKind", oneOf: REF_KINDS },
      { column: "health", oneOf: HEALTH_STATES },
    ],
  },
);

/** A pull request's states as Delivery keeps them. */
export const PULL_STATES = ["open", "closed", "merged"] as const;

/**
 * The pull requests Delivery keeps: the release pull request of a version (towards the default branch, naming it) with
 * the `koklo/version` conclusion on its head, and the merges towards a followed branch (who merged what went live).
 */
export const deliveryPullRequests = defineTable(
  "delivery_pull_requests",
  {
    projectId: uuid(),
    repository: text(),
    number: integer(),
    title: text(),
    url: text().default(""),
    baseBranch: text(),
    headBranch: text(),
    headSha: text(),
    /** The version it releases; null for a merge towards a followed branch. */
    release: text().optional(),
    state: text(),
    changedFiles: integer().optional(),
    mergedBy: text().optional(),
    mergedAt: timestamp().optional(),
    mergeSha: text().optional(),
    /** `success`, `failure`, `in_progress`… of `koklo/version` on its head, and on which commit. */
    checkConclusion: text().optional(),
    checkSha: text().optional(),
    checkAt: timestamp().optional(),
  },
  {
    indexes: [
      { columns: ["organizationId", "projectId", "repository", "number"], unique: true },
      { columns: ["organizationId", "projectId", "release"] },
    ],
    checks: [{ column: "state", oneOf: PULL_STATES }],
  },
);

/**
 * What Delivery knows of a project between two reads by a person (sprint 11 decisions): the repository it follows and
 * the environments of the Technical deliverable, as they were last read. GitHub's webhooks and the site check run as the
 * platform, which reads no other module: they go by this copy, refreshed each time someone opens Delivery.
 */
export const deliverySettings = defineTable(
  "delivery_settings",
  {
    projectId: uuid(),
    repository: text().optional(),
    environments: json<readonly Environment[]>(),
    source: text().default("default"),
  },
  { indexes: [{ columns: ["organizationId", "projectId"], unique: true }] },
);
