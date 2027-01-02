import { createKitDatabase, type Database, type Executor, projects } from "@koklo/db";
import type { NormalizedWebhook } from "@koklo/domain";
import { createEmit, type EventCatalog } from "@koklo/events";
import { InvalidWebhookPayloadError, normalizeWebhook } from "@koklo/github";
import {
  createFormatter,
  type KitChecks,
  type KitPeople,
  type OperationContext,
  type Translator,
} from "@koklo/kit";
import { applyGithubEvent, type GithubEvent } from "@koklo/tickets";
import { and, eq, or, sql } from "drizzle-orm";
import { kitLoggerOf, logger } from "./logger.ts";

/** The GitHub events the tickets read (KO-907): a pull request, its reviews, the check runs of its head, a push. */
export const TICKETS_GITHUB_EVENTS: ReadonlySet<string> = new Set([
  "pull_request",
  "pull_request_review",
  "check_run",
  "check_suite",
  "push",
]);

/**
 * What the tickets module reads of a normalized webhook, with the repository's full name; null for an event it does
 * not read. A push carries no full name in the contract: the route gives the one of its payload.
 */
export function ticketsEventOf(
  webhook: NormalizedWebhook,
  pushRepository: string | null,
): GithubEvent | null {
  switch (webhook.event) {
    case "pull_request":
      return {
        kind: "pull_request",
        repository: webhook.repository.fullName,
        pullRequest: webhook.pullRequest,
      };
    case "pull_request_review":
      return {
        kind: "review",
        repository: webhook.repository.fullName,
        pullRequest: { number: webhook.pullRequest.number },
        review: { state: webhook.review.state, reviewer: webhook.review.reviewer },
      };
    case "check_run":
    case "check_suite":
      return {
        kind: "check",
        repository: webhook.repository.fullName,
        check: webhook.check,
        pullRequests: webhook.pullRequests,
      };
    case "push":
      return webhook.branch && pushRepository
        ? {
            kind: "push",
            repository: pushRepository,
            branch: webhook.branch,
            created: webhook.created,
            deleted: webhook.deleted,
          }
        : null;
    default:
      return null;
  }
}

const unavailable = (port: string) => () =>
  Promise.reject(new Error(`ctx.${port} is not available to GitHub's events.`));

/**
 * The context GitHub's events run in: the platform (`system`) acting in the project's organization, space and project,
 * with `ctx.emit` bound to the transaction (the open windows read again) for `module`. No person acts, so no call to
 * another operation, no spec: the module reads and writes its own tables only; the people's names and the check runs
 * only when the caller gives them (the acceptance's `koklo/version`, KO-1011).
 */
export function githubContext(
  tx: Executor,
  catalog: EventCatalog,
  translator: Translator,
  project: { id: string; organizationId: string; spaceId: string },
  module = "tickets",
  ports: { readonly checks?: KitChecks; readonly names?: KitPeople["names"] } = {},
): OperationContext {
  const actor = { kind: "system" } as const;
  const scope = {
    organizationId: project.organizationId,
    spaceId: project.spaceId,
    projectId: project.id,
    actor,
    door: null,
  };
  return {
    actor,
    can: () => Promise.resolve(true),
    organizationId: project.organizationId,
    spaceId: project.spaceId,
    projectId: project.id,
    locale: "en",
    timeZone: "UTC",
    t: translator.forLocale("en"),
    format: createFormatter("en", "UTC"),
    db: createKitDatabase(tx, {
      organizationId: project.organizationId,
      spaceId: project.spaceId,
      spaces: "organization",
    }),
    call: unavailable("call"),
    emit: createEmit(tx, catalog, scope, module),
    jobs: { enqueue: unavailable("jobs.enqueue") },
    storage: {
      put: unavailable("storage"),
      get: unavailable("storage"),
      delete: unavailable("storage"),
      signedUrl: unavailable("storage"),
    },
    vault: {
      read: unavailable("vault"),
      write: unavailable("vault"),
      delete: unavailable("vault"),
    },
    spec: {
      list: unavailable("spec"),
      keys: unavailable("spec"),
      versions: unavailable("spec"),
      evolutions: unavailable("spec"),
      snapshot: unavailable("spec"),
      file: unavailable("spec"),
      lock: unavailable("spec"),
      write: unavailable("spec"),
    },
    mail: { send: unavailable("mail") },
    people: {
      names: ports.names ?? unavailable("people"),
      organizationName: unavailable("people"),
      notify: unavailable("people"),
    },
    log: kitLoggerOf(logger),
    ...(ports.checks ? { checks: ports.checks } : {}),
  };
}

export interface GithubTicketsDeps {
  readonly db: Database;
  readonly catalog: EventCatalog;
  readonly translator: Translator;
}

/**
 * Hands a GitHub event to the tickets module of the projects it concerns (KO-907): the project whose repository it is
 * (the spec and the code share it, `projects.spec_path`), where a pull request is linked by its branch or title; and
 * the projects of the same installation, where it only updates a pull request already linked with that repository (an
 * agent reported one of another code repository, `tickets.linkPullRequest`). Each project in its own transaction. An
 * event the tickets do not read, or a malformed one, changes nothing. Returns the keys of the tickets changed.
 */
export async function deliverToTickets(
  deps: GithubTicketsDeps,
  name: string,
  deliveryId: string,
  payload: unknown,
): Promise<string[]> {
  if (!TICKETS_GITHUB_EVENTS.has(name)) return [];
  let webhook: NormalizedWebhook;
  try {
    webhook = normalizeWebhook(name, deliveryId || "unknown", payload);
  } catch (error) {
    if (error instanceof InvalidWebhookPayloadError) return [];
    throw error;
  }
  const event = ticketsEventOf(webhook, pushRepositoryOf(payload));
  if (!event) return [];
  const [owner, repo] = event.repository.split("/");
  const installationId = "installationId" in webhook ? Number(webhook.installationId) : Number.NaN;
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
    .where(
      Number.isSafeInteger(installationId)
        ? or(own, eq(projects.installationId, installationId))
        : own,
    );
  const changed: string[] = [];
  for (const project of targets) {
    const owned =
      `${project.repoOwner}/${project.repoName}`.toLowerCase() === event.repository.toLowerCase();
    const keys = await deps.db.transaction((tx) =>
      applyGithubEvent(
        githubContext(tx, deps.catalog, deps.translator, project),
        project.id,
        event,
        {
          link: owned,
        },
      ),
    );
    changed.push(...keys);
  }
  return changed;
}

/** `acme/portail`, the full name a push's payload gives its repository; null when it has none. */
function pushRepositoryOf(payload: unknown): string | null {
  const repository = (payload as { repository?: { full_name?: unknown } } | null)?.repository;
  const name = repository?.full_name;
  return typeof name === "string" && /^[^/\s]+\/[^/\s]+$/.test(name) ? name : null;
}
