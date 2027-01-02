import { defineOperation, NotFound, type OperationContext, z } from "@koklo/kit";
import { designLogos } from "../db/tables.ts";
import {
  byNumber,
  type DesignSystem,
  firstNameOf,
  JOURNEY_KIND,
  type Journey,
  journeyLines,
  liveScreens,
  orderedSupports,
  SCREEN_KIND,
  SCREEN_LIST_KIND,
  SCREEN_STATES,
  type Screen,
  type Steps,
  SUPPORT_IDS,
  SUPPORT_PRIORITIES,
  SUPPORTS_KIND,
  type Support,
  SYSTEM_KIND,
  screenCounts,
} from "../domain/spec.ts";
import {
  evolutionsOf,
  journeyCounts,
  type PlannedScreen,
  rankOf,
  screensOfVersion,
} from "../domain/versions.ts";
import { designVersionOf, frozenOf } from "./frozen.ts";
import {
  defaultVersionOf,
  linesOf,
  storedEvolutions,
  storedScreens,
  VersionNumber,
  versionLines,
} from "./planned.ts";
import { changesOut, openRequestOf, requestsOfProject } from "./requests.ts";

const ProjectInput = z.object({ projectId: z.uuid() });

/** Who did a step and when; `name` is the person's display name, null for Koklo or a former member. */
const StepOut = z.object({ by: z.string(), name: z.string().nullable(), at: z.string() });
const StepsOut = {
  state: z.enum(["proposed", "accepted", "validated"]),
  proposed: StepOut.nullable(),
  accepted: StepOut.nullable(),
  /** When the team last sent it to the client to validate (KO-703); null before. */
  sent: StepOut.nullable(),
  validated: StepOut.nullable(),
};

/**
 * The Design being prepared is the agency's: the client side, who holds `design.read` to read "La charte" once it is sent
 * to her (KO-703, `design.clientSystem`), reads none of the team's pages. `team.members` is what only the people who work
 * on the project hold.
 */
export const worksOnIt = (ctx: OperationContext) => ctx.can("team.members");

/** Refuses the team's reads to the client side (`worksOnIt`). */
export async function refuseClient(ctx: OperationContext): Promise<void> {
  if (!(await worksOnIt(ctx))) throw new NotFound({ message: "The Design is the agency's." });
}

/** A change the client asked for on the design system (KO-703), as the team reads it on the Charte page. */
export const ChangeOut = z.object({
  id: z.uuid(),
  /** Her words. */
  text: z.string(),
  at: z.string(),
  /** Who asked (a display name); null for a former member. */
  author: z.string().nullable(),
  /** The revision of the system she read. */
  revision: z.number().int(),
  /** Asked since the team last sent the system to her: it waits for the team. */
  open: z.boolean(),
});

const TypefaceOut = z.object({
  font: z.string(),
  fallback: z.string(),
  weight: z.number(),
  sizes: z.object({
    phone: z.number().optional(),
    desktop: z.number().optional(),
    tablet: z.number().optional(),
  }),
  lineHeight: z.number(),
});

export const SystemOut = z.object({
  revision: z.number().int(),
  ...StepsOut,
  colors: z.array(z.object({ name: z.string(), value: z.string(), usage: z.string() })),
  typography: z.object({ titles: TypefaceOut, text: TypefaceOut }),
  components: z.array(
    z.object({
      name: z.string(),
      role: z.string(),
      tokens: z.array(z.string()),
      states: z.array(z.string()),
      /** How the team set it by hand (KO-705): colours by name, sizes in px; null when it is drawn from its tokens. */
      look: z
        .object({
          fill: z.string().optional(),
          text: z.object({ color: z.string(), size: z.number(), weight: z.number() }).optional(),
          radius: z.number().optional(),
          height: z.number().optional(),
          padding: z.number().optional(),
        })
        .nullable(),
    }),
  ),
  why: z.array(z.string()),
  /** The words of the typography sample (KO-702); null when Koklo gave none. */
  sample: z.object({ title: z.string(), text: z.string() }).nullable(),
  /** What Koklo proposed it from (KO-702): the client's logo or not, how many features; null when not said. */
  basis: z.object({ logo: z.boolean(), features: z.number().int() }).nullable(),
});

export type SystemRead = z.infer<typeof SystemOut>;

