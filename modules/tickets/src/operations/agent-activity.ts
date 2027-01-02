/**
 * What each agent does now (KO-909): the Agents app's `En ce moment` column and its sheet's status card read the open
 * ticket sessions of the project, one line an agent, in the reader's language. An agent is its personal token's id.
 */
import { defineOperation, type OperationContext, z } from "@koklo/kit";
import { ticketsSessionSteps, ticketsSessions, ticketsTickets } from "../db/tables.ts";
import { ticketKey } from "../domain/tickets.ts";
import { reviewersOf } from "./pull-request.ts";
import { latestPullRequests, waitsForReview } from "./pull-request-rows.ts";
import { fixesOf } from "./screen-rows.ts";

/** What the agent is at on its ticket, the most telling first. */
export const ACTIVITY_KINDS = ["fix", "review", "pullRequest", "blocked", "working"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

const Activity = z.object({
  /** The agent: its personal token's id. */
  agentId: z.string(),
  /** `TK-110`. */
  key: z.string(),
  title: z.string(),
  kind: z.enum(ACTIVITY_KINDS),
  /** The short line of the list: `attend la relecture`, `corrige un écart de 6 px`. */
  now: z.string(),
  /** The sheet's sentence: `Pull request #42 ouverte, elle attend la relecture de Karim.` */
  detail: z.string(),
  startedAt: z.string(),
});
export type AgentActivityRead = z.infer<typeof Activity>;

/** The last thing the session says: its latest step, in the reader's language or the agent's own words. */
async function lastSteps(ctx: OperationContext, sessionIds: readonly string[]) {
  const last = new Map<string, string>();
  if (sessionIds.length === 0) return last;
  const steps = await ctx.db.select(ticketsSessionSteps, {
    where: { sessionId: [...sessionIds] },
    orderBy: [{ column: "at", direction: "desc" }],
  });
  for (const step of steps) {
    if (last.has(step.sessionId)) continue;
    const text =
      step.words ??
      (step.messageKey ? ctx.t({ key: step.messageKey, params: step.params ?? {} }) : "");
    if (text) last.set(step.sessionId, text);
  }
  return last;
}

export const readAgentActivity = defineOperation({
  id: "tickets.agentActivity",
  summary:
    "What each agent does now in a project (KO-909), as the Agents app shows it: one line per open agent session, with the agent (its token's id), the ticket's key and title, what it is at (fix: the built screen drifts and a fix was asked; review: its pull request waits for a person's review; pullRequest: its pull request is open; blocked; working) with a short line and a sentence in the reader's language, and when the session started. The agency's.",
  permission: "tickets.read",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({ agents: z.array(Activity) }),
  async run({ input, ctx }) {
    const sessions = await ctx.db.select(ticketsSessions, {
      where: { projectId: input.projectId, state: "working" },
      orderBy: [{ column: "startedAt", direction: "desc" }],
    });
    // An agent holds one session at a time in practice: its latest one speaks for it.
    const latest = new Map<string, (typeof sessions)[number]>();
    for (const session of sessions) {
      if (!latest.has(session.agentTokenId)) latest.set(session.agentTokenId, session);
    }
    const held = [...latest.values()];
    if (held.length === 0) return { agents: [] };
    const ticketIds = [...new Set(held.map((session) => session.ticketId))];
    const [tickets, pulls, fixes, steps] = await Promise.all([
      ctx.db.select(ticketsTickets, { where: { id: ticketIds } }),
      latestPullRequests(ctx, ticketIds),
      fixesOf(ctx, ticketIds),
      lastSteps(
        ctx,
        held.map((session) => session.id),
      ),
    ]);
    const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
    const agents: AgentActivityRead[] = [];
    for (const session of held) {
      const ticket = byId.get(session.ticketId);
      if (!ticket) continue;
      const key = ticketKey(ticket.number);
      const pull = pulls.get(ticket.id);
      const fix = fixes.get(ticket.id);
      const base = {
        agentId: session.agentTokenId,
        key,
        title: ticket.title,
        startedAt: session.startedAt.toISOString(),
      };
      const largest = fix?.elements.reduce<(typeof fix.elements)[number] | undefined>(
        (best, element) =>
          best === undefined || (element.pixels ?? 0) > (best.pixels ?? 0) ? element : best,
        undefined,
      );
      if (largest) {
        agents.push({
          ...base,
          kind: "fix",
          now:
            largest.pixels === null
              ? ctx.t("tickets.activity.fixMissing")
              : ctx.t("tickets.activity.fix", { pixels: largest.pixels }),
          detail: ctx.t("tickets.activity.fixDetail", { summary: largest.text }),
        });
      } else if (pull?.state === "open" && waitsForReview(pull)) {
        const reviewers = await reviewersOf(ctx, pull.personId ?? null);
        agents.push({
          ...base,
          kind: "review",
          now: ctx.t("tickets.activity.review"),
          detail:
            reviewers.length > 0
              ? ctx.t("tickets.activity.reviewDetail", {
                  number: pull.number,
                  names: new Intl.ListFormat(ctx.locale, { type: "disjunction" }).format(reviewers),
                })
              : ctx.t("tickets.activity.reviewDetailAnyone", { number: pull.number }),
        });
      } else if (pull?.state === "open") {
        const said = ctx.t("tickets.activity.pullRequest", { number: pull.number });
        agents.push({ ...base, kind: "pullRequest", now: said, detail: `${said}.` });
      } else if (ticket.blockedReason) {
        agents.push({
          ...base,
          kind: "blocked",
          now: ctx.t("tickets.activity.blocked"),
          detail: ticket.blockedReason,
        });
      } else {
        agents.push({
          ...base,
          kind: "working",
          now: ctx.t("tickets.activity.working"),
          detail: steps.get(session.id) ?? ctx.t("tickets.activity.workingDetail", { key }),
        });
      }
    }
    return { agents };
  },
});
