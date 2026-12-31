import {
  Conflict,
  defineOperation,
  Forbidden,
  Invalid,
  MAX_CLIENT_CHANGE_LENGTH,
  type OperationContext,
  z,
} from "@koklo/kit";
import { designChangeRequests } from "../db/tables.ts";
import {
  CLIENT_SYSTEM_STATES,
  cleanChangeText,
  clientSystemState,
  elisionOf,
  sharedWithClient,
  withClient,
} from "../domain/client.ts";
import { type DesignSystem, SYSTEM_KIND } from "../domain/spec.ts";
import { message } from "../messages.ts";
import { held } from "./held.ts";
import { changesOut, openRequestOf, projectOf, requestsDb, requestsOfProject } from "./requests.ts";

const ProjectInput = z.object({ projectId: z.uuid() });

const ClientTypeface = z.object({ font: z.string(), fallback: z.string(), weight: z.number() });

/** What she reads of the design system: names, values and usages, never the tokens, Koklo's reasons or revisions. */
const ClientSystem = z.object({
  colors: z.array(z.object({ name: z.string(), value: z.string(), usage: z.string() })),
  typography: z.object({
    titles: ClientTypeface,
    text: ClientTypeface,
    /** The words of the sample, in her product's terms; null when Koklo gave none. */
    sample: z.object({ title: z.string(), text: z.string() }).nullable(),
  }),
  components: z.array(z.object({ name: z.string(), role: z.string() })),
});

/** A change she asked for on it, as both sides read it: her words and when, names only. */
const ClientSystemChange = z.object({
  id: z.uuid(),
  text: z.string(),
  at: z.string(),
  /** Who asked (a display name); null for a former member. */
  author: z.string().nullable(),
  /** Asked by the caller. */
  mine: z.boolean(),
  /** It waits for the team: the system was not sent to her again since. */
  open: z.boolean(),
});

const nothing = {
  state: null,
  sent: null,
  validated: null,
  canValidate: false,
  canRequest: false,
  agency: { name: "", elide: "no" as const },
  system: null,
  changes: [],
};

/** Only the client validates the design system or asks for a change, in her own name: the agency never does it for her. */
async function clientOf(ctx: OperationContext, what: string): Promise<string> {
  if (ctx.actor.kind === "system") throw new Forbidden({ message: `${what} is done by a person.` });
  if (await ctx.can("design.write")) {
    throw new Forbidden({ key: "design.error.clientOnly", message: `${what} is the client's.` });
  }
  return ctx.actor.userId;
}

/** The design system with her, read again in the write's transaction, or why it is not. */
async function withHer(ctx: OperationContext) {
  const current = await held<DesignSystem>(ctx, SYSTEM_KIND);
  if (current?.data.state === "validated") {
    throw new Conflict({
      key: "design.error.alreadyValidated",
      message: "The design system is already validated.",
    });
  }
  if (!current || !withClient(current.data)) {
    throw new Invalid({
      key: "design.error.notWithClient",
      message: "No design system waits for the client's validation.",
    });
  }
  return current as typeof current & { data: DesignSystem };
}

export const clientSystem = defineOperation({
  id: "design.clientSystem",
  summary:
    'What the client reads of the design system once the team sent it to her (KO-703, "La charte" in "Votre projet", section "À quoi il ressemble"): where it stands for her (to_validate, validated, change_requested), when it was sent and by whom, when it was validated and by whom, its colours (name, #rrggbb value, usage), its two typefaces with the words of the sample, its components (name and role), and the changes she asked for with whether each waits for the team. Koklo\'s reasons, the tokens and the revisions are never given. Empty (state null) while it was not sent to her. `canValidate` says whether the caller may validate it now (design.validateSystem), `canRequest` whether she may ask for a change (design.requestSystemChange).',
  permission: "design.read",
  effect: "read",
  input: ProjectInput,
  output: z.object({
    state: z.enum(CLIENT_SYSTEM_STATES).nullable(),
    /** When the team last sent it to her, and who (a display name; null for a former member). */
    sent: z.object({ at: z.string(), by: z.string().nullable() }).nullable(),
    /** When she validated it, and who (a display name; null for a former member), `mine` when by the caller. */
    validated: z
      .object({ at: z.string(), by: z.string().nullable(), mine: z.boolean() })
      .nullable(),
    /** The caller holds `design.validate` and the system waits for her validation. */
    canValidate: z.boolean(),
    /** She may validate and no request of hers waits for the team. */
    canRequest: z.boolean(),
    /** The agency's name, for `L’équipe d’Atelier Lumière reçoit votre demande`, and whether French elides before it. */
    agency: z.object({ name: z.string(), elide: z.enum(["yes", "no"]) }),
    system: ClientSystem.nullable(),
    /** Oldest first. */
    changes: z.array(ClientSystemChange),
  }),
  async run({ ctx }) {
    const current = await held<DesignSystem>(ctx, SYSTEM_KIND);
    const system = current?.data;
    if (!sharedWithClient(system)) return nothing;
    const [requests, mayValidate, agency] = await Promise.all([
      requestsOfProject(ctx),
      ctx.can("design.validate"),
      ctx.people.organizationName(),
    ]);
    const waiting = openRequestOf(requests, system) !== undefined;
    const people = [system.sent?.by, system.validated?.by].flatMap((id) => (id ? [id] : []));
    const names = people.length > 0 ? await ctx.people.names(people) : new Map<string, string>();
    const caller = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    const canValidate = mayValidate && withClient(system);
    const { titles, text } = system.typography;
    return {
      state: clientSystemState(system, waiting),
      sent: system.sent ? { at: system.sent.at, by: names.get(system.sent.by) ?? null } : null,
      validated:
        system.state === "validated" && system.validated
          ? {
              at: system.validated.at,
              by: names.get(system.validated.by) ?? null,
              mine: system.validated.by === caller,
            }
          : null,
      canValidate,
      canRequest: canValidate && !waiting,
      agency: { name: agency, elide: elisionOf(agency) },
      system: {
        colors: system.colors.map(({ name, value, usage }) => ({ name, value, usage })),
        typography: {
          titles: { font: titles.font, fallback: titles.fallback, weight: titles.weight },
          text: { font: text.font, fallback: text.fallback, weight: text.weight },
          sample: system.sample ? { ...system.sample } : null,
        },
        components: system.components.map(({ name, role }) => ({ name, role })),
      },
      changes: (await changesOut(ctx, requests, system)).map(
        ({ revision: _revision, ...change }) => change,
      ),
    };
  },
});

