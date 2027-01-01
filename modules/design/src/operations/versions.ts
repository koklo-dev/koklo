import {
  Conflict,
  defineOperation,
  Forbidden,
  Invalid,
  NotFound,
  type OperationContext,
  versionDiffInput,
  versionDiffOutput,
  z,
} from "@koklo/kit";
import { oneLine } from "../domain/screens.ts";
import { JOURNEY_KIND, type Journey, SCREEN_KIND, type Screen } from "../domain/spec.ts";
import {
  contentOfVersion,
  diffScreens,
  type PlannedScreen,
  rankOf,
  screenAt,
  type VersionLine,
} from "../domain/versions.ts";
import { message } from "../messages.ts";
import { storedEvolutions, storedScreens, VersionNumber, versionLines } from "./planned.ts";
import { refuseClient } from "./read.ts";

const SCREEN_ID = /^S-\d{2,4}$/;

/** A screen's data as its codec keeps it: without where it is planned or its element version. */
const dataOf = ({ plannedFor: _p, version: _v, ...screen }: PlannedScreen): Screen => screen;

/** Signed by the client, or with the Design frozen for it (KO-711): nothing in it changes any more. */
const locked = (versions: readonly VersionLine[], number: string | null | undefined) => {
  const version = versions.find((item) => item.number === number);
  return version !== undefined && (version.signed || version.frozen === true);
};

function refuseLocked(versions: readonly VersionLine[], number: string | null | undefined) {
  if (!locked(versions, number)) return;
  throw new Invalid({
    key: "design.error.versionLocked",
    params: { version: number ?? "" },
    message: `v${number} is signed or its Design frozen: change the screen for a later version.`,
  });
}

/** The first version above `from` the client has not signed and whose Design is not frozen; null for none. */
export function nextOpenVersion(
  versions: readonly VersionLine[],
  from: string | null | undefined,
): string | null {
  const rank = rankOf(versions, from);
  return (
    versions.find((version, index) => index > rank && !version.signed && version.frozen !== true)
      ?.number ?? null
  );
}

/**
 * Where a change of a screen's state is written (KO-810, ADR 0003): the screen itself (`at` null), or its evolution for
 * a later version, as it is there (`revision` its evolution's, 0 while it has none). A `versionId` above the screen's
 * own names that version; otherwise the screen itself, or, when `next` is set and its version is locked (signed, or its
 * Design frozen), the next open version: a mockup drawn again on a frozen Design is a change for the next version.
 */
async function stateTarget(
  ctx: OperationContext,
  current: PlannedScreen,
  versionId: string | undefined,
  next: boolean,
): Promise<{ at: string | null; screen: PlannedScreen; revision: number }> {
  const versions = await versionLines(ctx);
  const own = current.plannedFor ?? null;
  let at: string | null = null;
  if (versionId !== undefined && versionId !== own) {
    if (rankOf(versions, versionId) === -1) {
      throw new NotFound({ key: "design.error.noVersion", params: { version: versionId } });
    }
    if (own === null || rankOf(versions, versionId) < rankOf(versions, own)) {
      throw new Invalid({
        key: "design.error.evolutionBelow",
        params: { version: versionId },
        message: "A change is planned for a version above the screen's own.",
      });
    }
    at = versionId;
  } else if (next && locked(versions, own)) {
    at = nextOpenVersion(versions, own);
    if (at === null) {
      throw new Invalid({
        key: "design.error.noLaterVersion",
        params: { version: own ?? "" },
        message: `v${own} is signed or its Design frozen, and no later version is open: create one first.`,
      });
    }
  }
  refuseLocked(versions, at ?? own);
  if (at === null) return { at, screen: current, revision: 0 };
  const there = screenAt(current, await storedEvolutions(ctx, versions), versions, at);
  return { at, screen: there.screen, revision: there.revision };
}

