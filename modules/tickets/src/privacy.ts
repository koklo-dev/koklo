import { definePrivacy } from "@koklo/kit";
import {
  ticketsBreakdowns,
  ticketsPullRequests,
  ticketsSessionSteps,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "./db/tables.ts";

/**
 * What the module holds about a person (KO-027): the breakdowns and tickets she created and the tickets she holds. A
 * ticket is the project's work, not her own words: it stays when she is erased, without her name. Her agents' sessions
 * and their steps (KO-906) are hers, in her agents' words: exported with her, erased with her. A pull request she or
 * her agent opened (KO-907) is the project's work: exported with her, kept without her name when she is erased (its
 * GitHub login is GitHub's, not Koklo's).
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const [breakdowns, created, held, sessions, pulls] = await Promise.all([
      ctx.db.select(ticketsBreakdowns, { where: { createdBy: person.userId } }),
      ctx.db.select(ticketsTickets, { where: { createdBy: person.userId } }),
      ctx.db.select(ticketsTickets, { where: { assigneeId: person.userId } }),
      ctx.db.select(ticketsSessions, { where: { personId: person.userId } }),
      ctx.db.select(ticketsPullRequests, { where: { personId: person.userId } }),
    ]);
    const steps =
      sessions.length > 0
        ? await ctx.db.select(ticketsSessionSteps, {
            where: { sessionId: sessions.map((session) => session.id) },
          })
        : [];
    const tickets = [
      ...created,
      ...held.filter((ticket) => !created.some((own) => own.id === ticket.id)),
    ];
    return {
      ...(breakdowns.length > 0 ? { ticketsBreakdowns: breakdowns } : {}),
      ...(tickets.length > 0 ? { ticketsTickets: tickets } : {}),
      ...(sessions.length > 0 ? { ticketsSessions: sessions } : {}),
      ...(steps.length > 0 ? { ticketsSessionSteps: steps } : {}),
      ...(pulls.length > 0 ? { ticketsPullRequests: pulls } : {}),
    };
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.update(ticketsBreakdowns, { createdBy: person.userId }, { createdBy: null });
    await ctx.db.update(ticketsTickets, { createdBy: person.userId }, { createdBy: null });
    await ctx.db.update(ticketsTickets, { assigneeId: person.userId }, { assigneeId: null });
    await ctx.db.update(
      ticketsPullRequests,
      { personId: person.userId },
      { personId: null, agentTokenId: null },
    );
    const sessions = await ctx.db.select(ticketsSessions, { where: { personId: person.userId } });
    if (sessions.length > 0) {
      await ctx.db.delete(ticketsSessionSteps, {
        sessionId: sessions.map((session) => session.id),
      });
      await ctx.db.delete(ticketsSessions, { personId: person.userId });
    }
  },
  async exportOrganization({ ctx }) {
    const [breakdowns, sprints, tickets, sessions, steps, pulls] = await Promise.all([
      ctx.db.select(ticketsBreakdowns),
      ctx.db.select(ticketsSprints),
      ctx.db.select(ticketsTickets),
      ctx.db.select(ticketsSessions),
      ctx.db.select(ticketsSessionSteps),
      ctx.db.select(ticketsPullRequests),
    ]);
    return {
      ...(breakdowns.length > 0 ? { ticketsBreakdowns: breakdowns } : {}),
      ...(sprints.length > 0 ? { ticketsSprints: sprints } : {}),
      ...(tickets.length > 0 ? { ticketsTickets: tickets } : {}),
      ...(sessions.length > 0 ? { ticketsSessions: sessions } : {}),
      ...(steps.length > 0 ? { ticketsSessionSteps: steps } : {}),
      ...(pulls.length > 0 ? { ticketsPullRequests: pulls } : {}),
    };
  },
});