export const validateSystem = defineOperation({
  id: "design.validateSystem",
  summary:
    'The client validates the design system the team sent her ("Valider" on "La charte", KO-703): design/system.yaml moves to validated, with her and the day, it is logged, and the team is told in their bell. From then on it is the one the agents use; a later edit makes a new revision that goes back to her (KO-705). Only the client side validates, in her own name: nobody of the agency, and no agent of an agency member, can do it for her. Refused while no design system waits for her validation, and for one already validated.',
  permission: "design.validate",
  // It cannot be undone and it tells the team: from an agent, a person confirms it first.
  effect: "irreversible",
  input: ProjectInput,
  output: z.object({ validatedAt: z.string() }),
  async run({ ctx }) {
    const userId = await clientOf(ctx, "Validating the design system");
    const { projectId } = projectOf(ctx);
    // Two presses at once, or a request meanwhile: the second waits for the first, then finds it.
    if (!(await requestsDb(ctx).tryLock(`design-system-client:${projectId}`))) {
      throw new Conflict({ key: "design.error.busy" });
    }
    const current = await withHer(ctx);
    const at = new Date().toISOString();
    const system: DesignSystem = {
      ...current.data,
      state: "validated",
      validated: { by: userId, at },
    };
    await ctx.spec.write({
      op: "update",
      kind: SYSTEM_KIND,
      key: current.key,
      baseVersion: current.version,
      data: system as unknown as Record<string, unknown>,
    });
    const person = (await ctx.people.names([userId])).get(userId) ?? "";
    await ctx.people.notify({
      to: { holding: "design.write" },
      app: "design",
      path: "/system",
      message: message("design.notice.systemValidated", {
        person,
        named: person === "" ? "no" : "yes",
      }),
      detail: message("design.notice.systemValidatedDetail", {}),
    });
    return { validatedAt: at };
  },
  log: () => message("design.log.systemValidated", {}),
});

/** Plain text of a few paragraphs, cleaned as it is read: the card that asks for a click shows what is sent. */
const ChangeText = z.string().max(MAX_CLIENT_CHANGE_LENGTH).transform(cleanChangeText);

export const requestSystemChange = defineOperation({
  id: "design.requestSystemChange",
  summary:
    'The client asks the team for a change on the design system she was sent ("Demander un changement" on "La charte", KO-703), in her own words (plain text up to 2000 characters). It then reads change_requested for her until the team sends it again or she validates it. Recorded, logged, and the team is told in their bell; they read it on the Design app\'s Charte page (design.system, `changes`). Only the client side asks, in her own name. Refused while no design system waits for her validation, and while an earlier request of hers waits for the team.',
  permission: "design.validate",
  // It tells the team: from an agent, a person confirms it first.
  effect: "irreversible",
  input: z.object({ projectId: z.uuid(), text: ChangeText }),
  output: z.object({ id: z.uuid(), at: z.string() }),
  async run({ input, ctx }) {
    const userId = await clientOf(ctx, "Asking for a change on the design system");
    if (input.text === "") {
      throw new Invalid({ key: "design.error.changeEmpty", message: "The request is empty" });
    }
    const { organizationId, projectId } = projectOf(ctx);
    const db = requestsDb(ctx);
    if (!(await db.tryLock(`design-system-client:${projectId}`))) {
      throw new Conflict({ key: "design.error.busy" });
    }
    const current = await withHer(ctx);
    if (openRequestOf(await requestsOfProject(ctx), current.data)) {
      throw new Conflict({
        key: "design.error.changeWaiting",
        message: "An earlier request waits for the team.",
      });
    }
    if (ctx.spaceId === null) throw new Error("A change request is written in the caller's space.");
    const row = await db.insert(designChangeRequests, {
      organizationId,
      spaceId: ctx.spaceId,
      projectId,
      revision: current.data.revision,
      sentAt: current.data.sent?.at ?? "",
      userId,
      text: input.text,
    });
    const person = (await ctx.people.names([userId])).get(userId) ?? "";
    await ctx.people.notify({
      to: { holding: "design.write" },
      app: "design",
      path: "/system",
      message: message("design.notice.systemChangeRequested", {
        person,
        named: person === "" ? "no" : "yes",
      }),
      detail: message("design.notice.systemChangeRequestedDetail", {}),
    });
    return { id: row.id, at: row.createdAt.toISOString() };
  },
  log: () => message("design.log.systemChangeRequested", {}),
});
