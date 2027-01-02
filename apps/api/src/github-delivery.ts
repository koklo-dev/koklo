import { lookup } from "node:dns/promises";
import { type Database, projects } from "@koklo/db";
import {
  applyDeliveryEvent,
  checkAddress,
  type DeliveryEvent,
  type DeliveryOutcome,
  deliveryMessage,
  failureOf,
  HEALTH_ATTEMPTS,
  HEALTH_INTERVAL_MS,
  type HealthPorts,
  recordFailure,
  recordHealth,
} from "@koklo/delivery";
import type { EventCatalog } from "@koklo/events";
import type { OperationContext, Translator } from "@koklo/kit";
import { and, eq, or, sql } from "drizzle-orm";
import type { Access } from "./access.ts";
import type { GithubAccess } from "./github-app.ts";
import { githubContext } from "./github-tickets.ts";
import { logger } from "./logger.ts";
import { peopleOf } from "./operations/people.ts";

export interface GithubDeliveryDeps {
  readonly db: Database;
  readonly catalog: EventCatalog;
  readonly translator: Translator;
  readonly access: Pick<Access, "holding">;
  /** The GitHub App, to read a failed run's log; absent without one (a failure then says it could not be read). */
  readonly github?: Pick<GithubAccess, "readRunFailure"> | undefined;
  /** Versions moves a version that went live to `delivered` (KO-1105). */
  readonly markDelivered: (projectId: string, version: string) => Promise<boolean>;
  /** How the site check asks an address; the network in production, a fake in tests. */
  readonly health?: HealthPorts;
}

/** The GitHub events Delivery reads (KO-1102). */
export const DELIVERY_GITHUB_EVENTS: ReadonlySet<string> = new Set([
  "workflow_run",
  "pull_request",
  "check_run",
]);

type Json = Record<string, unknown>;
const record = (value: unknown): Json =>
  value !== null && typeof value === "object" ? (value as Json) : {};
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;
const int = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) ? value : null;

/**
 * What Delivery reads of a GitHub webhook's payload, with its installation; null for an event it does not read or a
 * payload missing what it needs. Read from the raw payload: the normalized contract keeps none of a workflow run.
 */
export function deliveryEventOf(
  name: string,
  payload: unknown,
): { readonly event: DeliveryEvent; readonly installationId: number | null } | null {
  const body = record(payload);
  const repository = text(record(body.repository).full_name);
  const installationId = int(record(body.installation).id);
  if (!repository.includes("/")) return null;
  if (name === "workflow_run") {
    const run = record(body.workflow_run);
    const id = int(run.id);
    const headSha = text(run.head_sha);
    if (id === null || !headSha) return null;
    return {
      installationId,
      event: {
        kind: "workflow_run",
        repository,
        run: {
          id,
          attempt: int(run.run_attempt) ?? 1,
          name: text(run.name),
          path: text(run.path),
          headBranch: text(run.head_branch),
          headSha,
          status: text(run.status) || "queued",
          conclusion: textOrNull(run.conclusion),
          url: text(run.html_url),
          startedAt: text(run.run_started_at) || text(run.created_at) || new Date().toISOString(),
          updatedAt: text(run.updated_at) || new Date().toISOString(),
          message: text(record(run.head_commit).message) || text(run.display_title),
          actor:
            textOrNull(record(run.triggering_actor).login) ?? textOrNull(record(run.actor).login),
        },
      },
    };
  }
  if (name === "pull_request") {
    const pull = record(body.pull_request);
    const number = int(pull.number);
    if (number === null) return null;
    return {
      installationId,
      event: {
        kind: "pull_request",
        repository,
        defaultBranch: textOrNull(record(body.repository).default_branch),
        pullRequest: {
          number,
          title: text(pull.title),
          url: text(pull.html_url),
          base: text(record(pull.base).ref),
          head: text(record(pull.head).ref),
          headSha: text(record(pull.head).sha),
          state: pull.state === "closed" ? "closed" : "open",
          merged: pull.merged === true,
          mergedBy: textOrNull(record(pull.merged_by).login),
          mergedAt: textOrNull(pull.merged_at),
          mergeSha: textOrNull(pull.merge_commit_sha),
          changedFiles: int(pull.changed_files),
        },
      },
    };
  }
  if (name === "check_run") {
    const check = record(body.check_run);
    const headSha = text(check.head_sha);
    if (!headSha) return null;
    return {
      installationId,
      event: {
        kind: "check_run",
        repository,
        check: {
          name: text(check.name),
          headSha,
          status: text(check.status),
          conclusion: textOrNull(check.conclusion),
          at: text(check.completed_at) || text(check.started_at) || new Date().toISOString(),
        },
      },
    };
  }
  return null;
}

