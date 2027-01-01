/**
 * The client's side of a screen (KO-808, boards FinMarieEcran, FinMarieEcranValide, FinMarieEcranSombre): in her
 * `Votre projet` › `Les écrans` (the Design's client page, KO-710), a screen the team sent her opens on its mockup, on every
 * support she validates on; she validates it once for all of them (`Valider l'écran`) or asks for a change in her words
 * (`Demander un changement`). The Design owns the screen's state: `design.markScreenValidated` and
 * `design.markScreenChangeRequested` move it, first (`ctx.call` commits them on their own, before this module's writes,
 * KO-804). Her validation is recorded on the mockup (`validated`: who, when, the revision and the supports); her request
 * is kept for the team as a comment of kind `change` on the revision (the Avis tab reads it).
 */
import {
  Conflict,
  defineOperation,
  Forbidden,
  Invalid,
  MAX_CLIENT_CHANGE_LENGTH,
  NotFound,
  type OperationContext,
  z,
} from "@koklo/kit";
import { mockupsComments } from "../db/tables.ts";
import { sanitizeDocument } from "../domain/sanitize.ts";
import type { ClientValidation, MockupData } from "../domain/save.ts";
import { SUPPORT_IDS, type SupportId } from "../domain/screens.ts";
import { DOCUMENT_KIND, documentKeyOf, MOCKUP_KIND } from "../domain/spec.ts";
import { message } from "../messages.ts";
import { ScreenId } from "./drawings.ts";

const Support = z.enum(SUPPORT_IDS);

/** What `design.clientScreens` gives that this module reads. */
interface ClientScreensRead {
  readonly shared: boolean;
  readonly validatesOn: readonly SupportId[];
  readonly canValidate: boolean;
  readonly journeys: readonly {
    readonly screens: readonly {
      readonly id: string;
      readonly title: string;
      readonly purpose: string;
      readonly state: "validated" | "to_validate" | "not_ready";
    }[];
  }[];
}

/** The screen as she reads it, or why she cannot: not on her list, or not sent to her yet. */
export async function herScreen(ctx: OperationContext, screenId: string) {
  const read = await ctx.call<ClientScreensRead>("design.clientScreens", {
    projectId: ctx.projectId,
  });
  const screen = read.journeys
    .flatMap((journey) => journey.screens)
    .find((item) => item.id === screenId);
  if (!read.shared || !screen || screen.state === "not_ready") {
    throw new NotFound({
      key: "mockups.error.notReady",
      params: { id: screenId },
      message: `${screenId} is not ready for the client yet.`,
    });
  }
  return { read, screen };
}

/** The screen's current mockup, or why there is none. */
export async function storedMockup(ctx: OperationContext, screenId: string) {
  const stored = (await ctx.spec.list(MOCKUP_KIND)).find((item) => item.key === screenId);
  if (!stored) {
    throw new NotFound({
      key: "mockups.error.notDrawn",
      params: { id: screenId },
      message: `${screenId} is not drawn yet.`,
    });
  }
  return { stored, data: stored.data as unknown as MockupData };
}

/** The supports she validates on that the revision draws, in order; every support drawn when she validates on none. */
export const shownSupports = (data: MockupData, validatesOn: readonly SupportId[]): SupportId[] => {
  const drawn = SUPPORT_IDS.filter((id) => data.supports.includes(id));
  const hers = drawn.filter((id) => validatesOn.includes(id));
  return hers.length > 0 ? hers : drawn;
};

/** Her validation of the current revision, or undefined (none, or on an earlier revision). */
const currentValidation = (data: MockupData): ClientValidation | undefined =>
  data.validated && data.validated.revision === data.revision ? data.validated : undefined;

/** Only the client answers a screen, in her own name: nobody of the agency, no agent of theirs. */
export async function clientOnly(ctx: OperationContext, what: string): Promise<string> {
  if (ctx.actor.kind === "system") throw new Forbidden({ message: `${what} is done by a person.` });
  if (await ctx.can("design.write")) {
    throw new Forbidden({ key: "mockups.error.clientOnly", message: `${what} is the client's.` });
  }
  return ctx.actor.userId;
}

/** The revision she read is still the current one: a retouch meanwhile makes her look again. */
export function refuseStale(data: MockupData, revision: number) {
  if (data.revision !== revision) {
    throw new Conflict({
      key: "mockups.error.screenChanged",
      params: { revision: data.revision },
      message: `The screen changed meanwhile: version ${data.revision} is the current one.`,
    });
  }
}

/** The screen in the team's Mockups app, where the bell opens. */
export const teamPath = (screenId: string) => `/screen/${encodeURIComponent(screenId)}`;

