import {
  type KitAgent,
  type KitDraftRequest,
  type KitSpecChange,
  NESTED_AGENT,
  type OperationContext,
  runOperation,
  withAgent,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { finCharteSystem, finProposedSystem, finScreenList } from "../src/demo/fin-design.ts";
import {
  freeJourneyId,
  journeySlug,
  listedScreens,
  numberedList,
  SCREENS_SCHEMA,
  type ScreensDraft,
  screensOfDraft,
  screensSourceTexts,
  uncoveredFeatures,
} from "../src/domain/screens.ts";
import type { Screen } from "../src/domain/spec.ts";
import {
  addScreen,
  dismissScreen,
  getScreenList,
  proposeScreens,
  restoreScreen,
  validateScreenList,
} from "../src/operations/screens.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const LEA = "0b1c2d3e-4f50-4617-8899-aabbccddeeff";
const MARIE = "1b1c2d3e-4f50-4617-8899-aabbccddeeff";

const KEYS: Record<string, (data: Record<string, unknown>) => string> = {
  "design.system": () => "system",
  "design.supports": () => "supports",
  "design.screen-list": () => "list",
  "design.screen": (data) => String(data.id),
  "design.journey": (data) => String(data.id),
};

interface Stored {
  kind: string;
  key: string;
  version: number;
  data: Record<string, unknown>;
}

const FEATURES = Array.from({ length: 28 }, (_, i) => ({
  id: `F-${String(i + 1).padStart(3, "0")}`,
  title: `Fonctionnalité ${i + 1}`,
  summary: "",
}));

/** The operations' context over a spec in memory, every kind keyed as its codec keys it. */
function contextOf(
  options: {
    entities?: { kind: string; key: string; data: unknown }[];
    actor?: OperationContext["actor"];
    canWrite?: boolean;
    client?: boolean;
  } = {},
) {
  const store: Stored[] = (options.entities ?? []).map((entity) => ({
    kind: entity.kind,
    key: entity.key,
    version: 1,
    data: JSON.parse(JSON.stringify(entity.data)),
  }));
  const history: KitSpecChange[] = [];
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: options.actor ?? { kind: "person", userId: LEA },
    can: async (permission: string) =>
      permission === "team.members" ? !options.client : options.canWrite !== false,
    t: (key: string) => `t:${key}`,
    people: {
      names: async (ids: string[]) =>
        new Map(ids.flatMap((id) => (id === LEA ? [[id, "Léa Martin"] as const] : []))),
    },
    call: async (operation: string) => {
      if (operation === "functional.list") return { version: "0.1.0", features: FEATURES };
      if (operation === "idea.get") {
        return { pages: [{ id: "besoin", contentMd: "Réserver en ligne.", dismissed: false }] };
      }
      throw new Error("not served");
    },
    spec: {
      list: async (kind: string) =>
        store
          .filter((item) => item.kind === kind)
          .map(({ key, version, data }) => ({ key, version, data })),
      evolutions: async () => [],
      versions: async () => [{ number: "0.1.0", current: true, signed: false }],
      write: async (change: KitSpecChange) => {
        history.push(change);
        if (change.op === "create") {
          const key = (KEYS[change.kind] as (data: Record<string, unknown>) => string)(change.data);
          if (store.some((item) => item.kind === change.kind && item.key === key)) {
            throw new Error(`exists: ${key}`);
          }
          store.push({ kind: change.kind, key, version: 1, data: { ...change.data } });
          return { key, version: 1 };
        }
        const at = store.findIndex((item) => item.kind === change.kind && item.key === change.key);
        const item = store[at] as Stored;
        if (!item || item.version !== change.baseVersion) throw new Error("conflict");
        if (change.op === "delete") {
          store.splice(at, 1);
          return { key: item.key, version: item.version + 1 };
        }
        item.data = { ...change.data };
        item.version += 1;
        return { key: item.key, version: item.version };
      },
    },
    db: { select: async () => [] },
  } as unknown as OperationContext;
  const of = (kind: string) => store.filter((item) => item.kind === kind);
  return { ctx, store, history, of };
}