export const SupportOut = z.object({
  id: z.enum(SUPPORT_IDS),
  priority: z.enum(SUPPORT_PRIORITIES),
  width: z.number().int(),
  clientValidates: z.boolean(),
});

export const ScreenOut = z.object({
  id: z.string(),
  title: z.string(),
  purpose: z.string(),
  journey: z.string().nullable(),
  features: z.array(z.string()),
  state: z.enum(SCREEN_STATES),
  /** Set aside from the list (KO-707), with why; null for a screen that counts. */
  dismissed: z.object({ reason: z.string(), at: z.string() }).nullable(),
});

export const JourneyOut = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  position: z.number().int(),
  /** Its screens in order (those set aside left out). */
  screens: z.array(z.string()),
  /** How many screens it holds, set aside ones left out. */
  count: z.number().int(),
});

/** The one element of a kind that holds a single file (`design/system.yaml`), or undefined. */
async function single<T>(ctx: OperationContext, kind: string): Promise<T | undefined> {
  const [item] = await ctx.spec.list(kind);
  return item?.data as T | undefined;
}

const all = async <T>(ctx: OperationContext, kind: string): Promise<T[]> =>
  (await ctx.spec.list(kind)).map((item) => item.data as T);

/** The steps of a proposal with the names of who did them (Koklo and former members have none). */
export async function stepsOut(ctx: OperationContext, steps: Steps) {
  const people = [steps.proposed, steps.accepted, steps.sent, steps.validated].flatMap((step) =>
    step && step.by !== "koklo" ? [step.by] : [],
  );
  const names = people.length > 0 ? await ctx.people.names(people) : new Map<string, string>();
  const out = (step: Steps["proposed"]) =>
    step ? { by: step.by, name: names.get(step.by) ?? null, at: step.at } : null;
  return {
    state: steps.state,
    proposed: out(steps.proposed),
    accepted: out(steps.accepted),
    sent: out(steps.sent),
    validated: out(steps.validated),
  };
}

const screenOut = (screen: Screen) => ({
  id: screen.id,
  title: screen.title,
  purpose: screen.purpose,
  journey: screen.journey,
  features: [...screen.features],
  state: screen.state,
  dismissed: screen.dismissed ? { reason: screen.dismissed.reason, at: screen.dismissed.at } : null,
});

function journeysOut(journeys: readonly Journey[], screens: readonly Screen[]) {
  const live = new Set(liveScreens(screens).map((screen) => screen.id));
  const lines = journeyLines(journeys, screens);
  return lines.map((line) => {
    const journey = journeys.find((item) => item.id === line.id) as Journey;
    return {
      ...line,
      position: journey.position,
      screens: journey.screens.filter((id) => live.has(id)),
    };
  });
}

/** The design system as the operations give it: the steps with the names of who did them. */
export async function systemOut(ctx: OperationContext, system: DesignSystem) {
  return {
    revision: system.revision,
    ...(await stepsOut(ctx, system)),
    colors: system.colors.map((color) => ({ ...color })),
    typography: {
      titles: { ...system.typography.titles, sizes: { ...system.typography.titles.sizes } },
      text: { ...system.typography.text, sizes: { ...system.typography.text.sizes } },
    },
    components: system.components.map((component) => ({
      ...component,
      tokens: [...component.tokens],
      states: [...component.states],
      look: component.look
        ? {
            ...component.look,
            ...(component.look.text ? { text: { ...component.look.text } } : {}),
          }
        : null,
    })),
    why: [...system.why],
    sample: system.sample ? { ...system.sample } : null,
    basis: system.basis ? { ...system.basis } : null,
  };
}

/**
 * The project's client (who validates), from the project's people: her first name and her company (`Salon Lumière`,
 * the product the charte is for, KO-704); nulls when none can be read.
 */
export async function projectClientOf(
  ctx: OperationContext,
): Promise<{ firstName: string | null; company: string | null }> {
  const none = { firstName: null, company: null };
  if (!ctx.projectId) return none;
  try {
    const { clients } = await ctx.call<{
      clients: { name: string; role: string | null; company?: string | null }[];
    }>("projects.people", { projectId: ctx.projectId });
    const client = clients.find((person) => person.role !== "business") ?? clients[0];
    if (!client) return none;
    const company =
      client.company?.trim() || clients.find((person) => person.company?.trim())?.company?.trim();
    return { firstName: firstNameOf(client.name) || null, company: company || null };
  } catch {
    // Someone who may not read the project's people reads the catalog's word for the client (`la cliente`).
    return none;
  }
}

