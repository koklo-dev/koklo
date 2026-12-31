import {
  askKoklo,
  Conflict,
  defineOperation,
  Invalid,
  NotFound,
  type OperationContext,
  z,
} from "@koklo/kit";
import { screensInstructions } from "../agent/instructions.ts";
import { DRAFT_DEPTHS, type DraftDepth } from "../domain/proposal.ts";
import {
  describeScreens,
  freeJourneyId,
  listedScreens,
  nextScreenId,
  numberedList,
  oneLine,
  SCREENS_SCHEMA,
  type ScreensDraft,
  screensOfDraft,
  screensSourceTexts,
  uncoveredFeatures,
} from "../domain/screens.ts";
import {
  type DesignSystem,
  JOURNEY_KIND,
  type Journey,
  journeyLines,
  SCREEN_KIND,
  SCREEN_LIST_KIND,
  type Screen,
  type Steps,
  SUPPORTS_KIND,
  type Support,
  SYSTEM_KIND,
} from "../domain/spec.ts";
import { message } from "../messages.ts";
import { held } from "./held.ts";
import { ideaPages, proposerOf, versionFeatures } from "./propose.ts";
import { refuseClient } from "./read.ts";
import { personOf } from "./review.ts";

const FEATURE_ID = /^F-\d{3,6}$/;
const SCREEN_ID = /^S-\d{2,4}$/;
const JOURNEY_ID = /^P-[a-z0-9]+(?:-[a-z0-9]+)*$/;

const StepOut = z.object({ by: z.string(), name: z.string().nullable(), at: z.string() });
const ListOut = z.object({
  state: z.enum(["proposed", "accepted", "validated"]),
  proposed: StepOut.nullable(),
  accepted: StepOut.nullable(),
  validated: StepOut.nullable(),
});

const RowOut = z.object({
  /** The screen's file (`S-09`): what the other operations name it by. */
  id: z.string(),
  /** The number it shows: once the list is validated, its id; before, the one validating gives it; null when set aside. */
  number: z.string().nullable(),
  title: z.string(),
  purpose: z.string(),
  journey: z.object({ id: z.string(), title: z.string() }).nullable(),
  features: z.array(z.string()),
  state: z.enum(["proposed", "to_draw", "to_review", "with_client", "validated"]),
  /** Set aside, by whom (a display name, null for a former member) and why; null for a kept screen. */
  dismissed: z
    .object({ by: z.string(), name: z.string().nullable(), at: z.string(), reason: z.string() })
    .nullable(),
});

const FeatureOut = z.object({ id: z.string(), title: z.string() });

/** Everything a write reads: the list's file, the screens, the journeys, each with its key and version. */
async function stateOf(ctx: OperationContext) {
  // One after the other: inside a write's transaction the queries share one connection.
  const list = await held<Steps>(ctx, SCREEN_LIST_KIND);
  const screens = await ctx.spec.list(SCREEN_KIND);
  const journeys = await ctx.spec.list(JOURNEY_KIND);
  return {
    list,
    screens: screens.map((item) => ({
      key: item.key,
      version: item.version,
      data: item.data as unknown as Screen,
    })),
    journeys: journeys.map((item) => ({
      key: item.key,
      version: item.version,
      data: item.data as unknown as Journey,
    })),
  };
}

type State = Awaited<ReturnType<typeof stateOf>>;

/** The list once the team validated it (or the client did): it is not proposed, trimmed or added to any more here. */
function settled(state: State): boolean {
  if (state.list && state.list.data.state !== "proposed") return true;
  // Screens on their way (drawn, with the client…) belong to a list already validated, file or not.
  return state.screens.some((item) => item.data.state !== "proposed");
}

function refuseSettled(state: State) {
  if (settled(state)) {
    throw new Conflict({
      key: "design.error.listValidated",
      message: "The list of screens is already validated.",
    });
  }
}