const charte = () => ({
  kind: "design.system",
  key: "system",
  data: finCharteSystem(MARIE, LEA, LEA),
});

/** Board FinDesignListe's Design: the validated charte and Koklo's 15 screens, Compte cliente set aside by Léa. */
function boardList() {
  const { list, screens, journeys } = finScreenList(LEA);
  return [
    charte(),
    { kind: "design.screen-list", key: "list", data: list },
    ...screens.map((screen) => ({ kind: "design.screen", key: screen.id, data: screen })),
    ...journeys.map((journey) => ({ kind: "design.journey", key: journey.id, data: journey })),
  ];
}

/** What the fake model answers: three journeys, four screens, one feature out of the version. */
const DRAFT: ScreensDraft = {
  journeys: [
    { title: "Réserver", description: "De l’accueil à la confirmation." },
    { title: "Espace du salon", description: "Ce que voit l’équipe." },
    { title: "Jamais utilisé", description: "" },
  ],
  screens: [
    { title: "Accueil du salon", purpose: "Le salon.", journey: "Réserver", features: ["F-001"] },
    {
      title: "Choix du créneau",
      purpose: "La semaine,\nles heures libres.",
      journey: "réserver",
      features: ["F-004", "f-005", "F-999", "F-004"],
    },
    { title: "Agenda du jour", purpose: "", journey: "Espace du salon", features: ["F-023"] },
    { title: "Après", purpose: "", journey: "Après la réservation", features: [] },
  ],
};

function fakeKoklo(answer: unknown = DRAFT) {
  const asked: KitDraftRequest[] = [];
  const agent: KitAgent = {
    propose: () => Promise.reject(new Error("not a proposal")),
    draft: async (request) => {
      asked.push(request);
      if (answer instanceof Error) throw answer;
      return {
        status: "draft",
        output: answer as Record<string, unknown>,
        depth: "essential",
        notices: [],
      };
    },
  };
  return { agent, asked };
}

async function perform(
  operation: typeof proposeScreens,
  input: Record<string, unknown>,
  ctx: OperationContext,
) {
  const parsed = operation.input.parse(input);
  const prepared = await operation.prepare?.({ input: parsed as never, ctx });
  return operation.output.parse(await operation.run({ input: parsed as never, ctx, prepared }));
}

