import { definePrivacy } from "@koklo/kit";
import {
  acceptanceCampaigns,
  acceptanceProposals,
  acceptanceScenarios,
  acceptanceTrials,
} from "./db/tables.ts";

/**
 * What the module holds about a person (KO-027): the campaigns she opened, the proposals she asked Koklo for and the
 * scenarios whose result she recorded (KO-1003). All are the project's work, not her own words: exported with her, kept
 * without her name when she is erased. The trials are the client's tasks, tied to no person.
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const [opened, asked, recorded] = await Promise.all([
      ctx.db.select(acceptanceCampaigns, { where: { openedBy: person.userId } }),
      ctx.db.select(acceptanceProposals, { where: { createdBy: person.userId } }),
      ctx.db.select(acceptanceScenarios, { where: { recordedBy: person.userId } }),
    ]);
    return {
      ...(opened.length > 0 ? { acceptanceCampaigns: opened } : {}),
      ...(asked.length > 0 ? { acceptanceProposals: asked } : {}),
      ...(recorded.length > 0 ? { acceptanceScenarios: recorded } : {}),
    };
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.update(acceptanceCampaigns, { openedBy: person.userId }, { openedBy: null });
    await ctx.db.update(acceptanceProposals, { createdBy: person.userId }, { createdBy: null });
    await ctx.db.update(acceptanceScenarios, { recordedBy: person.userId }, { recordedBy: null });
  },
  async exportOrganization({ ctx }) {
    const [campaigns, proposals, scenarios, trials] = await Promise.all([
      ctx.db.select(acceptanceCampaigns),
      ctx.db.select(acceptanceProposals),
      ctx.db.select(acceptanceScenarios),
      ctx.db.select(acceptanceTrials),
    ]);
    return {
      ...(campaigns.length > 0 ? { acceptanceCampaigns: campaigns } : {}),
      ...(proposals.length > 0 ? { acceptanceProposals: proposals } : {}),
      ...(scenarios.length > 0 ? { acceptanceScenarios: scenarios } : {}),
      ...(trials.length > 0 ? { acceptanceTrials: trials } : {}),
    };
  },
});