/** The list comes once the team accepted the design system (or the client validated it): the screens start from it. */
async function acceptedSystem(ctx: OperationContext): Promise<DesignSystem> {
  const system = (await held<DesignSystem>(ctx, SYSTEM_KIND))?.data;
  if (!system || system.state === "proposed") {
    throw new Invalid({
      key: "design.error.systemNotAccepted",
      message: "Accept the design system first: the screens start from it.",
    });
  }
  return system;
}

const data = (value: unknown) => value as Record<string, unknown>;

/** Writes the list's file: created, or updated on top of the version read. */
async function writeList(ctx: OperationContext, state: State, list: Steps) {
  await ctx.spec.write(
    state.list
      ? {
          op: "update",
          kind: SCREEN_LIST_KIND,
          key: state.list.key,
          baseVersion: state.list.version,
          data: data(list),
        }
      : { op: "create", kind: SCREEN_LIST_KIND, data: data(list) },
  );
}

export const getScreenList = defineOperation({
  id: "design.screenList",
  summary:
    "Gives the list of screens as the team reviews it (KO-707): where it stands (proposed by Koklo, validated by the team as `accepted`, validated by the client) with who and when, every screen by number (its file id, the number it shows, title, one-line purpose, journey, features, state, and for a screen set aside by whom and why), the journeys in order, the features of the current version and those no kept screen covers. Before validation, `number` is the one validating gives (the kept screens numbered in order); a set-aside screen has none. `systemReady` says whether the design system is accepted, which the list starts from.",
  permission: "design.read",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({
    canWrite: z.boolean(),
    systemReady: z.boolean(),
    list: ListOut.nullable(),
    rows: z.array(RowOut),
    journeys: z.array(z.object({ id: z.string(), title: z.string(), count: z.number().int() })),
    /** The version the features are planned for (`0.1.0`); null for a project without versions. */
    version: z.string().nullable(),
    features: z.array(FeatureOut),
    uncovered: z.array(FeatureOut),
  }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const canWrite = await ctx.can("design.write");
    const system = await held<DesignSystem>(ctx, SYSTEM_KIND);
    const state = await stateOf(ctx);
    const listed = await versionFeatures(ctx, input.projectId);
    const screens = state.screens.map((item) => item.data);
    const journeys = state.journeys.map((item) => item.data);
    const steps = state.list?.data;
    const people = [
      steps?.proposed?.by,
      steps?.accepted?.by,
      steps?.validated?.by,
      ...screens.map((screen) => screen.dismissed?.by),
    ].filter((id): id is string => typeof id === "string" && id !== "koklo");
    const names =
      people.length > 0 ? await ctx.people.names([...new Set(people)]) : new Map<string, string>();
    const step = (value: Steps["proposed"]) =>
      value ? { by: value.by, name: names.get(value.by) ?? null, at: value.at } : null;
    const titles = new Map(journeys.map((journey) => [journey.id, journey.title]));
    const features = listed.features.map(({ id, title }) => ({ id, title }));
    return {
      canWrite,
      systemReady: system !== undefined && system.data.state !== "proposed",
      list: steps
        ? {
            state: steps.state,
            proposed: step(steps.proposed),
            accepted: step(steps.accepted),
            validated: step(steps.validated),
          }
        : null,
      rows: listedScreens(screens, settled(state)).map(({ screen, number }) => ({
        id: screen.id,
        number,
        title: screen.title,
        purpose: screen.purpose,
        journey:
          screen.journey && titles.has(screen.journey)
            ? { id: screen.journey, title: titles.get(screen.journey) as string }
            : null,
        features: [...screen.features],
        state: screen.state,
        dismissed: screen.dismissed
          ? {
              by: screen.dismissed.by,
              name: names.get(screen.dismissed.by) ?? null,
              at: screen.dismissed.at,
              reason: screen.dismissed.reason,
            }
          : null,
      })),
      journeys: journeyLines(journeys, screens).map(({ id, title, count }) => ({
        id,
        title,
        count,
      })),
      version: listed.version,
      features,
      uncovered: uncoveredFeatures(features, screens),
    };
  },
});

