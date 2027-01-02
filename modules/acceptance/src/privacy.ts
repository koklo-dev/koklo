import { definePrivacy } from "@koklo/kit";
import { acceptanceCampaigns } from "./db/tables.ts";

/**
 * What the module holds about a person (KO-027): the campaigns she opened. A campaign is the project's work, not her own
 * words: exported with her, kept without her name when she is erased.
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const opened = await ctx.db.select(acceptanceCampaigns, { where: { openedBy: person.userId } });
    return opened.length > 0 ? { acceptanceCampaigns: opened } : {};
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.update(acceptanceCampaigns, { openedBy: person.userId }, { openedBy: null });
  },
  async exportOrganization({ ctx }) {
    const campaigns = await ctx.db.select(acceptanceCampaigns);
    return campaigns.length > 0 ? { acceptanceCampaigns: campaigns } : {};
  },
});