/** Writes a screen's new state where `stateTarget` says: the screen itself, or its evolution for that version. */
async function writeState(
  ctx: OperationContext,
  current: PlannedScreen,
  target: { at: string | null; screen: PlannedScreen; revision: number },
  state: Screen["state"],
): Promise<void> {
  await ctx.spec.write({
    op: "update",
    kind: SCREEN_KIND,
    key: current.id,
    baseVersion: target.at === null ? current.version : target.revision,
    data: { ...dataOf(target.screen), state } as unknown as Record<string, unknown>,
    ...(target.at === null ? {} : { evolution: target.at }),
  });
}

const Line = (max: number) => z.string().trim().max(max);

/** A list of one-line texts, each kept on one line, the empty ones dropped (and the repeats, for names). */
const oneLines = (items: readonly string[], max: number, unique = false) => {
  const lines = items.map((item) => oneLine(item, max)).filter((item) => item !== "");
  return unique ? [...new Set(lines)] : lines;
};

export const ScreenVersionOut = z.object({
  id: z.string(),
  title: z.string(),
  purpose: z.string(),
  journey: z.string().nullable(),
  features: z.array(z.string()),
  components: z.array(z.string()),
  texts: z.array(z.string()),
  states: z.array(z.string()),
  data: z.array(z.string()),
  notes: z.object({
    phone: z.string().optional(),
    desktop: z.string().optional(),
    tablet: z.string().optional(),
  }),
  state: z.enum(["proposed", "to_draw", "to_review", "with_client", "validated"]),
  /** The version it is planned for; null: "Later"; null too in a project without versions. */
  plannedFor: z.string().nullable(),
  /** The element's version, to give back as `baseVersion` for a change of the screen itself. */
  version: z.number().int(),
});

