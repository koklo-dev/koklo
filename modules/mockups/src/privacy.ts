import { definePrivacy } from "@koklo/kit";
import { mockupsComments, mockupsDrawings } from "./db/tables.ts";

/**
 * What the module holds about a person (KO-027): the drawing sessions she launched and the words she pinned on a
 * mockup or answered. Her words are her own and go with her when she is erased, as the Design's change requests do;
 * a session she launched stays with the project, without her name; a word she resolved stays, without who resolved it.
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const [drawings, comments] = await Promise.all([
      ctx.db.select(mockupsDrawings, { where: { startedBy: person.userId } }),
      ctx.db.select(mockupsComments, { where: { authorId: person.userId } }),
    ]);
    return {
      ...(drawings.length > 0 ? { mockupsDrawings: drawings } : {}),
      ...(comments.length > 0 ? { mockupsComments: comments } : {}),
    };
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.delete(mockupsComments, { authorId: person.userId });
    await ctx.db.update(mockupsComments, { resolvedBy: person.userId }, { resolvedBy: null });
    await ctx.db.update(mockupsDrawings, { startedBy: person.userId }, { startedBy: null });
  },
  async exportOrganization({ ctx }) {
    const [drawings, comments] = await Promise.all([
      ctx.db.select(mockupsDrawings),
      ctx.db.select(mockupsComments),
    ]);
    return {
      ...(drawings.length > 0 ? { mockupsDrawings: drawings } : {}),
      ...(comments.length > 0 ? { mockupsComments: comments } : {}),
    };
  },
});
