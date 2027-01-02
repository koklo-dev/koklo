import { Conflict, Invalid, type OperationContext } from "@koklo/kit";
import { acceptanceCampaigns, acceptanceProposals, acceptanceTrials } from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import type { SignedGroup } from "../domain/proposal.ts";
import { followedOf, latestCampaign } from "./overview.ts";

/** The version the app follows, refused before any signature. */
export async function signedVersion(ctx: OperationContext, projectId: string, asked?: string) {
  const followed = await followedOf(ctx, projectId, asked);
  if (!followed) {
    throw new Invalid({
      key: "acceptance.error.noSignedVersion",
      message: "No version of the project is signed yet.",
    });
  }
  return followed;
}

/** A version whose tickets are not all done is not tried yet (`acceptance.error.notBuilt`, naming how many are open). */
export function refuseNotBuilt(followed: Awaited<ReturnType<typeof signedVersion>>) {
  if (followed.built) return;
  const count = followed.tickets.total - followed.tickets.done;
  throw new Invalid({
    key: "acceptance.error.notBuilt",
    params: { version: followed.number, count },
    message: `v${followed.number} is not built yet: ${count} of its tickets are not done.`,
  });
}

/** A campaign running or sent for the version refuses a new one (`acceptance.error.alreadyOpen`, 409). */
export async function refuseOpen(ctx: OperationContext, projectId: string, version: string) {
  const campaign = await latestCampaign(ctx, projectId, version);
  if (campaign && (campaign.state === "open" || campaign.state === "sent")) {
    throw new Conflict({
      key: "acceptance.error.alreadyOpen",
      params: { key: campaignKey(campaign.number), version },
      message: `Campaign ${campaignKey(campaign.number)} of v${version} is already open.`,
    });
  }
}

/** The signed version's groups, features and criteria, as the client signed them (`functional.signedSpec`). */
export async function signedGroups(
  ctx: OperationContext,
  projectId: string,
  version: string,
): Promise<SignedGroup[]> {
  const spec = await ctx.call<{ groups: SignedGroup[] }>("functional.signedSpec", {
    projectId,
    version,
  });
  return spec.groups;
}

/** The latest proposal of the version nobody opened yet. */
export async function waitingProposal(ctx: OperationContext, projectId: string, version: string) {
  const [waiting] = await ctx.db.select(acceptanceProposals, {
    where: { projectId, version, openedAt: null },
    orderBy: [{ column: "createdAt", direction: "desc" }],
    limit: 1,
  });
  return waiting;
}

/**
 * The trials the team edits now: the open campaign's once it runs, else those of the proposal waiting. Null when the
 * version has neither.
 */
export async function currentTrials(ctx: OperationContext, projectId: string, version: string) {
  const campaign = await latestCampaign(ctx, projectId, version);
  if (campaign && campaign.state === "open") {
    const [trials, [proposal]] = await Promise.all([
      ctx.db.select(acceptanceTrials, {
        where: { campaignId: campaign.id },
        orderBy: [{ column: "number", direction: "asc" }],
      }),
      ctx.db.select(acceptanceProposals, { where: { campaignId: campaign.id }, limit: 1 }),
    ]);
    return proposal ? { campaign, proposalId: proposal.id, trials } : null;
  }
  if (campaign) return null;
  const proposal = await waitingProposal(ctx, projectId, version);
  if (!proposal) return null;
  const trials = await ctx.db.select(acceptanceTrials, {
    where: { proposalId: proposal.id },
    orderBy: [{ column: "number", direction: "asc" }],
  });
  return { campaign: null, proposalId: proposal.id, trials };
}

/** The person who acts, or null for the system. */
export const actorId = (ctx: OperationContext): string | null =>
  ctx.actor.kind === "system" ? null : ctx.actor.userId;

/** The key the project's next campaign takes, after its highest. */
export async function nextCampaignNumber(ctx: OperationContext, projectId: string) {
  const [highest] = await ctx.db.select(acceptanceCampaigns, {
    where: { projectId },
    orderBy: [{ column: "number", direction: "desc" }],
    limit: 1,
  });
  return (highest?.number ?? 0) + 1;
}

/** The campaign of the version the app follows, refused before one is opened (`acceptance.error.noCampaign`). */
export async function campaignOf(ctx: OperationContext, projectId: string, versionId?: string) {
  const followed = await signedVersion(ctx, projectId, versionId);
  const campaign = await latestCampaign(ctx, projectId, followed.number);
  if (!campaign) {
    throw new Invalid({
      key: "acceptance.error.noCampaign",
      params: { version: followed.number },
      message: `No acceptance campaign is open for v${followed.number}.`,
    });
  }
  return campaign;
}