export const updateScreen = defineOperation({
  id: "design.updateScreen",
  summary:
    "Changes a screen of the Design (KO-708, KO-709): its title, one-line purpose, the features it serves (F-nnn), the design system's components it uses or expects (by name), its exact texts in reading order, the states to code, the data shown, its notes per support (phone, desktop, tablet) or the version it is planned for (`plannedFor`, such as 0.2.0, null for later). Only what you give changes. baseVersion is the screen's version you read (design.screens gives it): if it was saved since, nothing is written. With `versionId` (a version number such as 0.2.0, above the screen's own and not signed), the change is planned for that version without touching the screen in its own version (ADR 0003): the screen's evolution for that version is written, and baseVersion is then that evolution's revision (0 when it has none yet, as design.screens with `versionId` gives it as `revision`). A screen of a signed version, or one whose Design is frozen, only changes this way. Its journey stays.",
  permission: "design.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    screenId: z.string().regex(SCREEN_ID),
    /** The screen's version; with `versionId` above its own, its evolution's revision (0 when none yet). */
    baseVersion: z.number().int().min(0),
    title: Line(120).pipe(z.string().min(1)).optional(),
    purpose: Line(300).optional(),
    features: z
      .array(z.string().regex(/^F-\d{3,6}$/))
      .max(50)
      .optional(),
    /** The design system's components it uses or expects, by name (KO-709). */
    components: z
      .array(Line(80).pipe(z.string().min(1)))
      .max(30)
      .optional(),
    /** The exact texts it shows, in reading order (KO-709). */
    texts: z
      .array(Line(300).pipe(z.string().min(1)))
      .max(100)
      .optional(),
    states: z
      .array(Line(200).pipe(z.string().min(1)))
      .max(30)
      .optional(),
    data: z
      .array(Line(200).pipe(z.string().min(1)))
      .max(50)
      .optional(),
    notes: z
      .object({
        phone: Line(1000).optional(),
        desktop: Line(1000).optional(),
        tablet: Line(1000).optional(),
      })
      .optional(),
    /** Moves the screen: an unsigned version of the project (`0.2.0`), or null for "Later". Not with `versionId`. */
    plannedFor: VersionNumber.nullable().optional(),
    /** Plans the change for this version (`0.2.0`), above the screen's own, the screen staying as it is there. */
    versionId: VersionNumber.optional(),
  }),
  output: z.object({
    screen: ScreenVersionOut,
    changed: z.boolean(),
    /** The version whose evolution was written; null when the screen itself was. */
    versionId: z.string().nullable(),
  }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const versions = await versionLines(ctx);
    const current = (await storedScreens(ctx)).find((screen) => screen.id === input.screenId);
    if (!current) throw new NotFound({ key: "design.error.noScreen", message: "No such screen." });
    if (current.dismissed) {
      throw new Conflict({
        key: "design.error.screenDismissed",
        message: "The screen is set aside from the list.",
      });
    }
    const base = current.plannedFor ?? null;
    const edit = (screen: Screen): Screen => ({
      ...screen,
      ...(input.title === undefined ? {} : { title: oneLine(input.title, 120) }),
      ...(input.purpose === undefined ? {} : { purpose: oneLine(input.purpose, 300) }),
      ...(input.features === undefined ? {} : { features: [...new Set(input.features)] }),
      ...(input.components === undefined
        ? {}
        : { components: oneLines(input.components, 80, true) }),
      ...(input.texts === undefined ? {} : { texts: oneLines(input.texts, 300) }),
      ...(input.states === undefined ? {} : { states: input.states }),
      ...(input.data === undefined ? {} : { data: input.data }),
      ...(input.notes === undefined
        ? {}
        : {
            notes: Object.fromEntries(
              Object.entries({ ...screen.notes, ...input.notes }).filter(
                ([, text]) => typeof text === "string" && text !== "",
              ),
            ),
          }),
    });
    const out = (screen: PlannedScreen) => ({
      id: screen.id,
      title: screen.title,
      purpose: screen.purpose,
      journey: screen.journey,
      features: [...screen.features],
      components: [...(screen.components ?? [])],
      texts: [...(screen.texts ?? [])],
      states: [...screen.states],
      data: [...screen.data],
      notes: { ...screen.notes },
      state: screen.state,
      plannedFor: screen.plannedFor ?? null,
      version: screen.version,
    });
    const evolving = input.versionId !== undefined && input.versionId !== base;
    if (evolving) {
      const target = input.versionId as string;
      if (input.plannedFor !== undefined) {
        throw new Invalid({
          key: "design.error.evolutionPlan",
          message: "A change planned for a later version does not move the screen.",
        });
      }
      if (rankOf(versions, target) === -1) {
        throw new NotFound({ key: "design.error.noVersion", params: { version: target } });
      }
      if (base === null || rankOf(versions, target) <= rankOf(versions, base)) {
        throw new Invalid({
          key: "design.error.evolutionBelow",
          params: { version: target },
          message: "A change is planned for a version above the screen's own.",
        });
      }
      refuseLocked(versions, target);
      const evolutions = await storedEvolutions(ctx, versions);
      const there = screenAt(current, evolutions, versions, target).screen;
      const edited = edit(dataOf(there));
      if (JSON.stringify(edited) === JSON.stringify(dataOf(there))) {
        return { screen: out(there), changed: false, versionId: target };
      }
      await ctx.spec.write({
        op: "update",
        kind: SCREEN_KIND,
        key: current.id,
        baseVersion: input.baseVersion,
        data: edited as unknown as Record<string, unknown>,
        evolution: target,
      });
      return {
        screen: out({ ...edited, plannedFor: current.plannedFor, version: current.version }),
        changed: true,
        versionId: target,
      };
    }
    const moved = input.plannedFor !== undefined && input.plannedFor !== base;
    const edited = edit(dataOf(current));
    if (!moved && JSON.stringify(edited) === JSON.stringify(dataOf(current))) {
      return { screen: out(current), changed: false, versionId: null };
    }
    refuseLocked(versions, base);
    if (moved) {
      const to = input.plannedFor as string | null;
      if (to !== null && rankOf(versions, to) === -1) {
        throw new NotFound({ key: "design.error.noVersion", params: { version: to } });
      }
      refuseLocked(versions, to);
    }
    const written = await ctx.spec.write({
      op: "update",
      kind: SCREEN_KIND,
      key: current.id,
      baseVersion: input.baseVersion,
      data: edited as unknown as Record<string, unknown>,
      ...(moved ? { plannedFor: input.plannedFor as string | null } : {}),
    });
    return {
      screen: out({
        ...edited,
        plannedFor: moved ? (input.plannedFor as string | null) : current.plannedFor,
        version: written.version,
      }),
      changed: true,
      versionId: null,
    };
  },
  log: ({ output }) =>
    !output.changed
      ? null
      : output.versionId !== null
        ? message("design.log.screenEvolved", {
            id: output.screen.id,
            title: output.screen.title,
            version: output.versionId,
          })
        : message("design.log.screenUpdated", {
            id: output.screen.id,
            title: output.screen.title,
          }),
  logWindowMinutes: 10,
});

