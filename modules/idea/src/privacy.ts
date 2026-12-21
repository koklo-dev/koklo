import { definePrivacy } from "@koklo/kit";
import { ideaComments } from "./db/tables.ts";

/**
 * What the module holds about a person: the comments of the idea (KO-307), written by a client and answered by the
 * team.
 * - Export: the messages she wrote, and for the Owner every message of the organization. The answers other people wrote
 *   in her threads are theirs, not hers: they are not in her export (a decision, see the PR of KO-307).
 * - Erasure: what a client wrote is her own words and goes with her, with the thread under it (the team's answers to
 *   her only make sense next to them). What a team member wrote in answer to someone else stays for the project, without
 *   her name (shown as a former member).
 * The pages themselves are spec elements, written by the team, and are not person data of this table.
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const rows = await ctx.db.select(ideaComments, { where: { authorId: person.userId } });
    return rows.length === 0 ? {} : { comments: rows };
  },
  async erasePerson({ person, ctx }) {
    // Her own comments, and the answers in the threads they open: the foreign key removes them with the comment.
    await ctx.db.delete(ideaComments, { authorId: person.userId, side: "client" });
    await ctx.db.update(ideaComments, { authorId: person.userId }, { authorId: null });
  },
  async exportOrganization({ ctx }) {
    return { comments: await ctx.db.select(ideaComments) };
  },
});