export const getSystem = defineOperation({
  id: "design.system",
  summary:
    "Gives the project's design system (design/system.yaml): its revision, its state (proposed by Koklo, accepted by the team, validated by the client) with who did each step and when, and when the team last sent it to the client to validate, its colours (name, #rrggbb value, usage), its typography (titles and text: font, fallback, weight, size per support, line height), its components (name, role, the tokens they use, their states, and how the team set them by hand: fill and text colour by name, text size and weight, radius, height, inline padding), Koklo's reasons, the words of its typography sample and what Koklo proposed it from (the client's logo, the number of features). Null while there is none. Also gives the first name of the client who validates it, and the changes she asked for on it (KO-703), oldest first, each `open` while the team has not sent the system to her again since. The agency's: the client side reads her page with design.clientSystem.",
  permission: "design.read",
  effect: "read",
  input: ProjectInput,
  output: z.object({
    canWrite: z.boolean(),
    system: SystemOut.nullable(),
    /** The first name of the project's client, who validates the system; null when none is known. */
    client: z.string().nullable(),
    /**
     * The product the charte is for, named after the client's company (`Charte de Salon Lumière`, KO-704); null when
     * the project's client has none.
     */
    product: z.string().nullable(),
    /** The changes the client asked for (KO-703), oldest first. */
    changes: z.array(ChangeOut),
  }),
  async run({ ctx }) {
    await refuseClient(ctx);
    const [may, system, versions] = await Promise.all([
      ctx.can("design.write"),
      single<DesignSystem>(ctx, SYSTEM_KIND),
      ctx.spec.versions(),
    ]);
    // A Design frozen with its version is read, not changed (KO-711).
    const canWrite = may && frozenOf(versions) === null;
    if (!system) return { canWrite, system: null, client: null, product: null, changes: [] };
    const [out, requests, people] = await Promise.all([
      systemOut(ctx, system),
      requestsOfProject(ctx),
      projectClientOf(ctx),
    ]);
    // Who validated it names the client; before that, the project's people do.
    const validator = out.validated?.name;
    const client = validator ? firstNameOf(validator) : people.firstName;
    const changes = (await changesOut(ctx, requests, system)).map(
      ({ mine: _mine, ...change }) => change,
    );
    return { canWrite, system: out, client, product: people.company, changes };
  },
});

export const getSupports = defineOperation({
  id: "design.supports",
  summary:
    "Gives the supports the screens are drawn and validated on (design/supports.yaml): phone, desktop and tablet, each with its priority (first, then, or excluded from the version), its width in px and whether the client validates every screen on it. Empty while none is chosen.",
  permission: "design.read",
  effect: "read",
  input: ProjectInput,
  output: z.object({ canWrite: z.boolean(), supports: z.array(SupportOut) }),
  async run({ ctx }) {
    await refuseClient(ctx);
    const [may, file, versions] = await Promise.all([
      ctx.can("design.write"),
      single<{ supports: Support[] }>(ctx, SUPPORTS_KIND),
      ctx.spec.versions(),
    ]);
    return {
      canWrite: may && frozenOf(versions) === null,
      supports: orderedSupports(file?.supports ?? []),
    };
  },
});

/** A screen as `design.screens` gives it, in its state at the version asked (KO-708). */
export const ScreenRowOut = ScreenOut.extend({
  /** The version it is planned for; null: "Later", or a project without versions. */
  plannedFor: z.string().nullable(),
  /**
   * What the version asked says of it: `new` when planned for it and it is not the first version ("nouvel écran"),
   * `modified` when a change of it is planned for it ("modifié"); null otherwise, or without `versionId`.
   */
  change: z.enum(["new", "modified"]).nullable(),
  /** The versions above its own a change of it is planned for ("v0.1.0 · modifié en v0.2.0"), lowest first. */
  changedIn: z.array(z.string()),
  /** The element's version, `baseVersion` of a change of the screen itself (design.updateScreen). */
  version: z.number().int(),
  /** Its evolution's revision for the version asked, 0 when it has none: `baseVersion` of a change for that version. */
  revision: z.number().int(),
});