/**
 * A new revision of a screen's mockup was written (KO-802): the Mockups module's save calls this last, in the same
 * call, so a screen drawn, pushed or retouched goes back to "to review", even one with Marie or validated by her (her
 * validation stays on the earlier revision, in the history). The screen must be on the list and its version open.
 */
export const markScreenDrawn = defineOperation({
  id: "design.markScreenDrawn",
  summary:
    "Sets a screen of the Design back to to_review because a new revision of its mockup was just written (the Mockups app calls it when a local agent pushes, Koklo draws or someone retouches the screen, KO-802): a screen to draw, with the client or validated goes to to_review; one already to review stays. A mockup follows its screen's versions (KO-810, ADR 0003): with `versionId` above the screen's own version (0.2.0), the screen's evolution for that version goes to to_review; without it, when the screen's version is signed or its Design frozen, the change goes to the next open version (its evolution there), and `versionId` in the answer says which (null: the screen itself). Refused for a screen that is not on the list, set aside, a version named that is locked, or a locked screen with no later open version. Only the screen's state changes.",
  permission: "design.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    screenId: z.string().regex(SCREEN_ID),
    /** The version the mockup is drawn for (`0.2.0`); left out, the screen's own, or the next open one if it is locked. */
    versionId: VersionNumber.optional(),
  }),
  output: z.object({
    screenId: z.string(),
    title: z.string(),
    /** Where it stood before, at the version written. */
    previous: z.enum(["proposed", "to_draw", "to_review", "with_client", "validated"]),
    state: z.literal("to_review"),
    changed: z.boolean(),
    /** The version whose evolution was written (KO-810); null: the screen itself. */
    versionId: z.string().nullable(),
  }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const current = (await storedScreens(ctx)).find((screen) => screen.id === input.screenId);
    if (!current || current.state === "proposed") {
      throw new NotFound({ key: "design.error.noScreen", message: "No such screen on the list." });
    }
    if (current.dismissed) {
      throw new Conflict({
        key: "design.error.screenDismissed",
        message: "The screen is set aside from the list.",
      });
    }
    const target = await stateTarget(ctx, current, input.versionId, true);
    const out = {
      screenId: current.id,
      title: target.screen.title,
      previous: target.screen.state,
      versionId: target.at,
    };
    // An evolution written only now (revision 0) holds the state of the version below: it is written anyway.
    if (target.screen.state === "to_review" && (target.at === null || target.revision > 0)) {
      return { ...out, state: "to_review" as const, changed: false };
    }
    await writeState(ctx, current, target, "to_review");
    return { ...out, state: "to_review" as const, changed: true };
  },
  log: ({ output }) =>
    !output.changed
      ? null
      : output.versionId
        ? message("design.log.screenDrawnFor", {
            id: output.screenId,
            title: output.title,
            version: output.versionId,
          })
        : message("design.log.screenDrawn", { id: output.screenId, title: output.title }),
});

/**
 * The team sends a screen to the client to validate (KO-806): the Mockups module's "Valider, envoyer à Marie"
 * (`mockups.sendToClient`, which checks the mockup and tells her) calls this, so the Design stays the owner of screen
 * states. Only a screen to review goes to her; one already with her stays. Nothing else changes, and nobody is told here.
 */
