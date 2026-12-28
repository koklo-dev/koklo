import { definePrivacy } from "@koklo/kit";
import { functionalRuns } from "./db/tables.ts";

/**
 * What the module holds about a person: the proposal runs they asked Koklo for (KO-405), with their line of guidance
 * and their answers. Erasure keeps the run, which the project's spec came from, and drops what they typed and their
 * name. The features are spec elements, not person data of this table.
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const runs = await ctx.db.select(functionalRuns, { where: { userId: person.userId } });
    return runs.length === 0 ? {} : { functionalRuns: runs };
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.update(
      functionalRuns,
      { userId: person.userId },
      { userId: null, instruction: "", answers: null, conversationId: null },
    );
  },
  async exportOrganization({ ctx }) {
    // Nothing to add to the export of an organization that never ran one (and never previewed the module).
    const runs = await ctx.db.select(functionalRuns);
    return runs.length === 0 ? {} : { functionalRuns: runs };
  },
});