/**
 * A list written by the caller (Koklo in its conversation, a local agent over MCP): the same shape as what the model
 * answers on the screen, with the spec's lengths. The same rules apply to both (`screensOfDraft`).
 */
export const ScreensDraftIn = z.object({
  journeys: z
    .array(z.object({ title: z.string().max(120), description: z.string().max(300).optional() }))
    .max(20)
    .optional(),
  screens: z
    .array(
      z.object({
        title: z.string().max(120),
        purpose: z.string().max(300).optional(),
        journey: z.string().max(120).optional().describe("The title of its journey."),
        features: z.array(z.string().regex(FEATURE_ID)).max(50).optional(),
      }),
    )
    .min(1)
    .max(100),
});

/** What the model answered, read loosely: the rules cut lengths and counts. */
const ModelScreens = z.object({
  journeys: z
    .array(z.object({ title: z.string(), description: z.string().optional() }))
    .max(100)
    .optional(),
  screens: z
    .array(
      z.object({
        title: z.string(),
        purpose: z.string().optional(),
        journey: z.string().optional(),
        features: z.array(z.string()).max(100).optional(),
      }),
    )
    .max(200),
});

interface Prepared {
  readonly draft: ScreensDraft;
  readonly by: string;
  readonly depth: DraftDepth;
  readonly features: readonly string[];
  readonly notices: readonly string[];
}

export const proposeScreens = defineOperation({
  id: "design.proposeScreens",
  summary:
    "Koklo proposes the list of screens (KO-707): from the features of the current version and the accepted design system, the screens (numbered S-01 onwards, each with a title, a one-line purpose, its journey and the features it serves) grouped into journeys (design/flows/P-<slug>.yaml), every screen proposed, the list (design/screens.yaml) proposed. Proportionate: depth `essential` (default: at most 24 screens in 6 journeys) or `complete`; the fewest screens that cover the features. `direction` is an optional sentence (\"moins d'écrans\"). A list already proposed is replaced (it stays in the spec's history); a validated one is not. Refused until the design system is accepted. On the screen and over MCP, Koklo writes it with the organization's AI. Koklo in its conversation (and a local agent that wants to) writes it itself and passes it as `list` (journeys with title and description, then screens with title, purpose, journey title and feature ids).",
  permission: "design.write",
  effect: "write",
  asksKoklo: true,
  input: z.object({
    projectId: z.uuid(),
    direction: z.string().trim().max(300).default(""),
    depth: z.enum(DRAFT_DEPTHS).optional(),
    list: ScreensDraftIn.optional(),
  }),
  output: z.object({
    screens: z.number().int(),
    journeys: z.number().int(),
    /** Texts to read next to the list, in the person's language. */
    notices: z.array(z.string()),
  }),
  // The model's call runs here, before the write's transaction opens.
  async prepare({ input, ctx }): Promise<Prepared> {
    await refuseClient(ctx);
    const system = await acceptedSystem(ctx);
    const state = await stateOf(ctx);
    refuseSettled(state);
    const depth = input.depth ?? "essential";
    const pages = await ideaPages(ctx, input.projectId);
    const listed = await versionFeatures(ctx, input.projectId);
    const supports = await held<{ supports: Support[] }>(ctx, SUPPORTS_KIND);
    const features = listed.features.map((feature) => feature.id);
    if (input.list) {
      return { draft: input.list, by: proposerOf(ctx, true), depth, features, notices: [] };
    }
    const screens = state.screens.map((item) => item.data);
    const outcome = await askKoklo(ctx, {
      module: "design",
      instructions: screensInstructions,
      schema: SCREENS_SCHEMA,
      request: input.direction,
      depth,
      sources: screensSourceTexts({
        pages,
        version: listed.version,
        features: listed.features,
        system,
        supports: supports?.data.supports ?? [],
      }),
      ...(screens.length > 0
        ? {
            replaces: describeScreens(
              screens,
              state.journeys.map((item) => item.data),
            ),
          }
        : {}),
    });
    if (outcome.status === "refused") {
      throw new Invalid({ key: outcome.messageKey, message: "An AI key was pasted" });
    }
    const parsed = ModelScreens.safeParse(outcome.output);
    if (!parsed.success) {
      throw new Invalid({
        key: "design.error.listInvalid",
        message: "Koklo's answer is not a list of screens.",
      });
    }
    return {
      draft: parsed.data,
      by: proposerOf(ctx, false),
      depth,
      features,
      notices: outcome.notices.map((key) => ctx.t(key)),
    };
  },
  async run({ ctx, prepared }) {
    const { draft, by, depth, features, notices } = prepared as Prepared;
    // Read again in the write's transaction: someone may have validated the list while Koklo was writing.
    await acceptedSystem(ctx);
    const state = await stateOf(ctx);
    refuseSettled(state);
    const result = screensOfDraft(draft, { depth, features });
    if (!result.ok) {
      throw new Invalid({
        key: "design.error.listInvalid",
        message: `Koklo's list of screens was refused: ${result.reason}.`,
      });
    }
    // The list proposed before goes: its files are removed (the spec's history keeps them), then the new ones written.
    for (const item of [...state.screens]) {
      await ctx.spec.write({
        op: "delete",
        kind: SCREEN_KIND,
        key: item.key,
        baseVersion: item.version,
      });
    }
    for (const item of state.journeys) {
      await ctx.spec.write({
        op: "delete",
        kind: JOURNEY_KIND,
        key: item.key,
        baseVersion: item.version,
      });
    }
    for (const journey of result.journeys) {
      await ctx.spec.write({ op: "create", kind: JOURNEY_KIND, data: data(journey) });
    }
    for (const screen of result.screens) {
      await ctx.spec.write({ op: "create", kind: SCREEN_KIND, data: data(screen) });
    }
    await writeList(ctx, state, {
      state: "proposed",
      proposed: { by, at: new Date().toISOString() },
    });
    return {
      screens: result.screens.length,
      journeys: result.journeys.length,
      notices: [...notices],
    };
  },
  log: ({ output }) => message("design.log.screensProposed", { count: output.screens }),
});

