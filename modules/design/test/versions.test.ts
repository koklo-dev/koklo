import {
  type KitSpecChange,
  type KitSpecVersion,
  type OperationContext,
  runOperation,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import {
  finDesignVersionEntities,
  finEmailsChange,
  finLoyaltyScreen,
} from "../src/demo/fin-design.ts";
import type { Screen } from "../src/domain/spec.ts";
import {
  contentOfVersion,
  diffScreens,
  type PlannedScreen,
  screenAt,
  screensOfVersion,
  type VersionLine,
} from "../src/domain/versions.ts";
import { listScreens, overview } from "../src/operations/read.ts";
import { diffVersions, updateScreen } from "../src/operations/versions.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const MARIE = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";

interface Stored {
  kind: string;
  key: string;
  version: number;
  data: Record<string, unknown>;
  plannedFor?: string | null;
}

interface StoredEvolution {
  key: string;
  version: string;
  data: Record<string, unknown>;
  revision: number;
}

/** v0.1.0 being framed, v0.2.0 opened (board FinDesignEcrans); `signed`: v0.1.0 signed and v0.3.0 opened (FinDesignV2). */
function versionsOf(signed: boolean): KitSpecVersion[] {
  return signed
    ? [
        { number: "0.1.0", current: false, signed: true },
        { number: "0.2.0", current: true, signed: false },
        { number: "0.3.0", current: false, signed: false },
      ]
    : [
        { number: "0.1.0", current: true, signed: false },
        { number: "0.2.0", current: false, signed: false },
      ];
}

/** The operations' context over a planned spec in memory: screens with `planned_for`, evolutions, versions. */
function contextOf(
  options: {
    signed?: boolean;
    followed?: string;
    evolutions?: boolean;
    call?: (operation: string, input: unknown) => Promise<unknown>;
  } = {},
) {
  const store: Stored[] = finDesignVersionEntities(MARIE, { built: options.signed }).map(
    (entity) => ({
      kind: entity.kind,
      key: entity.key,
      version: 1,
      data: JSON.parse(JSON.stringify(entity.data)),
      ...(entity.plannedFor === undefined ? {} : { plannedFor: entity.plannedFor }),
    }),
  );
  const evolutions: StoredEvolution[] = options.evolutions
    ? [
        {
          key: "S-14",
          version: "0.2.0",
          data: finEmailsChange(MARIE) as unknown as Record<string, unknown>,
          revision: 1,
        },
      ]
    : [];
  const writes: KitSpecChange[] = [];
  const versions = versionsOf(options.signed ?? false).map((version) => ({
    ...version,
    followed: version.number === (options.followed ?? "0.1.0"),
  }));
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: "awa" },
    can: async () => true,
    people: { names: async () => new Map([[MARIE, "Marie Lefèvre"]]) },
    // The Mockups module (KO-810), off unless a test answers for it.
    call:
      options.call ??
      (async (operation: string) => {
        throw new Error(`${operation} is off`);
      }),
    spec: {
      list: async (kind: string) =>
        store
          .filter((item) => item.kind === kind)
          .map(({ key, version, data, plannedFor }) => ({
            key,
            version,
            data,
            ...(plannedFor === undefined ? {} : { plannedFor }),
          })),
      versions: async () => versions,
      evolutions: async () => evolutions,
      snapshot: async () => [],
      write: async (change: KitSpecChange) => {
        writes.push(change);
        if (change.op !== "update") throw new Error("not here");
        if (change.evolution) {
          const held = evolutions.find(
            (item) => item.key === change.key && item.version === change.evolution,
          );
          if ((held?.revision ?? 0) !== change.baseVersion) throw new Error("conflict");
          if (held) {
            held.data = { ...change.data };
            held.revision += 1;
          } else {
            evolutions.push({
              key: change.key,
              version: change.evolution,
              data: { ...change.data },
              revision: 1,
            });
          }
          return { key: change.key, version: (held?.revision ?? 0) + 1 };
        }
        const item = store.find((entry) => entry.kind === change.kind && entry.key === change.key);
        if (!item || item.version !== change.baseVersion) throw new Error("conflict");
        item.data = { ...change.data };
        item.version += 1;
        if (change.plannedFor !== undefined) item.plannedFor = change.plannedFor;
        return { key: item.key, version: item.version };
      },
    },
    db: { select: async () => [], unscoped: () => ({ select: async () => [] }) },
  } as unknown as OperationContext;
  return { ctx, store, evolutions, writes };
}

const LINES: VersionLine[] = [
  { number: "0.1.0", signed: true, current: false },
  { number: "0.2.0", signed: false, current: true },
  { number: "0.3.0", signed: false, current: false },
];