export const markScreenSent = defineOperation({
  id: "design.markScreenSent",
  summary:
    "Sets a screen of the Design to with_client because the team sent its mockup to the client to validate (the Mockups app calls it from mockups.sendToClient, KO-806, which checks that every support the client validates on is drawn and tells her; call mockups.sendToClient, not this). Only a screen to_review moves; one already with_client stays. `versionId` above the screen's own version (0.2.0) sends its change for that version (its evolution, KO-810). Refused for a screen that is not on the list, set aside, not drawn yet (to_draw), already validated, or in a version signed or whose Design is frozen. Only the screen's state changes; nobody is told.",
  permission: "design.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    screenId: z.string().regex(SCREEN_ID),
    /** The version whose change of the screen is sent (`0.2.0`, KO-810); left out, the screen's own. */
    versionId: VersionNumber.optional(),
  }),
  output: z.object({
    screenId: z.string(),
    title: z.string(),
    previous: z.enum(["to_review", "with_client"]),
    state: z.literal("with_client"),
    changed: z.boolean(),
  }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const current = (await storedScreens(ctx)).find((screen) => screen.id === input.screenId);
    if (!current || current.state === "proposed") {
      throw new NotFound({ key: "design.error.noScreen", message: "No such screen on the list." });
    }
    if (current.dismissed) {
      throw new Conflict({
        key: "design.error.screenDismissed",
        message: "The screen is set aside from the list.",
      });
    }
    const target = await stateTarget(ctx, current, input.versionId, false);
    const state = target.screen.state;
    const out = { screenId: current.id, title: target.screen.title };
    if (state === "with_client")
      return {
        ...out,
        previous: "with_client" as const,
        state: "with_client" as const,
        changed: false,
      };
    if (state !== "to_review") {
      throw new Conflict({
        key: state === "validated" ? "design.error.screenValidated" : "design.error.screenNotDrawn",
        params: { id: current.id },
        message:
          state === "validated"
            ? `${current.id} is already validated by the client.`
            : `${current.id} is not drawn yet: only a screen to review goes to the client.`,
      });
    }
    await writeState(ctx, current, target, "with_client");
    return { ...out, previous: "to_review" as const, state: "with_client" as const, changed: true };
  },
  log: ({ output }) =>
    output.changed
      ? message("design.log.screenSent", { id: output.screenId, title: output.title })
      : null,
});

/** Only the client answers a screen she was sent, in her own name: nobody of the agency, no agent of theirs. */
async function refuseTeam(ctx: OperationContext, what: string): Promise<void> {
  if (ctx.actor.kind === "system") throw new Forbidden({ message: `${what} is done by a person.` });
  if (await ctx.can("design.write")) {
    throw new Forbidden({
      key: "design.error.screenClientOnly",
      message: `${what} is the client's.`,
    });
  }
}

/** The screen with the client, read again in the write's transaction, or why it is not. */
async function screenWithClient(ctx: OperationContext, screenId: string): Promise<PlannedScreen> {
  const current = (await storedScreens(ctx)).find((screen) => screen.id === screenId);
  if (!current || current.state === "proposed" || current.dismissed) {
    throw new NotFound({ key: "design.error.noScreen", message: "No such screen on the list." });
  }
  if (current.state === "validated") {
    throw new Conflict({
      key: "design.error.screenValidated",
      params: { id: current.id },
      message: `${current.id} is already validated by the client.`,
    });
  }
  if (current.state !== "with_client") {
    throw new Conflict({
      key: "design.error.screenNotWithClient",
      params: { id: current.id },
      message: `${current.id} does not wait for the client's validation.`,
    });
  }
  refuseLocked(await versionLines(ctx), current.plannedFor ?? null);
  return current;
}

const ClientAnswerInput = z.object({ projectId: z.uuid(), screenId: z.string().regex(SCREEN_ID) });

/**
 * The client validates a screen she was sent (KO-808): the Mockups module's "Valider l'écran" (`mockups.validate`, which
 * records the revision and the supports she saw and tells the team) calls this, so the Design stays the owner of screen
 * states. Only a screen with her moves; nobody is told here.
 */