export const addScreen = defineOperation({
  id: "design.addScreen",
  summary:
    'The team adds a screen to the list of screens ("Ajouter un écran", KO-707): its title, one-line purpose, journey and the features it serves. `journey` is an existing journey (P-<slug>); `newJourney` opens a journey with that title instead; neither leaves it in no journey. It takes the next number and is proposed with the others; the list is created (proposed by the person) when there was none. Refused until the design system is accepted, and once the list is validated.',
  permission: "design.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    title: z.string().trim().min(1).max(120),
    purpose: z.string().trim().max(300).default(""),
    journey: z.string().regex(JOURNEY_ID).nullable().optional(),
    newJourney: z.string().trim().min(1).max(120).optional(),
    features: z.array(z.string().regex(FEATURE_ID)).max(50).default([]),
  }),
  output: z.object({ id: z.string(), journey: z.string().nullable() }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const by = personOf(ctx, "Adding a screen");
    await acceptedSystem(ctx);
    const state = await stateOf(ctx);
    refuseSettled(state);
    const title = oneLine(input.title, 120);
    if (!title) {
      throw new Invalid({ key: "design.error.screenTitle", message: "A screen needs a title." });
    }
    const id = nextScreenId(state.screens.map((item) => item.data));
    let journeyId: string | null = null;
    const newTitle = input.newJourney ? oneLine(input.newJourney, 120) : "";
    if (newTitle) {
      const same = state.journeys.find(
        (item) => item.data.title.toLowerCase() === newTitle.toLowerCase(),
      );
      if (same) {
        journeyId = same.data.id;
        await ctx.spec.write({
          op: "update",
          kind: JOURNEY_KIND,
          key: same.key,
          baseVersion: same.version,
          data: data({ ...same.data, screens: [...same.data.screens, id] }),
        });
      } else {
        journeyId = freeJourneyId(newTitle, new Set(state.journeys.map((item) => item.data.id)));
        const position = Math.max(0, ...state.journeys.map((item) => item.data.position)) + 1;
        const journey: Journey = {
          id: journeyId,
          title: newTitle,
          description: "",
          position,
          screens: [id],
        };
        await ctx.spec.write({ op: "create", kind: JOURNEY_KIND, data: data(journey) });
      }
    } else if (input.journey) {
      const journey = state.journeys.find((item) => item.data.id === input.journey);
      if (!journey) {
        throw new NotFound({ key: "design.error.noJourney", message: "No such journey." });
      }
      journeyId = journey.data.id;
      await ctx.spec.write({
        op: "update",
        kind: JOURNEY_KIND,
        key: journey.key,
        baseVersion: journey.version,
        data: data({ ...journey.data, screens: [...journey.data.screens, id] }),
      });
    }
    const screen: Screen = {
      id,
      title,
      purpose: oneLine(input.purpose, 300),
      journey: journeyId,
      features: [...new Set(input.features)],
      states: [],
      data: [],
      notes: {},
      state: "proposed",
    };
    await ctx.spec.write({ op: "create", kind: SCREEN_KIND, data: data(screen) });
    if (!state.list) {
      await writeList(ctx, state, {
        state: "proposed",
        proposed: { by, at: new Date().toISOString() },
      });
    }
    return { id, journey: journeyId };
  },
  log: ({ input }) => message("design.log.screenAdded", { title: input.title }),
});

