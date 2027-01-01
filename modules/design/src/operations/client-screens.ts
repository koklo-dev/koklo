import { defineOperation, z } from "@koklo/kit";
import {
  CLIENT_SCREEN_STATES,
  clientJourneysOf,
  screensSharedWithClient,
} from "../domain/client.ts";
import {
  JOURNEY_KIND,
  type Journey,
  orderedSupports,
  SCREEN_LIST_KIND,
  type Screen,
  type Steps,
  SUPPORT_IDS,
  SUPPORTS_KIND,
  type Support,
} from "../domain/spec.ts";
import { screensOfVersion } from "../domain/versions.ts";
import { defaultVersionOf, storedEvolutions, storedScreens, versionLines } from "./planned.ts";

const ClientScreenOut = z.object({
  id: z.string(),
  title: z.string(),
  purpose: z.string(),
  state: z.enum(CLIENT_SCREEN_STATES),
});

const hidden = {
  shared: false,
  version: null,
  counts: { total: 0, validated: 0, toValidate: 0 },
  validatesOn: [],
  canValidate: false,
  next: null,
  journeys: [],
};

export const clientScreens = defineOperation({
  id: "design.clientScreens",
  summary:
    'What the client reads of her screens (KO-710, "Les écrans" in "Votre projet", section "À quoi il ressemble", board FinMarieEcrans), once the team validated the list of screens: the screens of the version she follows (else the current one), by journey in their order, each with its title, its one-line purpose and where it stands for her (validated, to_validate: it waits for her opinion, not_ready: not drawn or not sent to her yet); how many there are, validated and waiting for her, and the first one waiting (`next`, in the order of the journeys: the "waiting for your opinion" card of her desktop opens it); the supports she validates every screen on (phone, desktop, tablet); and whether the caller may validate screens (`canValidate`: the client side, with design.validate; a screen waiting for her opens on its mockup, mockups.clientScreen, where she validates it, mockups.validate, or asks for a change, mockups.requestChange). Screens set aside from the list, features, versions of the team, notes and states to code are never given. Empty (shared false) while the team has not validated the list.',
  permission: "design.read",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({
    /** The team validated the list of screens: the section shows. */
    shared: z.boolean(),
    /** The version whose screens these are (`0.1.0`); null for a project without versions. */
    version: z.string().nullable(),
    counts: z.object({
      total: z.number().int(),
      validated: z.number().int(),
      /** Waiting for her opinion. */
      toValidate: z.number().int(),
    }),
    /** The supports she validates each screen on, first first (`sur téléphone et sur ordinateur`). */
    validatesOn: z.array(z.enum(SUPPORT_IDS)),
    /** The caller holds `design.validate`: the client side, who validates each screen (KO-808). */
    canValidate: z.boolean(),
    /** The first screen waiting for her opinion, in the journeys' order; null when none waits. */
    next: z.object({ id: z.string(), title: z.string() }).nullable(),
    journeys: z.array(
      z.object({
        /** Null for the screens of no journey, last. */
        id: z.string().nullable(),
        title: z.string(),
        screens: z.array(ClientScreenOut),
      }),
    ),
  }),
  async run({ ctx }) {
    const [list] = await ctx.spec.list(SCREEN_LIST_KIND);
    if (!screensSharedWithClient(list?.data as Steps | undefined)) return hidden;
    const [stored, journeys, supports, versions] = await Promise.all([
      storedScreens(ctx),
      ctx.spec.list(JOURNEY_KIND),
      ctx.spec.list(SUPPORTS_KIND),
      versionLines(ctx),
    ]);
    // The screens of the version her desktop follows, as the team's overview counts them (KO-708).
    const version = defaultVersionOf(versions);
    const screens: Screen[] =
      version === null
        ? stored
        : screensOfVersion(stored, await storedEvolutions(ctx, versions), versions, version).map(
            (row) => row.screen,
          );
    const groups = clientJourneysOf(
      journeys.map((item) => item.data as unknown as Journey),
      screens,
    );
    const all = groups.flatMap((group) => group.screens);
    const waiting = all.find((screen) => screen.state === "to_validate");
    const kept = (supports[0]?.data as { supports?: Support[] } | undefined)?.supports ?? [];
    return {
      shared: true,
      version,
      counts: {
        total: all.length,
        validated: all.filter((screen) => screen.state === "validated").length,
        toValidate: all.filter((screen) => screen.state === "to_validate").length,
      },
      validatesOn: orderedSupports(kept)
        .filter((support) => support.clientValidates && support.priority !== "excluded")
        .map((support) => support.id),
      canValidate: await ctx.can("design.validate"),
      next: waiting ? { id: waiting.id, title: waiting.title } : null,
      journeys: groups.map((group) => ({
        id: group.id,
        title: group.title,
        screens: group.screens.map((screen) => ({ ...screen })),
      })),
    };
  },
});
