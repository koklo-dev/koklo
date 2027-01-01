/**
 * The screens by version (KO-708, ADR 0003): a screen is planned for a version like a feature, and changed for a later
 * one through an evolution (its full content from that version on). Pure: the operations read the spec, these functions
 * say which screens a version holds or touches, and in what state.
 */
import type { VersionDiffChange, VersionDiffLine } from "@koklo/kit";
import { byNumber, type Journey, type Screen } from "./spec.ts";

/** A version as the Design reads it: its number, whether the client signed it, whether its Design is frozen. */
export interface VersionLine {
  /** `0.1.0`. */
  readonly number: string;
  readonly signed: boolean;
  readonly current: boolean;
  /** The one the person's desktop follows (KO-603); left out where the host does not say. */
  readonly followed?: boolean;
  /** The Design is frozen for it (KO-711): its screens no longer change. */
  readonly frozen?: boolean;
}

/** A screen with the version it is planned for: a number, null for "Later", undefined in a project without versions. */
export type PlannedScreen = Screen & {
  readonly plannedFor: string | null | undefined;
  /** The element's version, to give back as `baseVersion`. */
  readonly version: number;
};

/** A screen's planned change for a later version (ADR 0003): its content from `at` on. */
export interface ScreenEvolution {
  readonly id: string;
  /** `0.2.0`. */
  readonly at: string;
  readonly data: Screen;
  /** The evolution's own revision, to give back as `baseVersion` when changing it. */
  readonly revision: number;
}

/** Where a version stands among the project's versions (lowest first); -1 for none. */
export const rankOf = (versions: readonly VersionLine[], number: string | null | undefined) =>
  versions.findIndex((version) => version.number === number);

/** The version a screen's base belongs to: its own, or the first version for a project that never said. */
const baseOf = (screen: PlannedScreen, versions: readonly VersionLine[]) =>
  screen.plannedFor === undefined ? (versions[0]?.number ?? null) : screen.plannedFor;

/** A screen's planned changes above its base, lowest version first. */
export function evolutionsOf(
  screen: PlannedScreen,
  evolutions: readonly ScreenEvolution[],
  versions: readonly VersionLine[],
): ScreenEvolution[] {
  const base = rankOf(versions, baseOf(screen, versions));
  if (base === -1) return [];
  return evolutions
    .filter((item) => item.id === screen.id && rankOf(versions, item.at) > base)
    .sort((a, b) => rankOf(versions, a.at) - rankOf(versions, b.at));
}

/**
 * A screen in its state at a version (`resolveVersion`): the change planned for the highest version not above it, else
 * its base. Its number, journey and dismissal stay the base's. `revision` is the change's when one is planned for that
 * very version, else 0.
 */
export function screenAt(
  screen: PlannedScreen,
  evolutions: readonly ScreenEvolution[],
  versions: readonly VersionLine[],
  number: string,
): { screen: PlannedScreen; evolvedIn: string | null; revision: number } {
  const rank = rankOf(versions, number);
  const applied = evolutionsOf(screen, evolutions, versions)
    .filter((item) => rankOf(versions, item.at) <= rank)
    .at(-1);
  if (!applied) return { screen, evolvedIn: null, revision: 0 };
  return {
    screen: {
      ...applied.data,
      id: screen.id,
      journey: screen.journey,
      plannedFor: screen.plannedFor,
      version: screen.version,
      ...(screen.dismissed ? { dismissed: screen.dismissed } : {}),
    },
    evolvedIn: applied.at,
    revision: applied.at === number ? applied.revision : 0,
  };
}

/**
 * What a version says of a screen on the boards: `new` when it is planned for it and it is not the project's first
 * version ("nouvel écran"), `modified` when a change of it is planned for it ("modifié"), null otherwise.
 */
export type VersionChange = "new" | "modified" | null;

