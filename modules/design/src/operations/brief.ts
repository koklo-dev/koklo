/**
 * A screen's sheet (KO-709): what the coding agent receives for one screen, as structured data. The screen shows it,
 * the MCP tool gives it to an agent with the person's rights, and `koklo design pull S-04` writes it in
 * `.koklo/screens/S-04/`. The mockup comes with the Mockups app (sprint 8): until then it says it is not drawn.
 */
import { defineOperation, NotFound, type OperationContext, z } from "@koklo/kit";
import {
  type DesignSystem,
  JOURNEY_KIND,
  type Journey,
  orderedSupports,
  SCREEN_STATES,
  SUPPORT_IDS,
  SUPPORT_PRIORITIES,
  SUPPORTS_KIND,
  type Support,
  SYSTEM_KIND,
} from "../domain/spec.ts";
import { rankOf, screenAt } from "../domain/versions.ts";
import { storedEvolutions, storedScreens, VersionNumber, versionLines } from "./planned.ts";
import { refuseClient } from "./read.ts";

const SCREEN_ID = /^S-\d{2,4}$/;

/** A feature the screen serves, with its acceptance criteria counted by the Functional spec. */
const FeatureOut = z.object({
  id: z.string(),
  /** Its title; null where the Functional spec cannot be read or does not hold it. */
  title: z.string().nullable(),
  /** How many acceptance criteria it has; null where the Functional spec cannot be read or does not hold it. */
  criteria: z.number().int().nullable(),
});

export const BriefOut = z.object({
  canWrite: z.boolean(),
  screen: z.object({
    id: z.string(),
    title: z.string(),
    purpose: z.string(),
    journey: z.object({ id: z.string(), title: z.string() }).nullable(),
    state: z.enum(SCREEN_STATES),
    /** The version it is planned for; null: later, or a project without versions. */
    plannedFor: z.string().nullable(),
    /** The version the sheet is read at (`versionId`); null: the screen's own. */
    at: z.string().nullable(),
    /** `baseVersion` for design.updateScreen: the element's version, or the evolution's revision at `at`. */
    baseVersion: z.number().int(),
    /** The screen's version, its Design frozen or signed by the client: it changes only for a later version. */
    locked: z.boolean(),
  }),
  /** The mockup on the supports kept (sprint 8 draws it): `not_drawn` until the Mockups app stores one. */
  mockup: z.object({
    state: z.enum(["not_drawn"]),
    /** The support it is drawn on first, then the others kept, in order; empty while none is chosen. */
    supports: z.array(z.enum(SUPPORT_IDS)),
  }),
  /** The design system's components it uses or expects, with whether the system holds one of that name. */
  components: z.array(
    z.object({ name: z.string(), role: z.string().nullable(), inSystem: z.boolean() }),
  ),
  /** The design system it is drawn with: its revision and state; null while there is none. */
  system: z
    .object({
      revision: z.number().int(),
      state: z.enum(["proposed", "accepted", "validated"]),
      colors: z.array(z.object({ name: z.string(), value: z.string(), usage: z.string() })),
    })
    .nullable(),
  /** The exact texts, in reading order. */
  texts: z.array(z.string()),
  /** The states to code. */
  states: z.array(z.string()),
  /** The data shown: `screen`, the screen's own list; the Data spec's fields once it exists. */
  data: z.object({ from: z.enum(["screen"]), fields: z.array(z.string()) }),
  features: z.array(FeatureOut),
  /** All their criteria; null when one of the features could not be counted. */
  criteria: z.number().int().nullable(),
  /** What differs on each support, for the supports kept (all of them while none is chosen), in order. */
  notes: z.array(z.object({ support: z.enum(SUPPORT_IDS), text: z.string() })),
  supports: z.array(
    z.object({
      id: z.enum(SUPPORT_IDS),
      priority: z.enum(SUPPORT_PRIORITIES),
      width: z.number().int(),
      clientValidates: z.boolean(),
    }),
  ),
  /** The command that writes this brief in a repository. */
  command: z.string(),
  /** Above this drift in px with the screen, the pull request is blocked (sprint 8 compares). */
  driftLimit: z.number().int(),
});

export type Brief = z.infer<typeof BriefOut>;

/** Where the pull request blocks: a drift of more than 4 px with the screen (board FinDesignFiche). */
export const DRIFT_LIMIT_PX = 4;

interface ListedFeature {
  readonly id: string;
  readonly title: string;
  readonly criteriaCount: number;
}

/**
 * The features' titles and criteria counts, read through `functional.list` (the Functional module's operation, no
 * import of it); an empty map where the Functional spec is off or cannot be read by the person.
 */
async function featuresOf(
  ctx: OperationContext,
  projectId: string,
  ids: readonly string[],
  version: string,
): Promise<Map<string, ListedFeature>> {
  const found = new Map<string, ListedFeature>();
  if (ids.length === 0) return found;
  try {
    for (let page = 1; page <= 50; page += 1) {
      const listed = await ctx.call<{ features: ListedFeature[]; total: number }>(
        "functional.list",
        { projectId, version, page, pageSize: 100 },
      );
      for (const feature of listed.features) {
        if (ids.includes(feature.id)) found.set(feature.id, feature);
      }
      if (found.size === ids.length || page * 100 >= listed.total) break;
    }
  } catch {
    return found;
  }
  return found;
}