const screen = (id: string, plannedFor: string | null, extra: Partial<Screen> = {}) =>
  ({
    id,
    title: `Écran ${id}`,
    purpose: "",
    journey: "P-apres",
    features: ["F-001"],
    states: [],
    data: [],
    notes: {},
    state: "to_draw",
    plannedFor,
    version: 1,
    ...extra,
  }) as PlannedScreen;

describe("the screens by version (KO-708, pure)", () => {
  it("resolves a screen at a version: the change of the highest version not above it, its journey kept", () => {
    const base = screen("S-14", "0.1.0");
    const evolutions = [
      { id: "S-14", at: "0.2.0", data: { ...base, title: "v2", journey: "P-other" }, revision: 3 },
      { id: "S-14", at: "0.3.0", data: { ...base, title: "v3" }, revision: 1 },
    ];
    expect(screenAt(base, evolutions, LINES, "0.1.0").screen.title).toBe("Écran S-14");
    const two = screenAt(base, evolutions, LINES, "0.2.0");
    expect([two.screen.title, two.screen.journey, two.evolvedIn, two.revision]).toEqual([
      "v2",
      "P-apres",
      "0.2.0",
      3,
    ]);
    expect(screenAt(base, evolutions, LINES, "0.3.0").screen.title).toBe("v3");
  });

  it("lists the screens a version touches: planned for it (new after the first), changed in it", () => {
    const screens = [
      screen("S-01", "0.1.0"),
      screen("S-14", "0.1.0"),
      screen("S-15", "0.2.0"),
      screen("S-16", null),
      screen("S-17", "0.2.0", { dismissed: { by: "lea", at: "x", reason: "non" } }),
    ];
    const evolutions = [
      {
        id: "S-14",
        at: "0.2.0",
        data: { ...screen("S-14", "0.1.0"), title: "E-mails" },
        revision: 1,
      },
    ];
    const at = (picked: string) =>
      screensOfVersion(screens, evolutions, LINES, picked).map((row) => [
        row.screen.id,
        row.change,
        row.screen.title,
      ]);
    expect(at("0.1.0")).toEqual([
      ["S-01", null, "Écran S-01"],
      ["S-14", null, "Écran S-14"],
    ]);
    expect(at("0.2.0")).toEqual([
      ["S-14", "modified", "E-mails"],
      ["S-15", "new", "Écran S-15"],
    ]);
    expect(at("0.3.0")).toEqual([]);
    const all = screensOfVersion(screens, evolutions, LINES, "all");
    expect(all.map((row) => [row.screen.id, row.changedIn])).toEqual([
      ["S-01", []],
      ["S-14", ["0.2.0"]],
      ["S-15", []],
      ["S-16", []],
    ]);
    expect(contentOfVersion(screens, evolutions, LINES, "0.2.0").map((item) => item.id)).toEqual([
      "S-01",
      "S-14",
      "S-15",
    ]);
  });

  it("diffs two versions' screens: new, modified with what changed, removed", () => {
    const before = [screen("S-01", "0.1.0"), screen("S-02", "0.1.0"), screen("S-03", "0.1.0")];
    const after = [
      screen("S-01", "0.1.0"),
      screen("S-02", "0.1.0", { features: ["F-001", "F-029"], data: ["Points"] }),
      screen("S-15", "0.2.0", { features: ["F-029"] }),
    ];
    const changes = diffScreens(before, after, {
      journeyTitle: () => "Après la réservation",
      journeyRank: () => 0,
      open: (id, side) => ({ app: "design", path: `/screen/${id}?${side}` }),
    });
    expect(changes.map((change) => [change.id, change.change, change.what])).toEqual([
      ["S-02", "modified", { unit: "feature", changed: 1, of: 2, fields: ["data"] }],
      ["S-03", "retired", { unit: "feature", changed: 1, of: 1, fields: [] }],
      ["S-15", "new", { unit: "feature", changed: 1, of: 1, fields: [] }],
    ]);
    expect(changes[0]?.after).toEqual([
      { id: "F-001", text: "F-001", mark: "same" },
      { id: "F-029", text: "F-029", mark: "added" },
      { id: "data-1", text: "Points", mark: "added" },
    ]);
    expect(changes[0]?.part).toEqual({ id: "P-apres", title: "Après la réservation" });
  });
});

