/**
 * A screen's sheet (KO-709): what the coding agent receives for one screen, as structured data. The screen shows it,
 * the MCP tool gives it to an agent with the person's rights, and `koklo design pull S-04` writes it in
 * `.koklo/screens/S-04/`. Where the Mockups app is on (sprint 8, KO-804), it also gives the screen's current mockup (its
 * revision and the HTML of each support) and the drawing instructions, read through the Mockups module's own
 * operations (`mockups.mockup`, `mockups.instructions`); without it, the mockup is not drawn and there are no
 * instructions. Where the Data module is on and holds tables (sprint 13, KO-1311), the data shown is read from the Data
 * deliverable (`data.fieldsFor`): each field typed, a field Data does not hold flagged; where the Technical module is on,
 * the operations of the API the screen calls (those of the features it serves, `technical.operationsFor`). Without
 * them, the sheet's own list, and no operation.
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
import { refuseClient, stepsOut } from "./read.ts";

const SCREEN_ID = /^S-\d{2,4}$/;

/** A feature the screen serves, with its acceptance criteria counted by the Functional spec. */
const FeatureOut = z.object({
  id: z.string(),
  /** Its title; null where the Functional spec cannot be read or does not hold it. */
  title: z.string().nullable(),
  /** How many acceptance criteria it has; null where the Functional spec cannot be read or does not hold it. */
  criteria: z.number().int().nullable(),
});

/** A field the screen shows, as the Data deliverable holds it (KO-1311). */
const DataFieldOut = z.object({
  /** The name the sheet gives (`Créneau.début`). */
  name: z.string(),
  /** The table's id and title in Data (`creneaux`, `Créneaux`). */
  table: z.string(),
  tableTitle: z.string(),
  /** The field's name in Data (`debut`). */
  field: z.string(),
  /** Its type in Data: uuid, text, integer, decimal, boolean, timestamp, date, time, enum or json. */
  type: z.string(),
  required: z.boolean(),
  note: z.string().nullable(),
  /** The table a uuid references; null otherwise. */
  reference: z.string().nullable(),
  personal: z.boolean(),
});

