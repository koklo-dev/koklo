import { definePrivacy } from "@koklo/kit";
import { designChangeRequests } from "./db/tables.ts";

/**
 * What the module holds about a person: the changes a client asked for on the design system (KO-703). A request is her
 * own words and goes with her when she is erased, as the Functional spec's requests do (KO-508). Her validation of the
 * design system is a step of `design/system.yaml` (a spec element, not person data of these tables); the client's logo
 * holds nobody.
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const asked = await ctx.db.select(designChangeRequests, { where: { userId: person.userId } });
    return asked.length === 0 ? {} : { designChangeRequests: asked };
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.delete(designChangeRequests, { userId: person.userId });
  },
  async exportOrganization({ ctx }) {
    const asked = await ctx.db.select(designChangeRequests);
    return asked.length === 0 ? {} : { designChangeRequests: asked };
  },
});