export interface VersionRow {
  /** The screen in its state at the version picked (its base for all versions). */
  readonly screen: PlannedScreen;
  readonly change: VersionChange;
  /** The versions above its base a change of it is planned for ("v0.1.0 · modifié en v0.2.0"), lowest first. */
  readonly changedIn: readonly string[];
  /** The revision of its change for the version picked, 0 when none (`design.updateScreen`'s `baseVersion`). */
  readonly revision: number;
}

/**
 * The screens a version touches (boards FinDesignEcrans, FinDesignV2): those planned for it and those whose change is
 * planned for it, each in its state there. `all` (or a project without versions) gives every screen, in its base state.
 * Screens set aside from the list are left out. By number.
 */
export function screensOfVersion(
  screens: readonly PlannedScreen[],
  evolutions: readonly ScreenEvolution[],
  versions: readonly VersionLine[],
  picked: string,
): VersionRow[] {
  const live = screens
    .filter((screen) => screen.dismissed === undefined)
    .sort((a, b) => byNumber(a.id, b.id));
  const changedIn = (screen: PlannedScreen) =>
    evolutionsOf(screen, evolutions, versions).map((item) => item.at);
  if (picked === "all" || versions.length === 0 || rankOf(versions, picked) === -1) {
    return live.map((screen) => ({
      screen,
      change: null,
      changedIn: changedIn(screen),
      revision: 0,
    }));
  }
  const first = versions[0]?.number;
  return live.flatMap((screen): VersionRow[] => {
    const base = baseOf(screen, versions);
    if (base === picked) {
      return [
        {
          screen,
          change: picked === first ? null : "new",
          changedIn: changedIn(screen),
          revision: 0,
        },
      ];
    }
    const at = screenAt(screen, evolutions, versions, picked);
    if (at.evolvedIn !== picked) return [];
    return [{ screen: at.screen, change: "modified", changedIn: [], revision: at.revision }];
  });
}

/**
 * The screens a version holds (`resolveVersion` of ADR 0003): planned for it or a lower version, each in its state
 * there. Screens set aside are left out. What the diff compares.
 */
export function contentOfVersion(
  screens: readonly PlannedScreen[],
  evolutions: readonly ScreenEvolution[],
  versions: readonly VersionLine[],
  number: string,
): PlannedScreen[] {
  const rank = rankOf(versions, number);
  return screens
    .filter((screen) => {
      if (screen.dismissed !== undefined) return false;
      const base = rankOf(versions, baseOf(screen, versions));
      return base !== -1 && base <= rank;
    })
    .map((screen) => screenAt(screen, evolutions, versions, number).screen)
    .sort((a, b) => byNumber(a.id, b.id));
}

/** The journeys in their order, each with how many of the screens given it holds. */
export function journeyCounts(journeys: readonly Journey[], rows: readonly { screen: Screen }[]) {
  return [...journeys]
    .sort((a, b) => a.position - b.position || byNumber(a.id, b.id))
    .map((journey) => {
      const own = rows.filter((row) => row.screen.journey === journey.id);
      return {
        id: journey.id,
        title: journey.title,
        description: journey.description,
        count: own.length,
        validated: own.filter((row) => row.screen.state === "validated").length,
        started: own.some(
          (row) => row.screen.state !== "to_draw" && row.screen.state !== "proposed",
        ),
      };
    });
}

type Compared = Pick<
  Screen,
  "id" | "title" | "purpose" | "journey" | "features" | "states" | "data" | "notes"
>;

const featureLines = (screen: Compared, mark: VersionDiffLine["mark"]): VersionDiffLine[] =>
  screen.features.map((id) => ({ id, text: id, mark }));

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The lines of a list of a screen's texts (its states, its data), each marked by whether the other side has it. */
function textLines(
  prefix: string,
  texts: readonly string[],
  other: readonly string[],
  mark: "removed" | "added",
): VersionDiffLine[] {
  return texts.map((text, index) => ({
    id: `${prefix}-${index + 1}`,
    text,
    mark: other.includes(text) ? ("same" as const) : mark,
  }));
}

