import { defineOperation, Invalid, NotFound, z } from "@koklo/kit";
import { deliveryDeployments } from "../db/tables.ts";
import { message } from "../messages.ts";

/** A ticket's title: at most 120 characters. */
const TITLE_MAX = 120;

/**
 * "Créer un ticket" on a failed go-live (KO-1106): a blocking ticket in the version's last sprint (tickets.createDefect),
 * titled after what Koklo read in the log, one per deployment (asked again, it gives the same ticket).
 */
export const createFailureTicket = defineOperation({
  id: "delivery.failureTicket",
  summary:
    "Makes the ticket of a failed deployment (KO-1106; `deploymentId` from delivery.goLive or delivery.history): a blocking ticket in the last sprint of its version, titled after what Koklo read in its log (tickets.createDefect), one per deployment (asked again, the same ticket). Refused for a deployment that did not fail or names no version. Owner, Admin and Developer, and their agents.",
  permission: "delivery.report",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    deploymentId: z.uuid(),
    title: z.string().trim().max(TITLE_MAX).optional(),
  }),
  output: z.object({ key: z.string(), version: z.string() }),
  async run({ input, ctx }) {
    const [row] = await ctx.db.select(deliveryDeployments, {
      where: { id: input.deploymentId, projectId: input.projectId },
      limit: 1,
    });
    if (!row) throw new NotFound({ message: `Deployment ${input.deploymentId} not found` });
    if (row.state !== "failed" && row.health !== "silent") {
      throw new Invalid({ key: "delivery.error.notFailed" });
    }
    if (!row.version) throw new Invalid({ key: "delivery.error.noVersion" });
    const reason = row.failure
      ? ctx.t(row.failure.reason.key, row.failure.reason.params ?? {})
      : ctx.t("delivery.failure.silent");
    const title = (
      input.title ?? ctx.t("delivery.failure.ticketTitle", { version: row.version, reason })
    ).slice(0, TITLE_MAX);
    const made = await ctx.call<{ key: string }>("tickets.createDefect", {
      projectId: input.projectId,
      version: row.version,
      returnId: row.id,
      title,
      defect: "blocking",
      features: [],
    });
    return { key: made.key, version: row.version };
  },
  log: ({ output }) => message("delivery.log.ticket", { key: output.key, version: output.version }),
});
