/**
 * What the Tickets module does when another module's event happens (ADR 0004: modules talk through events). Run by the
 * worker as the platform, possibly more than once for one event: every reaction is idempotent.
 */
import { defineSubscription, Invalid, z } from "@koklo/kit";
import { makeDefect } from "./operations/defects.ts";

const ReservesSigned = z.object({
  projectId: z.uuid(),
  version: z.string(),
  reserves: z.array(z.object({ returnId: z.uuid(), title: z.string().min(1) })),
});

/**
 * The client signed the acceptance report with reserves (KO-1010): each reserve becomes a minor defect's ticket in the
 * version's last sprint, as `acceptance.classify` would make it (she may not manage tickets, so the platform does). The
 * Acceptance module hears of each ticket through `tickets.defectChanged` and writes it on the reserve's return. A
 * version without a sprint keeps its reserves as returns, which the team classifies.
 */
export const ticketReserves = defineSubscription({
  id: "tickets.ticket-reserves",
  event: "acceptance.reservesSigned",
  optional: true,
  summary:
    "Makes a minor defect's ticket for each reserve the client signed the acceptance report with, in the version's last sprint.",
  async run({ event, ctx }) {
    const payload = ReservesSigned.safeParse(event.payload);
    if (!payload.success) return;
    const { projectId, version, reserves } = payload.data;
    for (const reserve of reserves) {
      const made = await makeDefect(ctx, {
        projectId,
        version,
        returnId: reserve.returnId,
        title: reserve.title.slice(0, 200),
        defect: "minor",
        features: [],
      }).catch((error: unknown) => {
        // No sprint to hold it: the reserve stays a return the team classifies. Anything else is retried.
        if (error instanceof Invalid) return null;
        throw error;
      });
      if (!made?.created) continue;
      await ctx.emit("tickets.defectChanged", {
        returnId: reserve.returnId,
        ticket: made.key,
        done: false,
      });
    }
  },
});