/**
 * What changes in the Design's screens from one version to another (KO-708, `diffResolved` of ADR 0003): screens new in
 * `after`, modified and removed, by journey then number. A screen's lines are its changed title and purpose, then the
 * features it serves (the unit counted), then its states to code and data shown when they changed.
 */
export function diffScreens(
  before: readonly Compared[],
  after: readonly Compared[],
  options: {
    readonly journeyTitle: (id: string | null) => string;
    readonly journeyRank: (id: string | null) => number;
    readonly open: (id: string, side: "from" | "to") => { app: string; path: string };
    /** Whether the screen's mockup differs between the two versions (KO-810): a change of its own. */
    readonly mockupChanged?: (id: string) => boolean;
  },
): VersionDiffChange[] {
  const was = new Map(before.map((screen) => [screen.id, screen]));
  const now = new Map(after.map((screen) => [screen.id, screen]));
  const common = (screen: Compared, side: "from" | "to") => ({
    id: screen.id,
    title: screen.title,
    part: { id: screen.journey ?? "", title: options.journeyTitle(screen.journey) },
    requested: null,
    open: options.open(screen.id, side),
  });
  const whole = (screen: Compared) => ({
    unit: "feature" as const,
    changed: screen.features.length,
    of: screen.features.length,
    fields: [],
  });
  const changes: VersionDiffChange[] = [];
  for (const screen of after) {
    const old = was.get(screen.id);
    if (!old) {
      changes.push({
        ...common(screen, "to"),
        change: "new",
        what: whole(screen),
        before: null,
        after: featureLines(screen, "added"),
      });
      continue;
    }
    const fields: VersionDiffChange["what"]["fields"] = [
      ...(old.title === screen.title ? [] : (["title"] as const)),
      ...(old.purpose === screen.purpose ? [] : (["purpose"] as const)),
      ...(old.journey === screen.journey ? [] : (["journey"] as const)),
      ...(same(old.states, screen.states) ? [] : (["states"] as const)),
      ...(same(old.data, screen.data) ? [] : (["data"] as const)),
      ...(same(old.notes, screen.notes) ? [] : (["notes"] as const)),
      ...(options.mockupChanged?.(screen.id) ? (["mockup"] as const) : []),
    ];
    const had = new Set(old.features);
    const has = new Set(screen.features);
    const changed =
      old.features.filter((id) => !has.has(id)).length +
      screen.features.filter((id) => !had.has(id)).length;
    if (fields.length === 0 && changed === 0) continue;
    const own = (field: "title" | "purpose", mark: "removed" | "added", from: Compared) =>
      old[field] === screen[field] || from[field] === ""
        ? []
        : [{ id: field, text: from[field], mark }];
    const lists = (side: Compared, other: Compared, mark: "removed" | "added") => [
      ...(fields.includes("states") ? textLines("state", side.states, other.states, mark) : []),
      ...(fields.includes("data") ? textLines("data", side.data, other.data, mark) : []),
    ];
    changes.push({
      ...common(screen, "to"),
      change: "modified",
      what: { unit: "feature", changed, of: screen.features.length, fields },
      before: [
        ...own("title", "removed", old),
        ...own("purpose", "removed", old),
        ...old.features.map((id) => ({
          id,
          text: id,
          mark: has.has(id) ? ("same" as const) : ("removed" as const),
        })),
        ...lists(old, screen, "removed"),
      ],
      after: [
        ...own("title", "added", screen),
        ...own("purpose", "added", screen),
        ...screen.features.map((id) => ({
          id,
          text: id,
          mark: had.has(id) ? ("same" as const) : ("added" as const),
        })),
        ...lists(screen, old, "added"),
      ],
    });
  }
  for (const screen of before) {
    if (now.has(screen.id)) continue;
    changes.push({
      ...common(screen, "from"),
      change: "retired",
      what: whole(screen),
      before: featureLines(screen, "removed"),
      after: null,
    });
  }
  return changes.sort(
    (a, b) =>
      options.journeyRank(a.part.id || null) - options.journeyRank(b.part.id || null) ||
      byNumber(a.id, b.id),
  );
}