const VersionOut = z.object({
  number: z.string(),
  signed: z.boolean(),
  current: z.boolean(),
  /** The Design is frozen for it (KO-711). */
  frozen: z.boolean(),
});

/**
 * The screens of a signed version as the client signed them (KO-605): each row's screen read from the version's
 * snapshot, so a change planned for a later version never shows in it (the Tickets app breaks it down from here,
 * KO-902). Unsigned versions, and versions signed before snapshots existed, keep the working copy.
 */
async function signedRows<Row extends { screen: PlannedScreen }>(
  ctx: OperationContext,
  versions: readonly { number: string; signed: boolean }[],
  number: string,
  rows: readonly Row[],
): Promise<Row[]> {
  if (!versions.find((version) => version.number === number)?.signed) return [...rows];
  const snapshot = await ctx.spec.snapshot(SCREEN_KIND, number);
  if (snapshot.length === 0) return [...rows];
  const signed = new Map(
    snapshot.map((item) => [(item.data as unknown as Screen).id, item.data as unknown as Screen]),
  );
  return rows.map((row) => {
    const held = signed.get(row.screen.id);
    if (!held) return row;
    return {
      ...row,
      screen: { ...held, plannedFor: row.screen.plannedFor, version: row.screen.version },
    };
  });
}

export const listScreens = defineOperation({
  id: "design.screens",
  summary:
    "Lists the project's screens (design/screens/S-nn.yaml) by number: title, one-line purpose, journey, linked features, state (proposed, to_draw, to_review, with_client, validated), the version each is planned for and, for a screen set aside from the list, why. `versionId` (a version number such as 0.2.0, KO-708) keeps the screens that version touches, each in its state there: those planned for it (`change` new unless it is the first version) and those whose change is planned for it (`change` modified, with the change's `revision`); set-aside screens are then left out, and a signed version is read as the client signed it. Without it, every screen in its own version, `changedIn` naming the later versions that change it. `journey` (P-<slug>) keeps that journey's screens. Also gives where the list of screens stands (proposed, accepted, validated by the client), the project's versions and `version`, the one the person's desktop follows (else the current one), and the journeys in order with how many of the screens (before `journey` applies) each holds and how many are validated.",
  permission: "design.read",
  effect: "read",
  input: ProjectInput.extend({
    journey: z
      .string()
      .regex(/^P-[a-z0-9-]+$/)
      .optional(),
    /** A version of the project (`0.2.0`): the screens it touches. */
    versionId: VersionNumber.optional(),
  }),
  output: z.object({
    canWrite: z.boolean(),
    list: z.object(StepsOut).nullable(),
    screens: z.array(ScreenRowOut),
    versions: z.array(VersionOut),
    /** The version the person's desktop follows, else the current one; null for a project without versions. */
    version: z.string().nullable(),
    journeys: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        description: z.string(),
        count: z.number().int(),
        validated: z.number().int(),
        /** One of its screens is past "to draw". */
        started: z.boolean(),
      }),
    ),
  }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const [canWrite, list, screens, journeys, versions] = await Promise.all([
      ctx.can("design.write"),
      single<Steps>(ctx, SCREEN_LIST_KIND),
      storedScreens(ctx),
      all<Journey>(ctx, JOURNEY_KIND),
      versionLines(ctx),
    ]);
    if (input.versionId !== undefined && rankOf(versions, input.versionId) === -1) {
      throw new NotFound({ key: "design.error.noVersion", params: { version: input.versionId } });
    }
    const evolutions = await storedEvolutions(ctx, versions);
    const rows =
      input.versionId === undefined
        ? [...screens]
            .sort((a, b) => byNumber(a.id, b.id))
            .map((screen) => ({
              screen,
              change: null,
              changedIn: evolutionsOf(screen, evolutions, versions).map((item) => item.at),
              revision: 0,
            }))
        : await signedRows(
            ctx,
            versions,
            input.versionId,
            screensOfVersion(screens, evolutions, versions, input.versionId),
          );
    return {
      canWrite,
      list: list ? await stepsOut(ctx, list) : null,
      screens: rows
        .filter((row) => input.journey === undefined || row.screen.journey === input.journey)
        .map((row) => ({
          ...screenOut(row.screen),
          plannedFor: row.screen.plannedFor ?? null,
          change: row.change,
          changedIn: [...row.changedIn],
          version: row.screen.version,
          revision: row.revision,
        })),
      versions: versions.map(({ number, signed, current, frozen }) => ({
        number,
        signed,
        current,
        frozen: frozen === true,
      })),
      version: defaultVersionOf(versions),
      journeys: journeyCounts(
        journeys,
        rows.filter((row) => row.screen.dismissed === undefined),
      ),
    };
  },
});

