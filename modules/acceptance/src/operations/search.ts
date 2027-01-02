import { defineSearch, searchInput } from "@koklo/kit";
import { acceptanceScenarios, acceptanceTrials } from "../db/tables.ts";
import { findChecks } from "../domain/search.ts";
import { followedOf, latestCampaign, VersionNumber } from "./overview.ts";

/**
 * `acceptance.search` (KO-1004): the campaign's groups, features, scenarios and the client's trials for search ⌘K, by
 * number (F-016, TS-016-1, E-07) or words, accents and case aside.
 */
export const searchAcceptance = defineSearch({
  module: "acceptance",
  permission: "acceptance.read",
  summary:
    "Finds, in the acceptance campaign of the version the app follows (KO-1004; `versionId` names a signed version, such as 0.1.0), its groups, features, scenarios and the client's trials, by number (F-016, TS-016-1, E-07) or words of their title or criterion, accents and case aside. Each result opens its page in the Acceptance app. Nothing before a campaign is open. The agency's.",
  input: searchInput.extend({ versionId: VersionNumber.optional() }),
  async run({ input, ctx }) {
    if (!input.projectId) return { items: [] };
    const followed = await followedOf(ctx, input.projectId, input.versionId);
    const campaign = followed
      ? await latestCampaign(ctx, input.projectId, followed.number)
      : undefined;
    if (!campaign) return { items: [] };
    const [scenarios, trials] = await Promise.all([
      ctx.db.select(acceptanceScenarios, { where: { campaignId: campaign.id } }),
      ctx.db.select(acceptanceTrials, { where: { campaignId: campaign.id } }),
    ]);
    const found = findChecks(input.query, { groups: campaign.groups, scenarios, trials });
    return {
      items: found.slice(0, input.limit).map((item) => ({
        id: item.id,
        title: item.title,
        detail: { key: `acceptance.search.${item.kind}`, params: item.params },
        app: "acceptance",
        path: item.path,
      })),
    };
  },
});