const lockedIn = (
  versions: Awaited<ReturnType<typeof versionLines>>,
  number: string | null | undefined,
) => {
  const version = versions.find((item) => item.number === number);
  return version !== undefined && (version.signed || version.frozen === true);
};

export const getBrief = defineOperation({
  id: "design.brief",
  summary:
    "Gives a screen's sheet (KO-709), what the coding agent receives to build it: its number, title, one-line purpose, journey, state and the version it is planned for; the mockup (not drawn until the Mockups app stores one) on the supports kept, the first one first; the design system's components it uses or expects, each with its role and whether the system holds it, with the system's revision and colours; its exact texts in reading order; the states to code; the data shown; the features it serves (F-nnn) with their titles and acceptance criteria counts, and the total; what differs on each support. `versionId` (such as 0.2.0) reads it as that version will have it, with a change planned for it. Also gives the command that writes it in a repository (`koklo design pull S-04`) and the drift in px above which the pull request is blocked. Team only.",
  permission: "design.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    screenId: z.string().trim().toUpperCase().regex(SCREEN_ID),
    /** Reads the screen as this version has it (`0.2.0`), with the change planned for it. */
    versionId: VersionNumber.optional(),
  }),
  output: BriefOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const [canWrite, screens, journeys, systems, supportFiles, versions] = await Promise.all([
      ctx.can("design.write"),
      storedScreens(ctx),
      ctx.spec.list(JOURNEY_KIND),
      ctx.spec.list(SYSTEM_KIND),
      ctx.spec.list(SUPPORTS_KIND),
      versionLines(ctx),
    ]);
    const stored = screens.find((screen) => screen.id === input.screenId);
    if (!stored || stored.dismissed) {
      throw new NotFound({
        key: "design.error.noScreen",
        params: { id: input.screenId },
        message: `No screen ${input.screenId}.`,
      });
    }
    if (input.versionId !== undefined && rankOf(versions, input.versionId) === -1) {
      throw new NotFound({ key: "design.error.noVersion", params: { version: input.versionId } });
    }
    const own = stored.plannedFor ?? null;
    const later =
      input.versionId !== undefined &&
      own !== null &&
      rankOf(versions, input.versionId) > rankOf(versions, own);
    const read = later
      ? screenAt(stored, await storedEvolutions(ctx, versions), versions, input.versionId as string)
      : { screen: stored, revision: 0 };
    const screen = read.screen;
    const at = later ? (input.versionId as string) : null;
    const journey = journeys
      .map((item) => item.data as unknown as Journey)
      .find((item) => item.id === screen.journey);
    const system = systems[0]?.data as DesignSystem | undefined;
    const kept = orderedSupports(
      (supportFiles[0]?.data as { supports?: Support[] } | undefined)?.supports ?? [],
    ).filter((support) => support.priority !== "excluded");
    const listed = await featuresOf(ctx, input.projectId, screen.features, at ?? own ?? "all");
    const features = screen.features.map((id) => {
      const feature = listed.get(id);
      return { id, title: feature?.title ?? null, criteria: feature?.criteriaCount ?? null };
    });
    const counted = features.every((feature) => feature.criteria !== null);
    return {
      canWrite,
      screen: {
        id: screen.id,
        title: screen.title,
        purpose: screen.purpose,
        journey: journey ? { id: journey.id, title: journey.title } : null,
        state: screen.state,
        plannedFor: own,
        at,
        baseVersion: later ? read.revision : stored.version,
        locked: lockedIn(versions, at ?? own),
      },
      mockup: { state: "not_drawn" as const, supports: kept.map((support) => support.id) },
      components: (screen.components ?? []).map((name) => {
        const held = system?.components.find(
          (component) => component.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
        );
        return { name, role: held?.role ?? null, inSystem: held !== undefined };
      }),
      system: system
        ? {
            revision: system.revision,
            state: system.state,
            colors: system.colors.map((color) => ({ ...color })),
          }
        : null,
      texts: [...(screen.texts ?? [])],
      states: [...screen.states],
      data: { from: "screen" as const, fields: [...screen.data] },
      features,
      criteria: counted
        ? features.reduce((sum, feature) => sum + (feature.criteria ?? 0), 0)
        : null,
      // While no support is chosen, every note is given.
      notes: (kept.length > 0 ? kept.map((support) => support.id) : SUPPORT_IDS).flatMap((id) => {
        const text = screen.notes[id];
        return text ? [{ support: id, text }] : [];
      }),
      supports: kept.map((support) => ({ ...support })),
      command: `koklo design pull ${screen.id}`,
      driftLimit: DRIFT_LIMIT_PX,
    };
  },
});
