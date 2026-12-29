import { definePrivacy } from "@koklo/kit";
import { functionalRuns, functionalValidations } from "./db/tables.ts";

/**
 * What the module holds about a person: the proposal runs they asked Koklo for (KO-405), with their line of guidance
 * and their answers, and the groups a client validated (KO-507). Erasure keeps the run, which the project's spec came
 * from, and drops what they typed and their name; it keeps a validation, which the version's state rests on, without
 * her name (shown as a former member). The features are spec elements, not person data of these tables.
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const [runs, validations] = await Promise.all([
      ctx.db.select(functionalRuns, { where: { userId: person.userId } }),
      ctx.db.select(functionalValidations, { where: { userId: person.userId } }),
    ]);
    return {
      ...(runs.length === 0 ? {} : { functionalRuns: runs }),
      ...(validations.length === 0 ? {} : { functionalValidations: validations }),
    };
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.update(
      functionalRuns,
      { userId: person.userId },
      { userId: null, instruction: "", answers: null, conversationId: null },
    );
    await ctx.db.update(functionalValidations, { userId: person.userId }, { userId: null });
  },
  async exportOrganization({ ctx }) {
    // Nothing to add to the export of an organization that never ran one (and never previewed the module).
    const [runs, validations] = await Promise.all([
      ctx.db.select(functionalRuns),
      ctx.db.select(functionalValidations),
    ]);
    return {
      ...(runs.length === 0 ? {} : { functionalRuns: runs }),
      ...(validations.length === 0 ? {} : { functionalValidations: validations }),
    };
  },
});