describe("design.screens with versionId (KO-708)", () => {
  it("gives board FinDesignEcrans: v0.1.0's 14 screens in 3 journeys, with their counts", async () => {
    const { ctx } = contextOf();
    const read = await runOperation(listScreens, { projectId: PROJECT, versionId: "0.1.0" }, ctx);
    expect(read.screens).toHaveLength(14);
    expect(read.version).toBe("0.1.0");
    expect(read.versions.map((version) => version.number)).toEqual(["0.1.0", "0.2.0"]);
    expect(
      read.journeys.map((journey) => [
        journey.title,
        journey.count,
        journey.validated,
        journey.started,
      ]),
    ).toEqual([
      ["Réserver", 7, 3, true],
      ["Après la réservation", 2, 0, false],
      ["Espace du salon", 5, 0, false],
    ]);
  });

  it("gives board FinDesignV2: in v0.2.0, S-14 modified and S-15 new, nothing else", async () => {
    const { ctx } = contextOf({ signed: true, evolutions: true });
    const read = await runOperation(
      listScreens,
      { projectId: PROJECT, versionId: "v0.2.0", journey: "P-apres" },
      ctx,
    );
    expect(read.screens.map((item) => [item.id, item.change, item.state, item.revision])).toEqual([
      ["S-14", "modified", "validated", 1],
      ["S-15", "new", "to_draw", 0],
    ]);
    expect(read.journeys.filter((journey) => journey.count > 0).map((j) => j.id)).toEqual([
      "P-apres",
    ]);
    const all = await runOperation(listScreens, { projectId: PROJECT }, ctx);
    expect(all.screens.find((item) => item.id === "S-14")?.changedIn).toEqual(["0.2.0"]);
    expect(all.screens).toHaveLength(15);
  });

  it("reads a signed version as the client signed it, from its snapshot (KO-902)", async () => {
    const { ctx } = contextOf({ signed: true });
    const signed = await runOperation(listScreens, { projectId: PROJECT, versionId: "0.1.0" }, ctx);
    const first = signed.screens[0];
    expect(first).toBeDefined();
    // Before snapshots existed, the working copy.
    expect(signed.screens.map((item) => item.title)).not.toContain("Signé");
    const snapshot = [{ key: first!.id, data: { ...first, title: "Signé", features: ["F-001"] } }];
    (ctx.spec as unknown as { snapshot: () => Promise<unknown> }).snapshot = async () => snapshot;
    const read = await runOperation(listScreens, { projectId: PROJECT, versionId: "0.1.0" }, ctx);
    expect(read.screens[0]).toMatchObject({
      id: first!.id,
      title: "Signé",
      features: ["F-001"],
      plannedFor: first!.plannedFor,
      version: first!.version,
    });
    expect(read.screens.slice(1)).toEqual(signed.screens.slice(1));
    // An unsigned version keeps its working copy.
    const next = await runOperation(listScreens, { projectId: PROJECT, versionId: "0.2.0" }, ctx);
    expect(next.screens.map((item) => item.title)).not.toContain("Signé");
  });

  it("refuses a version the project does not have", async () => {
    const { ctx } = contextOf();
    await expect(
      runOperation(listScreens, { projectId: PROJECT, versionId: "0.9.0" }, ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.noVersion" });
  });

  it("counts the overview's screens for the version the desktop follows", async () => {
    expect((await runOperation(overview, { projectId: PROJECT }, contextOf().ctx)).screens).toEqual(
      { total: 14, validated: 3, withClient: 1, toReview: 1 },
    );
    const next = await runOperation(
      overview,
      { projectId: PROJECT },
      contextOf({ followed: "0.2.0" }).ctx,
    );
    expect(next.screens.total).toBe(1);
    expect(next.journeys.find((journey) => journey.id === "P-apres")?.count).toBe(1);
  });
});

describe("design.updateScreen (KO-708)", () => {
  it("changes a screen of an open version in place, and moves it to another version", async () => {
    const { ctx, store, writes } = contextOf();
    const out = await runOperation(
      updateScreen,
      { projectId: PROJECT, screenId: "S-05", baseVersion: 1, purpose: "Nom et téléphone." },
      ctx,
    );
    expect(out).toMatchObject({ changed: true, versionId: null });
    expect(out.screen).toMatchObject({ purpose: "Nom et téléphone.", version: 2 });
    expect(writes.at(-1)).toMatchObject({ op: "update", key: "S-05", baseVersion: 1 });
    expect(writes.at(-1)).not.toHaveProperty("evolution");
    await runOperation(
      updateScreen,
      { projectId: PROJECT, screenId: "S-13", baseVersion: 1, plannedFor: "0.2.0" },
      ctx,
    );
    expect(store.find((item) => item.key === "S-13")?.plannedFor).toBe("0.2.0");
    const same = await runOperation(
      updateScreen,
      { projectId: PROJECT, screenId: "S-05", baseVersion: 2, purpose: "Nom et téléphone." },
      ctx,
    );
    expect(same.changed).toBe(false);
  });

  it("writes the change of a screen of a signed version as its evolution for a later one", async () => {
    const { ctx, store, evolutions, writes } = contextOf({ signed: true });
    await expect(
      runOperation(
        updateScreen,
        { projectId: PROJECT, screenId: "S-14", baseVersion: 1, title: "Messages" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.versionLocked" });
    const out = await runOperation(
      updateScreen,
      {
        projectId: PROJECT,
        screenId: "S-14",
        baseVersion: 0,
        versionId: "0.2.0",
        data: ["Points de fidélité gagnés"],
      },
      ctx,
    );
    expect(out).toMatchObject({ changed: true, versionId: "0.2.0" });
    expect(writes.at(-1)).toMatchObject({ evolution: "0.2.0", baseVersion: 0, key: "S-14" });
    expect(evolutions[0]?.data).toMatchObject({ data: ["Points de fidélité gagnés"] });
    // The screen itself stays as v0.1.0 signed it.
    expect(store.find((item) => item.key === "S-14")?.data.data).toEqual([]);
  });

  it("refuses a change below the screen's own version, a move with a change, a set-aside screen", async () => {
    const { ctx } = contextOf();
    const loyalty = finLoyaltyScreen();
    await expect(
      runOperation(
        updateScreen,
        {
          projectId: PROJECT,
          screenId: loyalty.id,
          baseVersion: 0,
          versionId: "0.1.0",
          title: "X",
        },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.evolutionBelow" });
    await expect(
      runOperation(
        updateScreen,
        {
          projectId: PROJECT,
          screenId: "S-01",
          baseVersion: 0,
          versionId: "0.2.0",
          plannedFor: "0.2.0",
        },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.evolutionPlan" });
    await expect(
      runOperation(
        updateScreen,
        { projectId: PROJECT, screenId: "S-99", baseVersion: 1, title: "X" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.noScreen" });
  });
});

describe("design.diff (KO-708, the Changes tab of Versions)", () => {
  it("gives v0.2.0's screens: S-14 modified (its data), S-15 new, each opening its sheet", async () => {
    const { ctx } = contextOf({ signed: true, evolutions: true });
    const diff = await runOperation(
      diffVersions,
      { projectId: PROJECT, from: "0.1.0", to: "v0.2.0" },
      ctx,
    );
    expect(diff.from).toBe("0.1.0");
    expect(diff.changes.map((change) => [change.id, change.change, change.part.title])).toEqual([
      ["S-14", "modified", "Après la réservation"],
      ["S-15", "new", "Après la réservation"],
    ]);
    expect(diff.changes[0]?.what.fields).toEqual(["data"]);
    expect(diff.changes[1]?.open).toEqual({ app: "design", path: "/screen/S-15?at=0.2.0" });
    const none = await runOperation(
      diffVersions,
      { projectId: PROJECT, from: "0.2.0", to: "0.3.0" },
      ctx,
    );
    expect(none.changes).toEqual([]);
  });

  it("lists a screen whose mockup alone changed, with each side's main support (KO-810)", async () => {
    const side = (revision: number, text: string) => ({
      versionId: revision > 2 ? "0.2.0" : null,
      revision,
      support: "phone",
      html: `<p>${text}</p>`,
      address: null,
    });
    const { ctx } = contextOf({
      signed: true,
      evolutions: true,
      call: async (operation, input) => {
        if (operation === "design.supports") return { supports: [{ id: "phone", width: 390 }] };
        if (operation !== "mockups.compare") throw new Error("off");
        const { screenIds } = input as { screenIds: string[] };
        return {
          screens: screenIds.map((screen) =>
            screen === "S-11"
              ? { screen, changed: true, before: side(2, "Rappel"), after: side(3, "Bonjour Inès") }
              : screen === "S-15"
                ? { screen, changed: true, before: null, after: side(1, "Vos points") }
                : { screen, changed: false, before: null, after: null },
          ),
        };
      },
    });
    const diff = await runOperation(
      diffVersions,
      { projectId: PROJECT, from: "0.1.0", to: "0.2.0" },
      ctx,
    );
    const s11 = diff.changes.find((change) => change.id === "S-11");
    expect(s11).toMatchObject({ change: "modified", what: { changed: 0, fields: ["mockup"] } });
    expect(s11?.mockup).toEqual({
      before: { support: "phone", width: 390, html: "<p>Rappel</p>", address: null, revision: 2 },
      after: {
        support: "phone",
        width: 390,
        html: "<p>Bonjour Inès</p>",
        address: null,
        revision: 3,
      },
    });
    // A new screen has no side before; S-14's data changed, its mockup did not: it has none.
    expect(diff.changes.find((change) => change.id === "S-15")?.mockup?.before).toBeNull();
    expect(diff.changes.find((change) => change.id === "S-14")?.mockup).toBeUndefined();
  });
});