export const ClientScreenOut = z.object({
  screen: z.object({
    id: z.string(),
    title: z.string(),
    purpose: z.string(),
    /** Where it stands for her: it waits for her opinion, or she validated it. */
    state: z.enum(["to_validate", "validated"]),
  }),
  /** The revision she reads, which she validates (sent back with her answer). */
  revision: z.number().int(),
  /** The page's address the desktop frame shows; null when none was given. */
  address: z.string().nullable(),
  /** One per support she validates on, in order: its HTML as the sanitizer leaves it, or `tooLarge` without it. */
  documents: z.array(
    z.object({
      support: Support,
      state: z.enum(["drawn", "tooLarge"]),
      html: z.string().nullable(),
    }),
  ),
  /** Her validation of this revision: when, on which supports, and whether by the caller. */
  validated: z
    .object({
      at: z.string(),
      supports: z.array(Support),
      by: z.string().nullable(),
      mine: z.boolean(),
    })
    .nullable(),
  /** The caller may validate it or ask for a change now (the client side, and the screen waits for her). */
  canAnswer: z.boolean(),
  /** The agency's name, for `L’équipe d’Atelier Lumière reçoit votre demande`, and whether French elides before it. */
  agency: z.object({ name: z.string(), elide: z.enum(["yes", "no"]) }),
});
export type ClientScreenRead = z.infer<typeof ClientScreenOut>;

/** Whether French elides before the agency's name: `l’équipe d’Atelier Lumière`. */
const elisionOf = (name: string): "yes" | "no" =>
  /^[aeiouyhàâäéèêëîïôöùûü]/i.test(name.trim()) ? "yes" : "no";

export const clientScreen = defineOperation({
  id: "mockups.clientScreen",
  summary:
    'What the client reads of a screen the team sent her (KO-808, a screen of "Les écrans" in her "Votre projet"): its title and one-line purpose, whether it waits for her opinion or she validated it, the revision she reads, and the plain HTML document of each support she validates on (the supports of design.clientScreens, phone, desktop, tablet), sanitized as for the team (no script, no event attribute, no external URL), with the page\'s address the desktop frame shows; her validation of this revision (when, on which supports); and whether the caller may answer it now (canAnswer: validate it with mockups.validate, or ask for a change with mockups.requestChange). Koklo\'s check, who drew it and the revisions before are never given. Refused for a screen not sent to her yet, or not drawn.',
  permission: "design.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), screenId: ScreenId }),
  output: ClientScreenOut,
  async run({ input, ctx }) {
    const { read, screen } = await herScreen(ctx, input.screenId);
    const { data } = await storedMockup(ctx, input.screenId);
    const supports = shownSupports(data, read.validatesOn);
    const keys = new Set(supports.map((support) => documentKeyOf(input.screenId, support)));
    const held = (await ctx.spec.list(DOCUMENT_KIND)).filter((item) => keys.has(item.key));
    const validation = screen.state === "validated" ? currentValidation(data) : undefined;
    const [names, agency] = await Promise.all([
      validation ? ctx.people.names([validation.by]) : Promise.resolve(new Map<string, string>()),
      ctx.people.organizationName(),
    ]);
    const caller = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    return {
      screen: {
        id: screen.id,
        title: screen.title,
        purpose: screen.purpose,
        state: screen.state === "validated" ? ("validated" as const) : ("to_validate" as const),
      },
      revision: data.revision,
      address: data.address ?? null,
      documents: supports.flatMap((support) => {
        const document = held.find((item) => item.key === documentKeyOf(input.screenId, support));
        if (!document) return [];
        // Cleaned again on the way out: a document pushed through git was read as it is.
        const clean = sanitizeDocument(String(document.data.html ?? ""));
        return [
          clean.ok
            ? { support, state: "drawn" as const, html: clean.html }
            : { support, state: "tooLarge" as const, html: null },
        ];
      }),
      validated: validation
        ? {
            at: validation.at,
            supports: SUPPORT_IDS.filter((id) => validation.supports.includes(id)),
            by: names.get(validation.by) ?? null,
            mine: validation.by === caller,
          }
        : null,
      canAnswer: read.canValidate && screen.state === "to_validate",
      agency: { name: agency, elide: elisionOf(agency) },
    };
  },
});

const AnswerInput = z.object({
  projectId: z.uuid(),
  screenId: ScreenId,
  /** The revision she read (`mockups.clientScreen`): a newer one refuses the answer. */
  revision: z.number().int().min(1),
});