export const markScreenValidated = defineOperation({
  id: "design.markScreenValidated",
  summary:
    "Sets a screen of the Design to validated because the client validated its mockup (the Mockups app calls it from mockups.validate, KO-808, which records the revision and the supports she validated and tells the team; call mockups.validate, not this). Only a screen with_client moves. Only the client side, in her own name: nobody of the agency and no agent of an agency member. Refused for a screen not on the list, set aside, not with her, already validated, or in a version signed or whose Design is frozen. Only the screen's state changes; nobody is told.",
  permission: "design.validate",
  effect: "write",
  input: ClientAnswerInput,
  output: z.object({
    screenId: z.string(),
    title: z.string(),
    state: z.literal("validated"),
  }),
  async run({ input, ctx }) {
    await refuseTeam(ctx, "Validating a screen");
    const current = await screenWithClient(ctx, input.screenId);
    await ctx.spec.write({
      op: "update",
      kind: SCREEN_KIND,
      key: current.id,
      baseVersion: current.version,
      data: { ...dataOf(current), state: "validated" } as unknown as Record<string, unknown>,
    });
    return { screenId: current.id, title: current.title, state: "validated" as const };
  },
  log: ({ output }) =>
    message("design.log.screenValidated", { id: output.screenId, title: output.title }),
});

/**
 * The client asks for a change on a screen she was sent (KO-808): the Mockups module's "Demander un changement"
 * (`mockups.requestChange`, which keeps her words for the team and tells them) calls this; the screen goes back to the
 * team, to review. Only a screen with her moves; nobody is told here.
 */
export const markScreenChangeRequested = defineOperation({
  id: "design.markScreenChangeRequested",
  summary:
    "Sets a screen of the Design back to to_review because the client asked for a change on its mockup (the Mockups app calls it from mockups.requestChange, KO-808, which keeps her words for the team and tells them; call mockups.requestChange, not this). Only a screen with_client moves. Only the client side, in her own name. Refused for a screen not on the list, set aside, not with her, already validated, or in a version signed or whose Design is frozen. Only the screen's state changes; nobody is told.",
  permission: "design.validate",
  effect: "write",
  input: ClientAnswerInput,
  output: z.object({
    screenId: z.string(),
    title: z.string(),
    state: z.literal("to_review"),
  }),
  async run({ input, ctx }) {
    await refuseTeam(ctx, "Asking for a change on a screen");
    const current = await screenWithClient(ctx, input.screenId);
    await ctx.spec.write({
      op: "update",
      kind: SCREEN_KIND,
      key: current.id,
      baseVersion: current.version,
      data: { ...dataOf(current), state: "to_review" } as unknown as Record<string, unknown>,
    });
    return { screenId: current.id, title: current.title, state: "to_review" as const };
  },
  log: ({ output }) =>
    message("design.log.screenChangeRequested", { id: output.screenId, title: output.title }),
});

/**
 * The screens of a signed version as the client signed them (KO-605), by number; undefined for an unsigned version or
 * one signed before snapshots existed: it reads from the working copy.
 */
async function signedScreens(
  ctx: OperationContext,
  versions: readonly VersionLine[],
  number: string,
  working: readonly PlannedScreen[],
): Promise<PlannedScreen[] | undefined> {
  if (!versions.find((version) => version.number === number)?.signed) return undefined;
  const items = await ctx.spec.snapshot(SCREEN_KIND, number);
  if (items.length === 0) return undefined;
  return items
    .map((item) => {
      const screen = item.data as unknown as Screen;
      const own = working.find((candidate) => candidate.id === screen.id);
      return { ...screen, plannedFor: own?.plannedFor ?? null, version: own?.version ?? 0 };
    })
    .filter((screen) => screen.dismissed === undefined);
}

