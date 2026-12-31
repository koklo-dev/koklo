import { Conflict, defineOperation, Forbidden, Invalid, NotFound, z } from "@koklo/kit";
import { CLIENT_HOME } from "../domain/address.ts";
import { type DesignSystem, SYSTEM_KIND } from "../domain/spec.ts";
import { message } from "../messages.ts";
import { held } from "./held.ts";
import { projectClientOf, refuseClient, SystemOut, systemOut } from "./read.ts";
import { openRequestOf, requestsOfProject } from "./requests.ts";

const ProjectInput = z.object({ projectId: z.uuid() });

/** The person who acts (the team member, or the person whose agent acts); a system call accepts nothing. */
export function personOf(ctx: Parameters<typeof refuseClient>[0], what: string): string {
  if (ctx.actor.kind === "system") throw new Forbidden({ message: `${what} is done by a person.` });
  return ctx.actor.userId;
}

export const acceptSystem = defineOperation({
  id: "design.acceptSystem",
  summary:
    'The team accepts the design system Koklo proposed ("Accepter", KO-703): design/system.yaml moves from proposed to accepted, with who accepted it and when. It is then sent to the client to validate (design.sendSystem). Refused while there is no design system, and for one already accepted or validated.',
  permission: "design.write",
  effect: "write",
  input: ProjectInput,
  output: z.object({ system: SystemOut }),
  async run({ ctx }) {
    await refuseClient(ctx);
    const by = personOf(ctx, "Accepting a design system");
    const current = await held<DesignSystem>(ctx, SYSTEM_KIND);
    if (!current) throw new NotFound({ key: "design.error.noSystem", message: "No design system" });
    if (current.data.state !== "proposed") {
      throw new Conflict({
        key: "design.error.alreadyAccepted",
        message: "The design system is already accepted.",
      });
    }
    const system: DesignSystem = {
      ...current.data,
      state: "accepted",
      accepted: { by, at: new Date().toISOString() },
    };
    await ctx.spec.write({
      op: "update",
      kind: SYSTEM_KIND,
      key: current.key,
      baseVersion: current.version,
      data: system as unknown as Record<string, unknown>,
    });
    return { system: await systemOut(ctx, system) };
  },
  log: () => message("design.log.systemAccepted", {}),
});

export const sendSystem = defineOperation({
  id: "design.sendSystem",
  summary:
    'The team sends the accepted design system to the client to validate ("Envoyer à Marie", KO-703): design/system.yaml keeps when and by whom, the client is told in her bell, and she reads it in "Votre projet" as "La charte", with "Valider" and "Demander un changement" (design.validateSystem, design.requestSystemChange). Sending it again is for after she asked for a change. Refused for a system not accepted yet, a validated one, and one already with her that she asked nothing on.',
  permission: "design.write",
  // It tells the client: from an agent, a person confirms it first.
  effect: "irreversible",
  input: ProjectInput,
  output: z.object({
    sentAt: z.string(),
    /** The first name of the project's client; null when none is known. */
    client: z.string().nullable(),
  }),
  async run({ ctx }) {
    await refuseClient(ctx);
    const by = personOf(ctx, "Sending a design system");
    const current = await held<DesignSystem>(ctx, SYSTEM_KIND);
    if (!current) throw new NotFound({ key: "design.error.noSystem", message: "No design system" });
    if (current.data.state !== "accepted") {
      throw new Invalid({
        key:
          current.data.state === "validated"
            ? "design.error.alreadyValidated"
            : "design.error.notAccepted",
        message: "Only an accepted design system is sent to the client.",
      });
    }
    if (current.data.sent && !openRequestOf(await requestsOfProject(ctx), current.data)) {
      throw new Conflict({
        key: "design.error.alreadySent",
        message: "The design system is already with the client.",
      });
    }
    const at = new Date().toISOString();
    const system: DesignSystem = { ...current.data, sent: { by, at } };
    await ctx.spec.write({
      op: "update",
      kind: SYSTEM_KIND,
      key: current.key,
      baseVersion: current.version,
      data: system as unknown as Record<string, unknown>,
    });
    const person = (await ctx.people.names([by])).get(by) ?? "";
    // Only the client side holds design.validate (a `clientOnly` permission): she is the one told.
    await ctx.people.notify({
      to: { holding: "design.validate" },
      app: "idea",
      path: CLIENT_HOME,
      message: message("design.notice.systemSent", {
        person,
        named: person === "" ? "no" : "yes",
      }),
      detail: message("design.notice.systemSentDetail", {}),
    });
    return { sentAt: at, client: (await projectClientOf(ctx)).firstName };
  },
  log: () => message("design.log.systemSent", {}),
});
