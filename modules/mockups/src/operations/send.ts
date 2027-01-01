/**
 * Sending a screen to the client (KO-806, "Valider, envoyer à Marie"): the team reviewed the drawn screen and sends it
 * to her to validate. The Design owns screen states, so the screen moves to `with_client` through
 * `design.markScreenSent`; this operation checks the mockup first (every support the client validates on is drawn) and
 * tells her in her bell, in her language (a stored message, read in the reader's locale).
 */
import { Conflict, defineOperation, Forbidden, NotFound, z } from "@koklo/kit";
import {
  type DesignSupportRow,
  keptSupports,
  SUPPORT_IDS,
  type SupportId,
} from "../domain/screens.ts";
import { mockupAt, VersionId } from "../domain/stored.ts";
import { message } from "../messages.ts";
import { ScreenId } from "./drawings.ts";
import { clientOf, refuseClient } from "./screens.ts";

/** Her screen in "Votre projet" (the Design's client page, KO-710): `/design/ecrans/S-05`. */
export const clientScreenPath = (id: string) => `/design/ecrans/${encodeURIComponent(id)}`;

/** The supports the client validates on that the mockup does not draw, in the supports' order. */
export function missingSupports(
  supports: readonly DesignSupportRow[],
  drawn: readonly SupportId[],
): SupportId[] {
  return keptSupports(supports)
    .filter((support) => support.clientValidates && !drawn.includes(support.id))
    .map((support) => support.id);
}

export const SendOut = z.object({
  screen: z.string(),
  /** The revision sent: the current one, which the client validates. */
  revision: z.number().int(),
  state: z.literal("with_client"),
  /** False when the screen was already with the client: she is not told twice. */
  changed: z.boolean(),
  /** How many people were told (the project's client side). */
  notified: z.number().int(),
  /** The client's first name; null when none can be read. */
  client: z.string().nullable(),
});
export type SendRead = z.infer<typeof SendOut>;

export const sendToClient = defineOperation({
  id: "mockups.sendToClient",
  summary:
    'The team validates a drawn screen and sends it to the client to validate (KO-806, "Valider, envoyer à Marie"): the screen goes from to_review to with_client (through design.markScreenSent) and the client is told in her bell, in her language; she validates it, or asks for a change, in her project. A screen she had validated and that was redrawn or retouched since goes back to her the same way, and she is told it comes back. Refused while a support the client validates on (design.supports, clientValidates) is not drawn in the current revision (the error names it), for a screen not drawn yet, already validated, set aside or in a version signed or frozen. `versionId` (0.2.0) sends the screen\'s change for that version (KO-810). Koklo\'s warnings never block. A screen already with the client stays so and she is not told again. Team only; needs design.write.',
  permission: "design.write",
  // It tells the client: from an agent, a person confirms it first.
  effect: "irreversible",
  input: z.object({
    projectId: z.uuid(),
    screenId: ScreenId,
    /** The version whose change of the screen is sent (`0.2.0`, KO-810); left out, the screen's own. */
    versionId: VersionId.optional(),
  }),
  output: SendOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    if (ctx.actor.kind === "system") {
      throw new Forbidden({ message: "Sending a screen to the client is done by a person." });
    }
    const by = ctx.actor.userId;
    const data = (await mockupAt(ctx, input.screenId, input.versionId)).data;
    if (!data) {
      throw new NotFound({
        key: "mockups.error.notDrawn",
        params: { id: input.screenId },
        message: `${input.screenId} is not drawn yet.`,
      });
    }
    const { supports } = await ctx.call<{ supports: DesignSupportRow[] }>("design.supports", {
      projectId: input.projectId,
    });
    const drawn = SUPPORT_IDS.filter((id) => data.supports.includes(id));
    const missing = missingSupports(supports, drawn);
    const [first] = missing;
    if (first) {
      throw new Conflict({
        key: "mockups.error.supportsMissing",
        params: { id: input.screenId, support: first, others: missing.length - 1 },
        message: `${input.screenId} is not drawn on ${missing.join(", ")}, where the client validates it too: draw it there first.`,
      });
    }
    const marked = await ctx.call<{ title: string; changed: boolean }>("design.markScreenSent", {
      projectId: input.projectId,
      screenId: input.screenId,
      ...(input.versionId ? { versionId: input.versionId } : {}),
    });
    let notified = 0;
    if (marked.changed) {
      const person = (await ctx.people.names([by])).get(by)?.split(/\s+/)[0] ?? "";
      // Only the client side holds design.validate (a `clientOnly` permission): she is the one told.
      notified = await ctx.people.notify({
        to: { holding: "design.validate" },
        app: "idea",
        path: clientScreenPath(input.screenId),
        // A screen she had validated, redrawn or retouched since (KO-808): she is told it comes back to her.
        message: message(data.validated ? "mockups.notice.resent" : "mockups.notice.sent", {
          person,
          named: person === "" ? "no" : "yes",
          title: marked.title,
        }),
        detail: message("mockups.notice.sentDetail", {}),
      });
    }
    return {
      screen: input.screenId,
      revision: data.revision,
      state: "with_client" as const,
      changed: marked.changed,
      notified,
      client: await clientOf(ctx),
    };
  },
  log: ({ output }) =>
    output.changed
      ? message("mockups.log.sent", { screen: output.screen, revision: output.revision })
      : null,
});