export const listJourneys = defineOperation({
  id: "design.journeys",
  summary:
    "Lists the project's journeys (design/flows/P-<slug>.yaml) in their order: title, one-line description, its screens in order and how many there are (screens set aside from the list left out).",
  permission: "design.read",
  effect: "read",
  input: ProjectInput,
  output: z.object({ journeys: z.array(JourneyOut) }),
  async run({ ctx }) {
    await refuseClient(ctx);
    const [journeys, screens] = await Promise.all([
      all<Journey>(ctx, JOURNEY_KIND),
      all<Screen>(ctx, SCREEN_KIND),
    ]);
    return { journeys: journeysOut(journeys, screens) };
  },
});

export const OverviewOut = z.object({
  canWrite: z.boolean(),
  /** Nothing yet: no design system, no supports, no screen. */
  empty: z.boolean(),
  system: z
    .object({
      ...StepsOut,
      revision: z.number().int(),
      colors: z.array(z.object({ name: z.string(), value: z.string() })),
      /** The client asked for a change since it was last sent to her (KO-703). */
      changeRequested: z.boolean(),
    })
    .nullable(),
  supports: z.array(SupportOut),
  list: z.object(StepsOut).nullable(),
  screens: z.object({
    total: z.number().int(),
    validated: z.number().int(),
    withClient: z.number().int(),
    toReview: z.number().int(),
  }),
  journeys: z.array(z.object({ id: z.string(), title: z.string(), count: z.number().int() })),
  /** The version being worked on (`0.1.0`), null for a project without versions. */
  version: z.string().nullable(),
  /** The version the Design is frozen for (KO-711); null while it is not. */
  frozenFor: z.string().nullable(),
  /** When it was frozen (KO-711, `Figé pour v0.1.0 le 6 févr.`); null while it is not, or where the host does not say. */
  frozenAt: z.string().nullable(),
  /**
   * The person may freeze the Design for the current version now (`framing.freeze`, KO-711): she holds
   * `framing.manage`, the client validated the design system, the list is validated and every screen is validated.
   */
  canFreeze: z.boolean(),
  /**
   * The first name of who validates for the client, as the design system's validation names her, or the project's people
   * once there is a system; null otherwise.
   */
  client: z.string().nullable(),
  /** The client's logo (a data URL), null when none was given. */
  logo: z.string().nullable(),
  /**
   * The screen last drawn that waits for the team's review (KO-810, the banner `L'écran Vos coordonnées est dessiné`):
   * who drew it (a local agent by its token's name, Koklo, or a person who retouched it), the first name of who sent it
   * (null when the file does not say, or Koklo), and the supports drawn. Null while no screen of the version followed
   * waits for review with a mockup, or where the Mockups app is off.
   */
  drawn: z
    .object({
      screenId: z.string(),
      title: z.string(),
      drawnBy: z.object({ kind: z.enum(["agent", "koklo", "person"]), name: z.string() }),
      sentBy: z.string().nullable(),
      supports: z.array(z.enum(SUPPORT_IDS)),
    })
    .nullable(),
});
export type DesignOverview = z.infer<typeof OverviewOut>;

