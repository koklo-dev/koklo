import { applyPullRequest, type PullRequestEvent } from "@koklo/acceptance";
import { type Database, projects } from "@koklo/db";
import type { EventCatalog } from "@koklo/events";
import { InvalidWebhookPayloadError, normalizeWebhook } from "@koklo/github";
import type { Translator } from "@koklo/kit";
import { and, eq, or, sql } from "drizzle-orm";
import type { Access } from "./access.ts";
import { type CheckQueue, kitChecksOf } from "./checks.ts";
import { githubContext } from "./github-tickets.ts";
import { peopleOf } from "./operations/people.ts";

export interface GithubAcceptanceDeps {
  readonly db: Database;
  readonly catalog: EventCatalog;
  readonly translator: Translator;
  readonly access: Pick<Access, "holding">;
  readonly checks: CheckQueue;
}

/** `main`, the default branch a pull request webhook's payload gives its repository; null when it has none. */
function defaultBranchOf(payload: unknown): string | null {
  const repository = (payload as { repository?: { default_branch?: unknown } } | null)?.repository;
  const branch = repository?.default_branch;
  return typeof branch === "string" && branch.trim() !== "" ? branch : null;
}

/**
 * Hands a pull request webhook to the acceptance of the projects it may concern (KO-1011): the project whose repository
 * it is, and the projects of the same installation (a campaign may try a code repository apart from the spec's). The
 * module queues `koklo/version` on the head commit of a pull request towards the default branch of a repository it
 * tried a campaign on; each project in its own transaction, the check runs queued once it committed. Any other event,
 * or a malformed one, changes nothing. Returns how many check runs were queued.
 */
export async function deliverToAcceptance(
  deps: GithubAcceptanceDeps,
  name: string,
  deliveryId: string,
  payload: unknown,
): Promise<number> {
  if (name !== "pull_request") return 0;
  let webhook: ReturnType<typeof normalizeWebhook>;
  try {
    webhook = normalizeWebhook(name, deliveryId || "unknown", payload);
  } catch (error) {
    if (error instanceof InvalidWebhookPayloadError) return 0;
    throw error;
  }
  if (webhook.event !== "pull_request") return 0;
  const event: PullRequestEvent = {
    action: webhook.action,
    repository: webhook.repository.fullName,
    defaultBranch: defaultBranchOf(payload),
    pullRequest: {
      number: webhook.pullRequest.number,
      headSha: webhook.pullRequest.headSha,
      base: webhook.pullRequest.base,
      state: webhook.pullRequest.state,
    },
  };
  const [owner, repo] = event.repository.split("/");
  const installationId = Number(webhook.installationId ?? Number.NaN);
  const own = and(
    sql`lower(${projects.repoOwner}) = lower(${owner ?? ""})`,
    sql`lower(${projects.repoName}) = lower(${repo ?? ""})`,
  );
  const targets = await deps.db
    .select({
      id: projects.id,
      organizationId: projects.organizationId,
      spaceId: projects.spaceId,
    })
    .from(projects)
    .where(
      Number.isSafeInteger(installationId)
        ? or(own, eq(projects.installationId, installationId))
        : own,
    );
  let queued = 0;
  for (const project of targets) {
    const later: (() => Promise<unknown>)[] = [];
    const done = await deps.db.transaction((tx) => {
      const scope = {
        organizationId: project.organizationId,
        spaceId: project.spaceId,
        projectId: project.id,
        actor: { kind: "system" } as const,
        locale: "en",
        timeZone: "UTC",
      };
      const checks = kitChecksOf(deps.db, deps.checks, project.id, (work) => later.push(work));
      const people = peopleOf(tx, scope, deps.access, { type: "project", id: project.id });
      return applyPullRequest(
        githubContext(tx, deps.catalog, deps.translator, project, "acceptance", {
          names: people.names,
          ...(checks ? { checks } : {}),
        }),
        project.id,
        event,
      );
    });
    for (const work of later) await work();
    if (done) queued += 1;
  }
  return queued;
}
