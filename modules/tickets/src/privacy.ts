import { definePrivacy } from "@koklo/kit";
import { ticketsBreakdowns, ticketsSprints, ticketsTickets } from "./db/tables.ts";

/**
 * What the module holds about a person (KO-027): the breakdowns and tickets she created and the tickets she holds. A
 * ticket is the project's work, not her own words: it stays when she is erased, without her name.
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const [breakdowns, created, held] = await Promise.all([
      ctx.db.select(ticketsBreakdowns, { where: { createdBy: person.userId } }),
      ctx.db.select(ticketsTickets, { where: { createdBy: person.userId } }),
      ctx.db.select(ticketsTickets, { where: { assigneeId: person.userId } }),
    ]);
    const tickets = [
      ...created,
      ...held.filter((ticket) => !created.some((own) => own.id === ticket.id)),
    ];
    return {
      ...(breakdowns.length > 0 ? { ticketsBreakdowns: breakdowns } : {}),
      ...(tickets.length > 0 ? { ticketsTickets: tickets } : {}),
    };
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.update(ticketsBreakdowns, { createdBy: person.userId }, { createdBy: null });
    await ctx.db.update(ticketsTickets, { createdBy: person.userId }, { createdBy: null });
    await ctx.db.update(ticketsTickets, { assigneeId: person.userId }, { assigneeId: null });
  },
  async exportOrganization({ ctx }) {
    const [breakdowns, sprints, tickets] = await Promise.all([
      ctx.db.select(ticketsBreakdowns),
      ctx.db.select(ticketsSprints),
      ctx.db.select(ticketsTickets),
    ]);
    return {
      ...(breakdowns.length > 0 ? { ticketsBreakdowns: breakdowns } : {}),
      ...(sprints.length > 0 ? { ticketsSprints: sprints } : {}),
      ...(tickets.length > 0 ? { ticketsTickets: tickets } : {}),
    };
  },
});
