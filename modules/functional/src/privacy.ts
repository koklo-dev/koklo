import { definePrivacy } from "@koklo/kit";
import {
  functionalChangeRequests,
  functionalFeatureValidations,
  functionalRuns,
  functionalValidations,
} from "./db/tables.ts";

/**
 * What the module holds about a person: the proposal runs they asked Koklo for (KO-405), with their line of guidance
 * and their answers, the groups a client validated (KO-507), and the changes a client asked for with the team's answers
 * (KO-508), and the features a later version changes that a client validated (KO-608). Erasure keeps the run, which the project's spec came from, and drops what they typed and their name; it
 * keeps a validation (of a group or of a feature), which the version's state rests on, without her name (shown as a former member). A change request
 * is her own words and goes with her, with the answer written on it (as the idea's comments, KO-307); an answer a team
 * member wrote to someone else stays for the project, without the member's name. The features are spec elements, not
 * person data of these tables.
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const [runs, validations, features, asked, answered] = await Promise.all([
      ctx.db.select(functionalRuns, { where: { userId: person.userId } }),
      ctx.db.select(functionalValidations, { where: { userId: person.userId } }),
      ctx.db.select(functionalFeatureValidations, { where: { userId: person.userId } }),
      ctx.db.select(functionalChangeRequests, { where: { userId: person.userId } }),
      ctx.db.select(functionalChangeRequests, { where: { answeredByUserId: person.userId } }),
    ]);
    // A request she asked and answered herself is not possible (the two sides differ), but is listed once anyway.
    const changes = [
      ...asked,
      // An answer is the member's own words; the request it answers is the client's, and stays out of his archive.
      ...answered
        .filter((row) => !asked.some((own) => own.id === row.id))
        .map((row) => ({
          id: row.id,
          projectId: row.projectId,
          version: row.version,
          groupId: row.groupId,
          answer: row.answer,
          answeredAt: row.answeredAt,
        })),
    ];
    return {
      ...(runs.length === 0 ? {} : { functionalRuns: runs }),
      ...(validations.length === 0 ? {} : { functionalValidations: validations }),
      ...(features.length === 0 ? {} : { functionalFeatureValidations: features }),
      ...(changes.length === 0 ? {} : { functionalChangeRequests: changes }),
    };
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.update(
      functionalRuns,
      { userId: person.userId },
      { userId: null, instruction: "", answers: null, conversationId: null },
    );
    await ctx.db.update(functionalValidations, { userId: person.userId }, { userId: null });
    await ctx.db.update(functionalFeatureValidations, { userId: person.userId }, { userId: null });
    await ctx.db.delete(functionalChangeRequests, { userId: person.userId });
    await ctx.db.update(
      functionalChangeRequests,
      { answeredByUserId: person.userId },
      { answeredByUserId: null },
    );
  },
  async exportOrganization({ ctx }) {
    // Nothing to add to the export of an organization that never ran one (and never previewed the module).
    const [runs, validations, features, changes] = await Promise.all([
      ctx.db.select(functionalRuns),
      ctx.db.select(functionalValidations),
      ctx.db.select(functionalFeatureValidations),
      ctx.db.select(functionalChangeRequests),
    ]);
    return {
      ...(runs.length === 0 ? {} : { functionalRuns: runs }),
      ...(validations.length === 0 ? {} : { functionalValidations: validations }),
      ...(features.length === 0 ? {} : { functionalFeatureValidations: features }),
      ...(changes.length === 0 ? {} : { functionalChangeRequests: changes }),
    };
  },
});
