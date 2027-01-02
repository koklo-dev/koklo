/**
 * The release pull request's check run `koklo/version` (KO-1011): queued through `ctx.checks` when the client signs,
 * when a campaign opens or takes a new commit, and when GitHub says a pull request towards the default branch opened or
 * moved. Publishing is the worker's (`check-run` job): nothing here waits for GitHub, and without the port (no queue, a
 * test) nothing is queued. The module never tags, merges nor deploys: release-please tags `vX.Y.Z` on `main`.
 */
import type { OperationContext } from "@koklo/kit";
import { acceptanceCampaigns, acceptanceReports } from "../db/tables.ts";
import {
  isFullSha,
  VERSION_CHECK,
  type VersionCheckFacts,
  versionCheckOn,
} from "../domain/version-check.ts";

const sameRepository = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();

/**
 * The facts of the check on `repository`: the project's latest campaign on it, and the latest report the client
 * accepted there (with or without reserves), with her name when the call may know it.
 */
export async function versionCheckFacts(
  ctx: OperationContext,
  projectId: string,
  repository: string,
): Promise<VersionCheckFacts> {
  // The client signs from her own space: like her trials, the campaign is read in the project's, within the organization.
  const db = ctx.db.unscoped();
  const campaigns = (
    await db.select(acceptanceCampaigns, {
      where: { organizationId: ctx.organizationId, projectId },
      orderBy: [{ column: "openedAt", direction: "desc" }],
    })
  ).filter((row) => sameRepository(row.repository, repository));
  const [campaign] = campaigns;
  let accepted: VersionCheckFacts["accepted"] = null;
  for (const row of campaigns) {
    const [report] = await db.select(acceptanceReports, {
      where: {
        organizationId: ctx.organizationId,
        campaignId: row.id,
        decision: ["accepted", "reserves"],
        withdrawnAt: null,
      },
      orderBy: [{ column: "signedAt", direction: "desc" }],
      limit: 1,
    });
    if (!report?.signedAt) continue;
    const names = report.signedBy
      ? await ctx.people.names([report.signedBy]).catch(() => new Map<string, string>())
      : new Map<string, string>();
    accepted = {
      commit: report.commit,
      version: row.version,
      signer: (report.signedBy ? names.get(report.signedBy) : undefined) ?? null,
      at: report.signedAt.toISOString(),
    };
    break;
  }
  return {
    campaign: campaign
      ? {
          number: campaign.number,
          state: campaign.state,
          commit: campaign.commit,
          version: campaign.version,
        }
      : null,
    accepted,
  };
}

/**
 * Queues `koklo/version` on commit `sha` of `repository`, as the facts say; nothing without the port, for a short SHA
 * (GitHub wants the full one: the pull request's webhook publishes it later) or when Koklo has nothing to say.
 */
export async function queueVersionCheck(
  ctx: OperationContext,
  projectId: string,
  repository: string,
  sha: string,
  facts?: VersionCheckFacts,
): Promise<boolean> {
  if (!ctx.checks || !isFullSha(sha)) return false;
  const check = versionCheckOn(sha, facts ?? (await versionCheckFacts(ctx, projectId, repository)));
  if (!check) return false;
  await ctx.checks.publish({
    repository,
    sha,
    name: VERSION_CHECK,
    state: check.state,
    title: check.title,
    summary: check.summary,
    dates: check.dates,
  });
  return true;
}

/** What the acceptance reads of GitHub's pull request webhooks (KO-1011): the action and where the pull request goes. */
export interface PullRequestEvent {
  readonly action: string | null;
  readonly repository: string;
  /** The repository's default branch, as the webhook's payload says; null when it does not. */
  readonly defaultBranch: string | null;
  readonly pullRequest: {
    readonly number: number;
    readonly headSha: string;
    readonly base: string;
    readonly state: "open" | "closed";
  };
}

/** The actions that give a pull request a new head commit to check. */
const CHECKED_ACTIONS: ReadonlySet<string> = new Set(["opened", "synchronize", "reopened"]);

/**
 * A pull request towards the default branch opened, moved or reopened on a repository the project tried a campaign on
 * (KO-1011): its head commit gets `koklo/version`, green only on the commit the client accepted. Called as the platform
 * (no person) by the API's GitHub webhook route. Returns whether a check run was queued.
 */
export async function applyPullRequest(
  ctx: OperationContext,
  projectId: string,
  event: PullRequestEvent,
): Promise<boolean> {
  const pull = event.pullRequest;
  if (!event.action || !CHECKED_ACTIONS.has(event.action) || pull.state !== "open") return false;
  if (!event.defaultBranch || pull.base !== event.defaultBranch) return false;
  return queueVersionCheck(ctx, projectId, event.repository, pull.headSha);
}