export const diffVersions = defineOperation({
  id: "design.diff",
  summary:
    "What changes in the Design's screens from one version to another (`from` such as 0.1.0, `to` such as 0.2.0; any two versions): the screens new in `to`, those modified (which features they serve, which of their title, purpose or journey changed, and whether their mockup changed, KO-810: `mockup` then gives each side's main support document, where the Mockups app is on) and those no longer in it, each with its journey, its features on both sides and its sheet. A signed version is read as the client signed it. Unchanged screens are left out. Team only.",
  permission: "design.read",
  effect: "read",
  input: versionDiffInput,
  output: versionDiffOutput,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const versions = await versionLines(ctx);
    const called = (asked: string) => {
      const wanted = asked.trim().replace(/^v/, "");
      if (rankOf(versions, wanted) === -1) {
        throw new NotFound({ message: `The project has no version ${wanted}` });
      }
      return wanted;
    };
    const from = called(input.from);
    const to = called(input.to);
    if (from === to) return { from, to, changes: [] };
    const [screens, journeys] = await Promise.all([
      storedScreens(ctx),
      ctx.spec.list(JOURNEY_KIND),
    ]);
    const evolutions = await storedEvolutions(ctx, versions);
    const contentOf = async (number: string) =>
      (await signedScreens(ctx, versions, number, screens)) ??
      contentOfVersion(screens, evolutions, versions, number);
    const ordered = journeys
      .map((item) => item.data as unknown as Journey)
      .sort((a, b) => a.position - b.position);
    const [before, after] = [await contentOf(from), await contentOf(to)];
    const mockups = await mockupsOf(ctx, input.projectId, from, to, [
      ...new Set([...before, ...after].map((screen) => screen.id)),
    ]);
    const changes = diffScreens(before, after, {
      mockupChanged: (id) => mockups.get(id)?.changed === true,
      journeyTitle: (id) => ordered.find((journey) => journey.id === id)?.title ?? "",
      journeyRank: (id) => {
        const rank = ordered.findIndex((journey) => journey.id === id);
        return rank === -1 ? ordered.length : rank;
      },
      open: (id, side) => ({
        app: "design",
        path: `/screen/${encodeURIComponent(id)}?at=${side === "to" ? to : from}`,
      }),
    });
    const supports = await ctx
      .call<{ supports: { id: string; width: number }[] }>("design.supports", {
        projectId: input.projectId,
      })
      .then((read) => read.supports)
      .catch(() => []);
    const sideOf = (side: MockupSide | null) =>
      side
        ? {
            support: side.support,
            width:
              supports.find((support) => support.id === side.support)?.width ??
              DEFAULT_WIDTHS[side.support],
            html: side.html,
            address: side.address,
            revision: side.revision,
          }
        : null;
    return {
      from,
      to,
      changes: changes.map((change) => {
        const held = mockups.get(change.id);
        if (!held || (!held.before && !held.after)) return change;
        return {
          ...change,
          mockup: {
            before: change.change === "new" ? null : sideOf(held.before),
            after: change.change === "retired" ? null : sideOf(held.after),
          },
        };
      }),
    };
  },
});

/** A screen's mockup on one side of the diff, as `mockups.compare` gives it. */
interface MockupSide {
  readonly support: "phone" | "desktop" | "tablet";
  readonly revision: number;
  readonly html: string | null;
  readonly address: string | null;
}

/** The widths a support's document is laid out at when the Design says none. */
const DEFAULT_WIDTHS = { phone: 390, desktop: 1440, tablet: 768 } as const;

/**
 * The screens' mockups in the two versions (KO-810), read through the Mockups module's own `mockups.compare` (no import
 * of it); empty where the Mockups app is off or cannot be read.
 */
async function mockupsOf(
  ctx: OperationContext,
  projectId: string,
  from: string,
  to: string,
  screenIds: readonly string[],
): Promise<Map<string, { changed: boolean; before: MockupSide | null; after: MockupSide | null }>> {
  if (screenIds.length === 0) return new Map();
  try {
    const read = await ctx.call<{
      screens: {
        screen: string;
        changed: boolean;
        before: MockupSide | null;
        after: MockupSide | null;
      }[];
    }>("mockups.compare", { projectId, from, to, screenIds });
    return new Map(read.screens.map((line) => [line.screen, line]));
  } catch {
    return new Map();
  }
}