/** One screen of a list still proposed, with its key and version for a write. */
async function proposedScreen(ctx: OperationContext, screenId: string) {
  const state = await stateOf(ctx);
  refuseSettled(state);
  const item = state.screens.find((screen) => screen.data.id === screenId);
  if (!item) throw new NotFound({ key: "design.error.noScreen", message: "No such screen." });
  return item;
}

const ScreenInput = z.object({
  projectId: z.uuid(),
  screenId: z
    .string()
    .regex(SCREEN_ID)
    .describe("The screen's id (S-nn), as design.screenList gives it."),
});

export const dismissScreen = defineOperation({
  id: "design.dismissScreen",
  summary:
    'The team sets a screen aside from the list ("Écarter", KO-707), with why ("pas de compte en v0.1.0"): it stays in the list, struck through with who set it aside and why, and is counted nowhere; validating the list leaves it unnumbered. design.restoreScreen brings it back. Refused once the list is validated and for a screen already set aside.',
  permission: "design.write",
  effect: "write",
  input: ScreenInput.extend({ reason: z.string().trim().min(1).max(300) }),
  output: z.object({ id: z.string(), title: z.string() }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const by = personOf(ctx, "Setting a screen aside");
    const item = await proposedScreen(ctx, input.screenId);
    if (item.data.dismissed) {
      throw new Conflict({
        key: "design.error.screenDismissed",
        message: "The screen is already set aside.",
      });
    }
    const reason = oneLine(input.reason, 300);
    if (!reason) {
      throw new Invalid({ key: "design.error.reasonEmpty", message: "Say why it is set aside." });
    }
    const screen: Screen = {
      ...item.data,
      dismissed: { by, at: new Date().toISOString(), reason },
    };
    await ctx.spec.write({
      op: "update",
      kind: SCREEN_KIND,
      key: item.key,
      baseVersion: item.version,
      data: data(screen),
    });
    return { id: screen.id, title: screen.title };
  },
  log: ({ output }) => message("design.log.screenDismissed", { title: output.title }),
});