export const validateScreen = defineOperation({
  id: "mockups.validate",
  summary:
    'The client validates a screen the team sent her ("Valider l\'écran", KO-808), once for every support she validates on: the screen becomes validated (through design.markScreenValidated), her validation is recorded on the mockup with the revision and the supports she saw (design/mockups/S-nn.yaml, validated), it is logged and the team is told in their bell. A later retouch sends the screen back to the team, then to her. Only the client side validates, in her own name: nobody of the agency, and no agent of an agency member, can do it for her. Refused for a screen not with her, already validated, or when the revision she read is no longer the current one.',
  permission: "design.validate",
  // It cannot be undone and it tells the team: from an agent, a person confirms it first.
  effect: "irreversible",
  input: AnswerInput,
  output: z.object({
    screen: z.string(),
    revision: z.number().int(),
    supports: z.array(Support),
    validatedAt: z.string(),
  }),
  async run({ input, ctx }) {
    const userId = await clientOnly(ctx, "Validating a screen");
    const { read } = await herScreen(ctx, input.screenId);
    const { stored, data } = await storedMockup(ctx, input.screenId);
    refuseStale(data, input.revision);
    const supports = shownSupports(data, read.validatesOn);
    // The Design's write first: `ctx.call` commits it on its own and would wait for the spec lock this one takes.
    const marked = await ctx.call<{ title: string }>("design.markScreenValidated", {
      projectId: input.projectId,
      screenId: input.screenId,
    });
    const at = new Date().toISOString();
    const validated: ClientValidation = { by: userId, at, revision: data.revision, supports };
    await ctx.spec.write({
      op: "update",
      kind: MOCKUP_KIND,
      key: input.screenId,
      baseVersion: stored.version,
      data: { ...data, validated } as unknown as Record<string, unknown>,
    });
    const person = (await ctx.people.names([userId])).get(userId)?.split(/\s+/)[0] ?? "";
    await ctx.people.notify({
      to: { holding: "design.write" },
      app: "mockups",
      path: teamPath(input.screenId),
      message: message("mockups.notice.validated", {
        person,
        named: person === "" ? "no" : "yes",
        title: marked.title,
      }),
      detail: message("mockups.notice.validatedDetail", { screen: input.screenId }),
    });
    return { screen: input.screenId, revision: data.revision, supports, validatedAt: at };
  },
  log: ({ output }) =>
    message("mockups.log.validated", { screen: output.screen, revision: output.revision }),
});

const UNWANTED =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed here
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Her words as stored and shown, as the Design's change requests (KO-703): line breaks kept, other control characters
 * and the invisible direction and zero-width characters dropped, the ends trimmed. Plain text, shown as plain text.
 */
export const cleanWords = (raw: string): string =>
  raw.replace(/\r\n?/g, "\n").replace(UNWANTED, "").trim();

export const requestChange = defineOperation({
  id: "mockups.requestChange",
  summary:
    'The client asks the team for a change on a screen she was sent ("Demander un changement", KO-808), in her own words (plain text up to 2000 characters): the screen goes back to the team, to_review (through design.markScreenChangeRequested), her words are kept with the revision she read and the team reads them in the Mockups app\'s Avis tab (mockups.mockup, requests); it is logged and the team is told in their bell. Only the client side asks, in her own name. Refused for a screen not with her, already validated, an empty text, or when the revision she read is no longer the current one.',
  permission: "design.validate",
  // It tells the team: from an agent, a person confirms it first.
  effect: "irreversible",
  input: AnswerInput.extend({
    text: z.string().max(MAX_CLIENT_CHANGE_LENGTH).transform(cleanWords),
  }),
  output: z.object({ id: z.uuid(), at: z.string(), state: z.literal("to_review") }),
  async run({ input, ctx }) {
    const userId = await clientOnly(ctx, "Asking for a change on a screen");
    if (input.text === "") {
      throw new Invalid({ key: "mockups.error.changeEmpty", message: "The request is empty." });
    }
    await herScreen(ctx, input.screenId);
    const { data } = await storedMockup(ctx, input.screenId);
    refuseStale(data, input.revision);
    const marked = await ctx.call<{ title: string }>("design.markScreenChangeRequested", {
      projectId: input.projectId,
      screenId: input.screenId,
    });
    if (ctx.spaceId === null) throw new Error("A change request is written in the caller's space.");
    // She writes in her own space; the team reads it from the project's: every query names the organization and project.
    const row = await ctx.db.unscoped().insert(mockupsComments, {
      organizationId: ctx.organizationId,
      spaceId: ctx.spaceId,
      projectId: input.projectId,
      screen: input.screenId,
      revision: data.revision,
      kind: "change",
      authorId: userId,
      text: input.text,
    });
    const person = (await ctx.people.names([userId])).get(userId)?.split(/\s+/)[0] ?? "";
    await ctx.people.notify({
      to: { holding: "design.write" },
      app: "mockups",
      path: teamPath(input.screenId),
      message: message("mockups.notice.changeRequested", {
        person,
        named: person === "" ? "no" : "yes",
        title: marked.title,
      }),
      detail: message("mockups.notice.changeRequestedDetail", { screen: input.screenId }),
    });
    return { id: row.id, at: row.createdAt.toISOString(), state: "to_review" as const };
  },
  log: ({ input }) => message("mockups.log.changeRequested", { screen: input.screenId }),
});

/** The changes the client asked on a screen (KO-808), as the team reads them in the Avis tab: newest first. */
export async function changeRequestsOf(ctx: OperationContext, screenId: string) {
  if (!ctx.projectId) return [];
  const rows = await ctx.db.unscoped().select(mockupsComments, {
    where: {
      organizationId: ctx.organizationId,
      projectId: ctx.projectId,
      screen: screenId,
      kind: "change",
    },
  });
  const sorted = [...rows].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id),
  );
  const people = [...new Set(sorted.flatMap((row) => (row.authorId ? [row.authorId] : [])))];
  const names = people.length > 0 ? await ctx.people.names(people) : new Map<string, string>();
  return sorted.map((row) => ({
    id: row.id,
    revision: row.revision,
    text: row.text,
    at: row.createdAt.toISOString(),
    author: (row.authorId && names.get(row.authorId)) || null,
  }));
}