type Project = { id: string; organizationId: string; spaceId: string };

/** The context Delivery runs in for a project, as the platform, with the bell of the project's people. */
function deliveryContext(
  deps: GithubDeliveryDeps,
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  project: Project,
): OperationContext {
  const scope = {
    organizationId: project.organizationId,
    spaceId: project.spaceId,
    projectId: project.id,
    actor: { kind: "system" } as const,
    locale: "en",
    timeZone: "UTC",
  };
  const people = peopleOf(tx, scope, deps.access, { type: "project", id: project.id });
  const ctx = githubContext(tx, deps.catalog, deps.translator, project, "delivery", {
    names: people.names,
  });
  return { ...ctx, people: { ...ctx.people, notify: people.notify } };
}

/**
 * Hands a GitHub event to the Delivery of the projects it may concern (KO-1102): the project whose repository it is,
 * and the projects of the same installation (Delivery follows the code repository the Acceptance tried). Each project in
 * its own transaction; once committed, a failed run's log is read and a go-live without an address to check is
 * delivered. Returns how many projects recorded something.
 */
export async function deliverToDelivery(
  deps: GithubDeliveryDeps,
  name: string,
  payload: unknown,
): Promise<number> {
  if (!DELIVERY_GITHUB_EVENTS.has(name)) return 0;
  const read = deliveryEventOf(name, payload);
  if (!read) return 0;
  const { event, installationId } = read;
  const [owner, repo] = event.repository.split("/");
  const own = and(
    sql`lower(${projects.repoOwner}) = lower(${owner ?? ""})`,
    sql`lower(${projects.repoName}) = lower(${repo ?? ""})`,
  );
  const targets = await deps.db
    .select({
      id: projects.id,
      organizationId: projects.organizationId,
      spaceId: projects.spaceId,
      repoOwner: projects.repoOwner,
      repoName: projects.repoName,
    })
    .from(projects)
    .where(installationId !== null ? or(own, eq(projects.installationId, installationId)) : own);
  let changed = 0;
  for (const project of targets) {
    const owned =
      `${project.repoOwner}/${project.repoName}`.toLowerCase() === event.repository.toLowerCase();
    const outcome = await deps.db.transaction((tx) =>
      applyDeliveryEvent(deliveryContext(deps, tx, project), project.id, event, owned),
    );
    if (!outcome.changed) continue;
    changed += 1;
    await afterOutcome(deps, project, installationId, outcome).catch((error: unknown) => {
      logger.warn(
        { projectId: project.id, error: error instanceof Error ? error.message : String(error) },
        "A deployment's follow-up could not be done",
      );
    });
  }
  return changed;
}

async function afterOutcome(
  deps: GithubDeliveryDeps,
  project: Project,
  installationId: number | null,
  outcome: DeliveryOutcome,
): Promise<void> {
  if (outcome.failed) {
    const { deploymentId, repository, runId } = outcome.failed;
    const read =
      deps.github?.readRunFailure && installationId !== null
        ? await deps.github.readRunFailure(installationId, repository, runId)
        : ({ unread: "access" } as const);
    const failure =
      "unread" in read
        ? {
            job: null,
            step: null,
            lines: [],
            reason: { key: "delivery.failure.generic" },
            unread: read.unread,
          }
        : failureOf(read.log, read.job, read.step);
    await deps.db.transaction(async (tx) => {
      const ctx = deliveryContext(deps, tx, project);
      await recordFailure(ctx, deploymentId, failure);
    });
  }
  if (outcome.goLive && outcome.goLive.address === null && outcome.goLive.version) {
    await wentLive(deps, project, outcome.goLive.deploymentId, outcome.goLive.version, null);
  }
  if (outcome.failed) {
    await tellTeam(deps, project, outcome.failed.deploymentId, "failed");
  }
}

