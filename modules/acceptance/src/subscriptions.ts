/**
 * What the Acceptance module does when another module's event happens (ADR 0004: modules talk through events). Run by
 * the worker as the platform, possibly more than once for one event: every reaction is idempotent.
 */
import { defineSubscription, z } from "@koklo/kit";
import { acceptanceReturns, acceptanceTrials } from "./db/tables.ts";

const DefectChanged = z.object({ returnId: z.uuid(), ticket: z.string(), done: z.boolean() });

/**
 * A defect's ticket entered `Terminé` (KO-1007): its return closes, dated when the ticket was done, and the client's
 * trial it came from goes back to `À rejouer` ("Corrigé : vous pouvez réessayer."). The ticket left `Terminé`: the
 * return opens again (the trial stays to replay). A ticket just made for one of her reserves (KO-1010, made by the
 * Tickets module on `acceptance.reservesSigned`) is written on its return.
 */
export const closeFixedReturn = defineSubscription({
  id: "acceptance.close-fixed-return",
  event: "tickets.defectChanged",
  summary:
    "Closes the acceptance return whose defect's ticket is done and sends the client's trial back to replay; opens it again when the ticket leaves done.",
  async run({ event, ctx }) {
    const payload = DefectChanged.safeParse(event.payload);
    if (!payload.success) return;
    const { returnId, ticket, done } = payload.data;
    const [row] = await ctx.db.select(acceptanceReturns, { where: { id: returnId }, limit: 1 });
    if (!row || (row.class !== "blocking" && row.class !== "minor")) return;
    const named = row.ticket ? {} : { ticket };
    if (done === (row.closedAt != null)) {
      if (row.ticket) return;
      await ctx.db.update(acceptanceReturns, { id: row.id }, named);
      await ctx.emit("acceptance.changed", {});
      return;
    }
    await ctx.db.update(
      acceptanceReturns,
      { id: row.id },
      { ...named, closedAt: done ? event.occurredAt : null },
    );
    if (done && row.trialId) {
      const [trial] = await ctx.db.select(acceptanceTrials, {
        where: { id: row.trialId },
        limit: 1,
      });
      if (trial && (trial.state === "returned" || trial.state === "works")) {
        await ctx.db.update(acceptanceTrials, { id: trial.id }, { state: "to_replay" });
      }
    }
    await ctx.emit("acceptance.changed", {});
  },
});