export const overview = defineOperation({
  id: "design.overview",
  summary:
    "Gives where the project's Design stands (the Design app's overview): the design system's state (with when it was sent to the client, and whether she asked for a change since) and colours, the supports, where the list of screens stands, how many screens there are and how many are validated by the client, with her, or to review, the journeys with their screen counts, the version the Design is frozen for and since when (KO-711), whether the person may freeze it now (framing.freeze, design), the client's first name and her logo. `empty` says nothing was proposed yet.",
  permission: "design.read",
  effect: "read",
  input: ProjectInput,
  output: OverviewOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const [canWrite, manages, system, supports, list, stored, journeys, versions, logos] =
      await Promise.all([
        ctx.can("design.write"),
        ctx.can("framing.manage"),
        single<DesignSystem>(ctx, SYSTEM_KIND),
        single<{ supports: Support[] }>(ctx, SUPPORTS_KIND),
        single<Steps>(ctx, SCREEN_LIST_KIND),
        storedScreens(ctx),
        all<Journey>(ctx, JOURNEY_KIND),
        ctx.spec.versions(),
        ctx.db.select(designLogos, { where: { projectId: input.projectId }, limit: 1 }),
      ]);
    // The counts follow the version the person's desktop follows (KO-708): the screens it touches.
    const lines = linesOf(versions);
    const followed = defaultVersionOf(lines);
    const screens: Screen[] =
      followed === null
        ? stored
        : screensOfVersion(stored, await storedEvolutions(ctx, lines), lines, followed).map(
            (row) => row.screen,
          );
    const systemSteps = system ? await stepsOut(ctx, system) : null;
    const asked = system?.state === "accepted" && system.sent ? await requestsOfProject(ctx) : [];
    const current = designVersionOf(versions);
    const frozen = frozenOf(versions);
    const counts = screenCounts(screens);
    const validator = systemSteps?.validated?.name;
    return {
      canWrite,
      empty: !system && !supports && !list && stored.length === 0,
      system:
        system && systemSteps
          ? {
              ...systemSteps,
              revision: system.revision,
              colors: system.colors.map(({ name, value }) => ({ name, value })),
              changeRequested: openRequestOf(asked, system) !== undefined,
            }
          : null,
      supports: orderedSupports(supports?.supports ?? []),
      list: list ? await stepsOut(ctx, list) : null,
      screens: counts,
      journeys: journeyLines(journeys, screens).map(({ id, title, count }) => ({
        id,
        title,
        count,
      })),
      version: current?.number ?? null,
      frozenFor: frozen?.version ?? null,
      frozenAt: frozen?.at ?? null,
      // The last step comes after the three others (`quand les 14 sont validés`).
      canFreeze:
        manages &&
        frozen === null &&
        current !== undefined &&
        !current.signed &&
        system?.state === "validated" &&
        (list?.state === "accepted" || list?.state === "validated") &&
        counts.total > 0 &&
        counts.validated === counts.total,
      // Who validated the system names the client; before that, once there is a system, the project's people do.
      client: validator
        ? firstNameOf(validator)
        : system
          ? (await projectClientOf(ctx)).firstName
          : null,
      logo: logos[0]?.logo ?? null,
      drawn: await lastDrawnOf(
        ctx,
        screens.filter((screen) => screen.state === "to_review"),
        followed,
      ),
    };
  },
});

interface DrawnRead {
  readonly mockup: {
    readonly supports: readonly (typeof SUPPORT_IDS)[number][];
    readonly drawnBy: { readonly kind: "agent" | "koklo" | "person"; readonly name: string };
    readonly pushedBy: { readonly kind: "person" | "koklo"; readonly name: string | null } | null;
    readonly at: string;
  } | null;
}

/**
 * The screen to review drawn last (KO-810), read through the Mockups module's own `mockups.mockup` (no import of it) at
 * the version followed; null where none is drawn, or the Mockups app is off or cannot be read.
 */
async function lastDrawnOf(
  ctx: OperationContext,
  screens: readonly Screen[],
  version: string | null,
): Promise<DesignOverview["drawn"]> {
  if (screens.length === 0 || !ctx.projectId) return null;
  const projectId = ctx.projectId;
  const read = await Promise.all(
    screens.map((screen) =>
      ctx
        .call<DrawnRead>("mockups.mockup", {
          projectId,
          screenId: screen.id,
          ...(version ? { versionId: version } : {}),
        })
        .then((answer) => (answer.mockup ? { screen, mockup: answer.mockup } : null))
        .catch(() => null),
    ),
  );
  const last = read
    .filter((item) => item !== null)
    .sort((a, b) => b.mockup.at.localeCompare(a.mockup.at))[0];
  if (!last) return null;
  const sender = last.mockup.pushedBy;
  return {
    screenId: last.screen.id,
    title: last.screen.title,
    drawnBy: { ...last.mockup.drawnBy },
    sentBy: sender?.kind === "person" && sender.name ? firstNameOf(sender.name) : null,
    supports: [...last.mockup.supports],
  };
}