/** An operation of the API the screen calls (KO-1311): one the features it serves call. */
const OperationOut = z.object({
  /** `rdv.create`: `technical.contract` gives its generated contract. */
  id: z.string(),
  title: z.string(),
  /** `POST /rendez-vous`; null while its sheet names no call. */
  call: z.string().nullable(),
  who: z.string(),
  access: z.enum(["read", "write", "internal"]).nullable(),
  /** The screen's features that call it. */
  features: z.array(z.string()),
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
    state: z.enum(["not_drawn", "drawn"]),
    /** The support it is drawn on first, then the others kept, in order; empty while none is chosen. */
    supports: z.array(z.enum(SUPPORT_IDS)),
    /** The current revision (KO-804); null while it is not drawn. */
    revision: z.number().int().nullable(),
    /** The HTML of each support drawn in the current revision, sanitized, in order (KO-804); empty while not drawn. */
    documents: z.array(z.object({ support: z.enum(SUPPORT_IDS), html: z.string() })),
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
      /** Who validated it for the client and when (KO-804: `validée par Marie le 3 févr.`); null before. */
      validated: z.object({ name: z.string().nullable(), at: z.string() }).nullable(),
    })
    .nullable(),
  /** The exact texts, in reading order. */
  texts: z.array(z.string()),
  /** The states to code. */
  states: z.array(z.string()),
  /**
   * The data shown. `screen`: the screen's own list (the Data module is off, holds no table or cannot be read). `data`
   * (KO-1311): the same names, each read from the Data deliverable, typed (`typed`, in the sheet's order; a table named
   * alone gives all its fields), and those Data does not hold (`missing`), which the sheet flags.
   */
  data: z.object({
    from: z.enum(["screen", "data"]),
    fields: z.array(z.string()),
    typed: z.array(DataFieldOut),
    missing: z.array(z.string()),
  }),
  /** The operations of the API the screen calls (KO-1311); empty where the Technical module is off. */
  operations: z.array(OperationOut),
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
  /**
   * How to draw the screen's mockup, for the agent that draws it (KO-804, in English): the supports, the HTML rules,
   * the keys Koklo reads, the steps and the push. Null where the Mockups app is off.
   */
  instructions: z.string().nullable(),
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
 * import of it); an empty map where the Functional spec is off or cannot be read by the person. The version's own list
 * first, where each feature modified for it has its criteria as that version will have them; then every feature, for
 * those the version's list leaves out: a feature planned for an earlier version, or not planned yet, still has its
 * criteria (a screen of v0.2.0 serving a feature frozen in v0.1.0; found by KO-811, where such a feature read as "its
 * criteria could not be read").
 */
async function featuresOf(
  ctx: OperationContext,
  projectId: string,
  ids: readonly string[],
  version: string,
): Promise<Map<string, ListedFeature>> {
  const found = new Map<string, ListedFeature>();
  if (ids.length === 0) return found;
  const passes = version === "all" ? ["all"] : [version, "all"];
  try {
    for (const pass of passes) {
      for (let page = 1; page <= 50; page += 1) {
        const listed = await ctx.call<{ features: ListedFeature[]; total: number }>(
          "functional.list",
          { projectId, version: pass, page, pageSize: 100 },
        );
        for (const feature of listed.features) {
          if (ids.includes(feature.id) && !found.has(feature.id)) found.set(feature.id, feature);
        }
        if (found.size === ids.length || page * 100 >= listed.total) break;
      }
      if (found.size === ids.length) break;
    }
  } catch {
    return found;
  }
  return found;
}

interface PickedTable {
  readonly id: string;
  readonly title: string;
  readonly fields: readonly {
    readonly name: string;
    readonly type: string;
    readonly required: boolean;
    readonly note: string | null;
    readonly reference: string | null;
    readonly personal: boolean;
  }[];
}

interface FieldsForRead {
  readonly tables: readonly PickedTable[];
  readonly matched: readonly {
    readonly name: string;
    readonly table: string;
    readonly fields: readonly string[];
  }[];
  readonly unknown: readonly string[];
}

/**
 * The data the screen shows, read from the Data deliverable through the Data module's own operations (KO-1311):
 * `data.diagram` says whether it holds a table, `data.fieldsFor` types the sheet's names with the person's own right to
 * read Data. The sheet's own list where Data is off, holds no table, or cannot be read.
 */
async function dataOf(ctx: OperationContext, projectId: string, names: readonly string[]) {
  const own = { from: "screen" as const, fields: [...names], typed: [], missing: [] };
  try {
    const diagram = await ctx.call<{ tables?: unknown }>("data.diagram", { projectId });
    if (typeof diagram.tables !== "number" || diagram.tables === 0) return own;
    if (names.length === 0) return { ...own, from: "data" as const };
    const picked = await ctx.call<FieldsForRead>("data.fieldsFor", {
      projectId,
      names: names.slice(0, 50),
    });
    const typed = picked.matched.flatMap((match) => {
      const table = picked.tables.find((item) => item.id === match.table);
      if (!table) return [];
      return match.fields.flatMap((name) => {
        const field = table.fields.find((item) => item.name === name);
        return field
          ? [
              {
                name: match.name,
                table: table.id,
                tableTitle: table.title,
                field: field.name,
                type: field.type,
                required: field.required,
                note: field.note,
                reference: field.reference,
                personal: field.personal,
              },
            ]
          : [];
      });
    });
    return {
      from: "data" as const,
      fields: [...names],
      typed,
      missing: names.filter((name) => !typed.some((field) => field.name === name)),
    };
  } catch {
    return own;
  }
}

/**
 * The operations the screen calls, through the Technical module's `technical.operationsFor` (KO-1311): those of the
 * features it serves. Empty where the Technical module is off, or cannot be read by the person.
 */
async function operationsOf(
  ctx: OperationContext,
  projectId: string,
  features: readonly string[],
): Promise<z.infer<typeof OperationOut>[]> {
  if (features.length === 0) return [];
  try {
    const read = await ctx.call<{ operations?: z.infer<typeof OperationOut>[] }>(
      "technical.operationsFor",
      { projectId, features: features.slice(0, 100) },
    );
    return Array.isArray(read.operations) ? read.operations.map((item) => ({ ...item })) : [];
  } catch {
    return [];
  }
}

const lockedIn = (
  versions: Awaited<ReturnType<typeof versionLines>>,
  number: string | null | undefined,
) => {
  const version = versions.find((item) => item.number === number);
  return version !== undefined && (version.signed || version.frozen === true);
};

interface MockupRead {
  readonly mockup: {
    readonly revision: number;
    readonly documents: readonly {
      readonly support: (typeof SUPPORT_IDS)[number];
      readonly html: string | null;
    }[];
  } | null;
}

/**
 * The screen's current mockup, through the Mockups module (`mockups.mockup`); null while it is not drawn, or where the
 * Mockups app is off or cannot be read. A document too large to render is left out.
 */
async function mockupOf(
  ctx: OperationContext,
  projectId: string,
  screenId: string,
  versionId: string | null,
) {
  try {
    const read = await ctx.call<MockupRead>("mockups.mockup", {
      projectId,
      screenId,
      ...(versionId ? { versionId } : {}),
    });
    if (!read.mockup) return null;
    return {
      revision: read.mockup.revision,
      documents: read.mockup.documents.flatMap((document) =>
        document.html === null ? [] : [{ support: document.support, html: document.html }],
      ),
    };
  } catch {
    return null;
  }
}

export const getBrief = defineOperation({
  id: "design.brief",
  summary:
    "Gives a screen's sheet (KO-709), what the coding agent receives to build it: its number, title, one-line purpose, journey, state and the version it is planned for; the mockup on the supports kept, the first one first (not drawn until the Mockups app stores one; once drawn, its revision and the sanitized HTML of each support); the drawing instructions for the agent that draws the mockup (the HTML rules, the keys Koklo reads, how to report steps and push; null where the Mockups app is off); the design system's components it uses or expects, each with its role and whether the system holds it, with the system's revision, colours and who validated it when; its exact texts in reading order; the states to code; the data shown (where the Data module holds tables, each field read from the Data deliverable with its table, field and type, and the names Data does not hold listed in `missing`; else the sheet's own list); the operations of the API the screen calls (where the Technical module is on: those of the features it serves, each with its call and who; `technical.contract` gives its contract); the features it serves (F-nnn) with their titles and acceptance criteria counts, and the total; what differs on each support. `versionId` (such as 0.2.0) reads it as that version will have it, with a change planned for it. Also gives the command that writes it in a repository (`koklo design pull S-04`) and the drift in px above which the pull request is blocked. Team only.",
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
    const [mockup, instructions, steps, data, operations] = await Promise.all([
      // A mockup follows its screen's versions (KO-810): the one drawn for the version read.
      mockupOf(ctx, input.projectId, screen.id, at),
      ctx
        .call<{ instructions: string }>("mockups.instructions", {
          projectId: input.projectId,
          screenId: screen.id,
        })
        .then((read) => read.instructions)
        .catch(() => null),
      system ? stepsOut(ctx, system) : null,
      dataOf(ctx, input.projectId, screen.data),
      operationsOf(ctx, input.projectId, screen.features),
    ]);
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
      mockup: {
        state: mockup ? ("drawn" as const) : ("not_drawn" as const),
        supports: kept.map((support) => support.id),
        revision: mockup?.revision ?? null,
        documents: mockup?.documents ?? [],
      },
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
            validated: steps?.validated
              ? { name: steps.validated.name, at: steps.validated.at }
              : null,
          }
        : null,
      texts: [...(screen.texts ?? [])],
      states: [...screen.states],
      data,
      operations,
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
      instructions,
      command: `koklo design pull ${screen.id}`,
      driftLimit: DRIFT_LIMIT_PX,
    };
  },
});