/** The version is live (KO-1105): Versions moves it to `delivered`, the client and the team are told. */
async function wentLive(
  deps: GithubDeliveryDeps,
  project: Project,
  deploymentId: string,
  version: string,
  address: string | null,
): Promise<void> {
  const moved = await deps.markDelivered(project.id, version);
  if (!moved) return;
  await deps.db.transaction(async (tx) => {
    const ctx = deliveryContext(deps, tx, project);
    await ctx.people.notify({
      to: { holding: "delivery.clientRead" },
      app: "delivery",
      path: "/",
      message: deliveryMessage("delivery.notify.liveClient", {}),
      detail: address
        ? deliveryMessage("delivery.notify.liveClientDetail", { address, version })
        : deliveryMessage("delivery.notify.liveClientNoAddress", { version }),
    });
    await ctx.people.notify({
      to: { holding: "delivery.read" },
      app: "delivery",
      path: `/go-live/${version}`,
      message: deliveryMessage("delivery.notify.liveTeam", { version }),
      detail: deliveryMessage("delivery.notify.liveTeamDetail", {}),
    });
    await ctx.emit("delivery.changed", {});
  });
  logger.info({ projectId: project.id, deploymentId, version }, "A version went live");
}

/** The team is told a go-live failed, or was not confirmed. */
async function tellTeam(
  deps: GithubDeliveryDeps,
  project: Project,
  deploymentId: string,
  why: "failed" | "silent",
): Promise<void> {
  await deps.db.transaction(async (tx) => {
    const rows = await tx.execute<{ version: string | null }>(
      sql`select version from delivery_deployments where id = ${deploymentId}`,
    );
    const version = rows.rows[0]?.version;
    if (!version) return;
    const ctx = deliveryContext(deps, tx, project);
    await ctx.people.notify({
      to: { holding: "delivery.read" },
      app: "delivery",
      path: `/go-live/${version}`,
      message: deliveryMessage(
        why === "failed" ? "delivery.notify.failedTeam" : "delivery.notify.silentTeam",
        {
          version,
        },
      ),
      detail: deliveryMessage(
        why === "failed" ? "delivery.notify.failedTeamDetail" : "delivery.notify.silentTeamDetail",
        {},
      ),
    });
  });
}

/** The network the site check asks through: the system's resolver and `fetch`. */
export const networkHealth: HealthPorts = {
  resolve: async (host) => (await lookup(host, { all: true })).map((entry) => entry.address),
  fetch: (url, init) => fetch(url, init),
};

type Checking = {
  readonly id: string;
  readonly organization_id: string;
  readonly space_id: string;
  readonly project_id: string;
  readonly health_address: string | null;
  readonly version: string | null;
  readonly finished_at: Date | string | null;
};

/**
 * One round of the site check (KO-1105): every go-live deployment still `checking` asks its address once; the one that
 * answers is live, the one past 2 minutes without an answer is `silent`. Run every 20 seconds by `startDeliveryHealth`;
 * two API instances may both run it, and only the one whose write moves the row tells people. Returns how many rows
 * moved.
 */
export async function sweepDeliveryHealth(
  deps: GithubDeliveryDeps,
  now: number = Date.now(),
): Promise<number> {
  const rows = await deps.db.execute<Checking>(sql`
    select id, organization_id, space_id, project_id, health_address, version, finished_at
    from delivery_deployments where health = 'checking' limit 50`);
  let moved = 0;
  for (const row of rows.rows) {
    const project = {
      id: row.project_id,
      organizationId: row.organization_id,
      spaceId: row.space_id,
    };
    const since = row.finished_at ? new Date(row.finished_at).getTime() : now;
    const answers = row.health_address
      ? await checkAddress(row.health_address, deps.health ?? networkHealth).catch(() => false)
      : false;
    const expired = now - since >= HEALTH_INTERVAL_MS * HEALTH_ATTEMPTS;
    if (!answers && !expired) continue;
    const done = await deps.db.transaction((tx) =>
      recordHealth(deliveryContext(deps, tx, project), row.id, answers ? "answers" : "silent"),
    );
    if (!done) continue;
    moved += 1;
    if (answers && row.version) {
      await wentLive(deps, project, row.id, row.version, row.health_address);
    } else if (!answers) {
      await tellTeam(deps, project, row.id, "silent");
    }
  }
  return moved;
}

/** Runs the site check every 20 seconds until stopped; a failed round is logged and the next one tries again. */
export function startDeliveryHealth(deps: GithubDeliveryDeps): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    sweepDeliveryHealth(deps)
      .catch((error: unknown) => {
        logger.warn(
          { error: error instanceof Error ? error.message : String(error) },
          "The site check could not run",
        );
      })
      .finally(() => {
        running = false;
      });
  }, HEALTH_INTERVAL_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}