describe("design.proposeScreens (KO-707)", () => {
  it("writes Koklo's screens, numbered, grouped into journeys, from the features and the accepted system", async () => {
    const { ctx, of, history } = contextOf({ entities: [charte()] });
    const { agent, asked } = fakeKoklo();
    const out = await perform(proposeScreens, { projectId: PROJECT }, withAgent(ctx, agent));
    expect(out).toEqual({ screens: 4, journeys: 3, notices: [] });
    const screens = of("design.screen").map((item) => item.data as unknown as Screen);
    expect(
      screens.map((screen) => [screen.id, screen.title, screen.journey, screen.state]),
    ).toEqual([
      ["S-01", "Accueil du salon", "P-reserver", "proposed"],
      ["S-02", "Choix du créneau", "P-reserver", "proposed"],
      ["S-03", "Agenda du jour", "P-espace-du-salon", "proposed"],
      ["S-04", "Après", "P-apres-la-reservation", "proposed"],
    ]);
    // On one line, the version's features only, each once.
    expect(screens[1]).toMatchObject({
      purpose: "La semaine, les heures libres.",
      features: ["F-004", "F-005"],
    });
    // The journey no screen uses is dropped; the one a screen names opens.
    expect(
      of("design.journey").map((item) => [item.key, item.data.position, item.data.screens]),
    ).toEqual([
      ["P-reserver", 1, ["S-01", "S-02"]],
      ["P-espace-du-salon", 2, ["S-03"]],
      ["P-apres-la-reservation", 3, ["S-04"]],
    ]);
    expect(of("design.screen-list")[0]?.data).toMatchObject({
      state: "proposed",
      proposed: { by: "koklo" },
    });
    expect(history.every((change) => change.op === "create")).toBe(true);
    expect(asked[0]).toMatchObject({
      module: "design",
      depth: "essential",
      schema: SCREENS_SCHEMA,
    });
    expect(asked[0]?.sources?.[0]).toContain("The 28 features of version 0.1.0");
    expect(asked[0]?.sources?.some((text) => text.includes("Bouton principal"))).toBe(true);
    expect(asked[0]?.replaces).toBeUndefined();
    expect(proposeScreens.log?.({ input: {} as never, output: out })).toEqual({
      key: "design.log.screensProposed",
      params: { count: 4 },
    });
  });

  it("replaces a proposed list, which stays in the spec's history, and tells Koklo what was set aside", async () => {
    const { ctx, of, history } = contextOf({ entities: boardList() });
    const { agent, asked } = fakeKoklo();
    await perform(
      proposeScreens,
      { projectId: PROJECT, direction: "moins d’écrans" },
      withAgent(ctx, agent),
    );
    expect(asked[0]?.request).toBe("moins d’écrans");
    expect(asked[0]?.replaces).toContain(
      "Compte cliente (Réserver; no feature) — set aside by the team: pas de compte en v0.1.0.",
    );
    expect(of("design.screen")).toHaveLength(4);
    expect(of("design.journey").map((item) => item.key)).toEqual([
      "P-reserver",
      "P-espace-du-salon",
      "P-apres-la-reservation",
    ]);
    // The 15 screens and 3 journeys removed through writeEntity, then the new ones written.
    expect(history.filter((change) => change.op === "delete")).toHaveLength(18);
    expect(of("design.screen-list")[0]?.version).toBe(2);
  });

  it("waits for the accepted system, keeps a validated list, and fails without writing", async () => {
    const proposed = contextOf({
      entities: [{ kind: "design.system", key: "system", data: finProposedSystem() }],
    });
    await expect(
      perform(proposeScreens, { projectId: PROJECT }, withAgent(proposed.ctx, fakeKoklo().agent)),
    ).rejects.toMatchObject({ messageKey: "design.error.systemNotAccepted" });
    const validated = contextOf({
      entities: boardList().map((entity) =>
        entity.kind === "design.screen-list"
          ? {
              ...entity,
              data: { state: "accepted", accepted: { by: LEA, at: "2027-02-04T10:00:00Z" } },
            }
          : entity,
      ),
    });
    await expect(
      perform(proposeScreens, { projectId: PROJECT }, withAgent(validated.ctx, fakeKoklo().agent)),
    ).rejects.toMatchObject({ messageKey: "design.error.listValidated" });
    const { ctx, history } = contextOf({ entities: boardList() });
    await expect(perform(proposeScreens, { projectId: PROJECT }, ctx)).rejects.toMatchObject({
      messageKey: "kit.error.agentUnavailable",
    });
    await expect(
      perform(
        proposeScreens,
        { projectId: PROJECT },
        withAgent(ctx, fakeKoklo({ screens: "x" }).agent),
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.listInvalid" });
    await expect(
      perform(
        proposeScreens,
        { projectId: PROJECT },
        withAgent(ctx, fakeKoklo({ screens: [] }).agent),
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.listInvalid" });
    await expect(
      perform(
        proposeScreens,
        { projectId: PROJECT },
        withAgent(ctx, fakeKoklo(new Error("down")).agent),
      ),
    ).rejects.toThrow("down");
    expect(history).toEqual([]);
  });

  it("takes the list Koklo writes in its conversation, without nesting a model run", async () => {
    const actor = { kind: "agent", userId: LEA, agentId: "koklo" } as const;
    const { ctx, of } = contextOf({ entities: [charte()], actor });
    await expect(
      perform(proposeScreens, { projectId: PROJECT }, withAgent(ctx, NESTED_AGENT)),
    ).rejects.toMatchObject({ messageKey: "kit.error.agentNested" });
    const out = await perform(
      proposeScreens,
      {
        projectId: PROJECT,
        list: {
          ...DRAFT,
          screens: DRAFT.screens.map((screen) => ({
            ...screen,
            features: screen.features?.map((id) => id.toUpperCase()),
          })),
        },
      },
      withAgent(ctx, NESTED_AGENT),
    );
    expect(out.screens).toBe(4);
    expect(of("design.screen-list")[0]?.data.proposed).toMatchObject({ by: "koklo" });
  });
});

describe("the list's screens, set aside, restored, added (KO-707)", () => {
  it("reads board FinDesignListe: 15 screens in 3 journeys, Compte cliente struck through by Léa, the next numbered S-08", async () => {
    const { ctx } = contextOf({ entities: boardList() });
    const read = await runOperation(getScreenList, { projectId: PROJECT }, ctx);
    expect(read.systemReady).toBe(true);
    expect(read.list).toMatchObject({ state: "proposed", proposed: { by: "koklo", name: null } });
    expect(read.rows).toHaveLength(15);
    expect(read.rows.slice(6, 9).map((row) => [row.id, row.number, row.title])).toEqual([
      ["S-07", "S-07", "Confirmation"],
      ["S-08", null, "Compte cliente"],
      ["S-09", "S-08", "Votre rendez-vous"],
    ]);
    expect(read.rows[7]?.dismissed).toMatchObject({
      name: "Léa Martin",
      reason: "pas de compte en v0.1.0.",
    });
    expect(read.rows[0]?.journey).toEqual({ id: "P-resa", title: "Réserver" });
    expect(read.journeys.map((journey) => journey.count)).toEqual([7, 2, 5]);
    expect(read.features).toHaveLength(28);
    expect(read.uncovered.map((feature) => feature.id)).toEqual([
      "F-013",
      "F-017",
      "F-018",
      "F-019",
      "F-022",
    ]);
  });

  it("sets a screen aside with why, then restores it, through writeEntity", async () => {
    const { ctx, of } = contextOf({ entities: boardList() });
    const out = await runOperation(
      dismissScreen,
      { projectId: PROJECT, screenId: "S-03", reason: "  Pas utile\npour v0.1.0 " },
      ctx,
    );
    expect(out).toEqual({ id: "S-03", title: "Détail d’une prestation" });
    const stored = () => of("design.screen").find((item) => item.key === "S-03")?.data;
    expect(stored()?.dismissed).toMatchObject({ by: LEA, reason: "Pas utile pour v0.1.0" });
    await expect(
      runOperation(dismissScreen, { projectId: PROJECT, screenId: "S-03", reason: "encore" }, ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.screenDismissed" });
    await runOperation(restoreScreen, { projectId: PROJECT, screenId: "S-03" }, ctx);
    expect(stored()?.dismissed).toBeUndefined();
    await expect(
      runOperation(restoreScreen, { projectId: PROJECT, screenId: "S-03" }, ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.screenNotDismissed" });
    await expect(
      runOperation(restoreScreen, { projectId: PROJECT, screenId: "S-99" }, ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.noScreen" });
    expect(
      dismissScreen.log?.({ input: {} as never, output: { id: "S-03", title: "Détail" } }),
    ).toEqual({ key: "design.log.screenDismissed", params: { title: "Détail" } });
  });

  it("adds a screen with the next number, to a journey, a new one or none", async () => {
    const { ctx, of } = contextOf({ entities: boardList() });
    const first = await runOperation(
      addScreen,
      {
        projectId: PROJECT,
        title: "Réserver pour une proche",
        purpose: "Pour un enfant.",
        journey: "P-resa",
        features: ["F-013"],
      },
      ctx,
    );
    expect(first).toEqual({ id: "S-16", journey: "P-resa" });
    expect(of("design.journey").find((item) => item.key === "P-resa")?.data.screens).toContain(
      "S-16",
    );
    const second = await runOperation(
      addScreen,
      { projectId: PROJECT, title: "Avis", newJourney: "Après la visite" },
      ctx,
    );
    expect(second).toEqual({ id: "S-17", journey: "P-apres-la-visite" });
    expect(
      of("design.journey").find((item) => item.key === "P-apres-la-visite")?.data,
    ).toMatchObject({
      title: "Après la visite",
      position: 4,
      screens: ["S-17"],
    });
    const none = await runOperation(
      addScreen,
      { projectId: PROJECT, title: "Aide", journey: null },
      ctx,
    );
    expect(none).toEqual({ id: "S-18", journey: null });
    await expect(
      runOperation(addScreen, { projectId: PROJECT, title: "X", journey: "P-nulle-part" }, ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.noJourney" });
    const read = await runOperation(getScreenList, { projectId: PROJECT }, ctx);
    expect(read.uncovered.map((feature) => feature.id)).not.toContain("F-013");
  });

  it("creates the list when the first screen is added by hand, once the system is accepted", async () => {
    const { ctx, of } = contextOf({ entities: [charte()] });
    await runOperation(addScreen, { projectId: PROJECT, title: "Accueil" }, ctx);
    expect(of("design.screen-list")[0]?.data).toMatchObject({
      state: "proposed",
      proposed: { by: LEA },
    });
    const early = contextOf({
      entities: [{ kind: "design.system", key: "system", data: finProposedSystem() }],
    });
    await expect(
      runOperation(addScreen, { projectId: PROJECT, title: "Accueil" }, early.ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.systemNotAccepted" });
  });
});

describe("design.validateScreenList (KO-707)", () => {
  it("numbers the kept screens, to draw, the set-aside one after them, and the list validated by the team", async () => {
    const { ctx, of } = contextOf({ entities: boardList() });
    const out = await runOperation(validateScreenList, { projectId: PROJECT }, ctx);
    expect(out.screens).toBe(14);
    expect(out.renamed[0]).toEqual({ from: "S-09", to: "S-08" });
    expect(out.renamed.at(-1)).toEqual({ from: "S-08", to: "S-15" });
    expect(out.uncovered).toEqual(["F-013", "F-017", "F-018", "F-019", "F-022"]);
    const screens = of("design.screen")
      .map((item) => item.data as unknown as Screen)
      .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
    // The 14 kept are board FinDesign's, under its numbers.
    expect(screens.map((screen) => [screen.id, screen.title, screen.state]).slice(7, 15)).toEqual([
      ["S-08", "Votre rendez-vous", "to_draw"],
      ["S-09", "Connexion de l’équipe", "to_draw"],
      ["S-10", "Agenda du jour", "to_draw"],
      ["S-11", "Bloquer un créneau", "to_draw"],
      ["S-12", "Accès des employées", "to_draw"],
      ["S-13", "Impression de la semaine", "to_draw"],
      ["S-14", "E-mails et SMS", "to_draw"],
      ["S-15", "Compte cliente", "proposed"],
    ]);
    expect(of("design.screen").every((item) => item.key === item.data.id)).toBe(true);
    expect(of("design.journey").map((item) => [item.key, item.data.screens])).toEqual([
      ["P-resa", ["S-01", "S-02", "S-03", "S-04", "S-05", "S-06", "S-07", "S-15"]],
      ["P-apres", ["S-08", "S-14"]],
      ["P-salon", ["S-09", "S-10", "S-11", "S-12", "S-13"]],
    ]);
    expect(of("design.screen-list")[0]?.data).toMatchObject({
      state: "accepted",
      accepted: { by: LEA },
      proposed: { by: "koklo" },
    });
    const read = await runOperation(getScreenList, { projectId: PROJECT }, ctx);
    expect(read.rows.map((row) => row.number).slice(13)).toEqual(["S-14", null]);
    // Validated: nothing more is proposed, trimmed or added here.
    await expect(
      runOperation(validateScreenList, { projectId: PROJECT }, ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.listValidated" });
    await expect(
      runOperation(dismissScreen, { projectId: PROJECT, screenId: "S-01", reason: "x" }, ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.listValidated" });
    await expect(
      runOperation(addScreen, { projectId: PROJECT, title: "Aide" }, ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.listValidated" });
    expect(validateScreenList.log?.({ input: {} as never, output: out })).toEqual({
      key: "design.log.screenListValidated",
      params: { count: 14 },
    });
  });

  it("refuses with no list and with every screen set aside", async () => {
    await expect(
      runOperation(
        validateScreenList,
        { projectId: PROJECT },
        contextOf({ entities: [charte()] }).ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.noList" });
    const allAside = boardList().map((entity) =>
      entity.kind === "design.screen"
        ? {
            ...entity,
            data: {
              ...(entity.data as Screen),
              dismissed: { by: LEA, at: "2027-02-04T10:00:00Z", reason: "non" },
            },
          }
        : entity,
    );
    await expect(
      runOperation(
        validateScreenList,
        { projectId: PROJECT },
        contextOf({ entities: allAside }).ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.listEmpty" });
  });

  it("is the team's: the client side reads none of it and writes nothing", async () => {
    const { ctx } = contextOf({ entities: boardList(), client: true });
    await expect(runOperation(getScreenList, { projectId: PROJECT }, ctx)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      runOperation(validateScreenList, { projectId: PROJECT }, ctx),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("the rules of a list of screens (KO-707)", () => {
  it("cuts what L'essentiel does not keep, in code, and numbers in order", () => {
    const many: ScreensDraft = {
      journeys: Array.from({ length: 9 }, (_, i) => ({ title: `Parcours ${i}` })),
      screens: Array.from({ length: 40 }, (_, i) => ({
        title: `Écran ${i}`,
        journey: `Parcours ${i % 9}`,
        features: FEATURES.slice(0, 12).map((feature) => feature.id),
      })),
    };
    const ids = FEATURES.map((feature) => feature.id);
    const essential = screensOfDraft(many, { depth: "essential", features: ids });
    if (!essential.ok) throw new Error(essential.reason);
    expect([essential.screens.length, essential.journeys.length]).toEqual([24, 6]);
    expect(essential.screens[0]?.features).toHaveLength(8);
    expect(essential.screens.at(-1)?.id).toBe("S-24");
    // A screen of a journey beyond the limit is kept, in no journey.
    expect(essential.screens.find((screen) => screen.title === "Écran 7")?.journey).toBeNull();
    const complete = screensOfDraft(many, { depth: "complete", features: ids });
    if (!complete.ok) throw new Error(complete.reason);
    expect([complete.screens.length, complete.journeys.length]).toEqual([40, 9]);
    expect(
      screensOfDraft({ screens: [{ title: "  " }] }, { depth: "essential", features: [] }),
    ).toEqual({
      ok: false,
      reason: "a list of screens needs one screen",
    });
  });

  it("names journeys after their titles, once each", () => {
    expect(journeySlug("Après la réservation")).toBe("apres-la-reservation");
    expect(journeySlug("¿¿")).toBe("parcours");
    expect(freeJourneyId("Réserver", new Set(["P-reserver", "P-reserver-2"]))).toBe("P-reserver-3");
  });

  it("numbers before validating as validating will, and says which features no screen covers", () => {
    const screen = (id: string, features: string[], aside = false): Screen => ({
      id,
      title: id,
      purpose: "",
      journey: null,
      features,
      states: [],
      data: [],
      notes: {},
      state: "proposed",
      ...(aside ? { dismissed: { by: LEA, at: "2027-02-04T10:00:00Z", reason: "non" } } : {}),
    });
    const screens = [
      screen("S-10", ["F-003"]),
      screen("S-02", ["F-001"], true),
      screen("S-01", ["F-002"]),
    ];
    expect(listedScreens(screens, false).map((item) => [item.screen.id, item.number])).toEqual([
      ["S-01", "S-01"],
      ["S-02", null],
      ["S-10", "S-02"],
    ]);
    const next = numberedList(screens, [
      { id: "P-a", title: "A", description: "", position: 1, screens: ["S-10", "S-02"] },
    ]);
    expect(next.screens.map((item) => [item.id, item.title])).toEqual([
      ["S-01", "S-01"],
      ["S-02", "S-10"],
      ["S-03", "S-02"],
    ]);
    expect(next.journeys[0]?.screens).toEqual(["S-02", "S-03"]);
    expect(uncoveredFeatures(FEATURES.slice(0, 3), screens).map((feature) => feature.id)).toEqual([
      "F-001",
    ]);
    expect(
      screensSourceTexts({ pages: [], version: null, features: [], system: null, supports: [] }),
    ).toEqual(["No feature is written for the product yet."]);
  });
});