export const restoreScreen = defineOperation({
  id: "design.restoreScreen",
  summary:
    'The team brings back a screen it set aside from the list ("Rétablir", KO-707): it counts again and takes its number back in the list. Refused once the list is validated and for a screen not set aside.',
  permission: "design.write",
  effect: "write",
  input: ScreenInput,
  output: z.object({ id: z.string(), title: z.string() }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const item = await proposedScreen(ctx, input.screenId);
    if (!item.data.dismissed) {
      throw new Conflict({
        key: "design.error.screenNotDismissed",
        message: "The screen is not set aside.",
      });
    }
    const { dismissed: _dismissed, ...screen } = item.data;
    await ctx.spec.write({
      op: "update",
      kind: SCREEN_KIND,
      key: item.key,
      baseVersion: item.version,
      data: data(screen),
    });
    return { id: screen.id, title: screen.title };
  },
  log: ({ output }) => message("design.log.screenRestored", { title: output.title }),
});

export const validateScreenList = defineOperation({
  id: "design.validateScreenList",
  summary:
    'The team validates the list of screens ("Valider la liste", KO-707): the kept screens are numbered S-01 onwards in order (their files renamed, and the journeys with them) and move to "to draw"; the set-aside ones are numbered after them and keep why; the list (design/screens.yaml) moves to accepted, with who validated it and when. The client validates the list with her screens, one by one. Gives the screens kept and the features of the version no screen covers (said before validating, never blocking). Refused with no list, once it is validated, and when no screen is kept.',
  permission: "design.write",
  effect: "write",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({
    screens: z.number().int(),
    /** The ids that changed, old to new. */
    renamed: z.array(z.object({ from: z.string(), to: z.string() })),
    uncovered: z.array(z.string()),
  }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const by = personOf(ctx, "Validating the list of screens");
    const state = await stateOf(ctx);
    if (!state.list) {
      throw new NotFound({ key: "design.error.noList", message: "No list of screens." });
    }
    refuseSettled(state);
    const screens = state.screens.map((item) => item.data);
    const kept = screens.filter((screen) => !screen.dismissed);
    if (kept.length === 0) {
      throw new Invalid({
        key: "design.error.listEmpty",
        message: "Keep at least one screen to validate the list.",
      });
    }
    const next = numberedList(
      screens,
      state.journeys.map((item) => item.data),
    );
    // The screens that change number are removed first, so a new number never meets an old file still there.
    for (const item of state.screens) {
      if (!next.renamed.has(item.data.id)) continue;
      await ctx.spec.write({
        op: "delete",
        kind: SCREEN_KIND,
        key: item.key,
        baseVersion: item.version,
      });
    }
    for (const screen of next.screens) {
      const before = state.screens.find((item) => item.data.id === screen.id);
      const renamedHere = [...next.renamed.values()].includes(screen.id);
      if (before && !next.renamed.has(screen.id) && !renamedHere) {
        if (before.data.state === screen.state) continue;
        await ctx.spec.write({
          op: "update",
          kind: SCREEN_KIND,
          key: before.key,
          baseVersion: before.version,
          data: data(screen),
        });
      } else {
        await ctx.spec.write({ op: "create", kind: SCREEN_KIND, data: data(screen) });
      }
    }
    for (const journey of next.journeys) {
      const before = state.journeys.find((item) => item.data.id === journey.id);
      if (!before || before.data.screens.join() === journey.screens.join()) continue;
      await ctx.spec.write({
        op: "update",
        kind: JOURNEY_KIND,
        key: before.key,
        baseVersion: before.version,
        data: data(journey),
      });
    }
    await writeList(ctx, state, {
      ...state.list.data,
      state: "accepted",
      accepted: { by, at: new Date().toISOString() },
    });
    const listed = await versionFeatures(ctx, input.projectId);
    return {
      screens: kept.length,
      renamed: [...next.renamed].map(([from, to]) => ({ from, to })),
      uncovered: uncoveredFeatures(listed.features, next.screens).map((feature) => feature.id),
    };
  },
  log: ({ output }) => message("design.log.screenListValidated", { count: output.screens }),
});
