/**
 * The screens of the Mockups app by journey (KO-801), pure: what `mockups.screens` makes of the Design's reads (the list
 * of screens and its steps, the screens of a version, the journeys in order, the supports) and of the module's own data
 * (the mockups drawn, the drawing sessions running). The operation reads, these functions order and count; the window
 * gives the words.
 */

export const SUPPORT_IDS = ["phone", "desktop", "tablet"] as const;
export type SupportId = (typeof SUPPORT_IDS)[number];

/** Where a screen stands in the Mockups app: the Design's states, and `drawing` while an agent draws it. */
export const MOCKUP_SCREEN_STATES = [
  "to_draw",
  "drawing",
  "to_review",
  "with_client",
  "validated",
] as const;
export type MockupScreenState = (typeof MOCKUP_SCREEN_STATES)[number];

/** A screen as `design.screens` gives it (the fields read here). */
export interface DesignScreenRow {
  readonly id: string;
  readonly title: string;
  readonly journey: string | null;
  readonly features: readonly string[];
  readonly state: "proposed" | "to_draw" | "to_review" | "with_client" | "validated";
  readonly dismissed: unknown;
}

/** A journey as `design.journeys` gives it: its screens in order. */
export interface DesignJourneyRow {
  readonly id: string;
  readonly title: string;
  readonly position: number;
  readonly screens: readonly string[];
}

export interface DesignSupportRow {
  readonly id: SupportId;
  readonly priority: "first" | "then" | "excluded";
  readonly width: number;
  readonly clientValidates: boolean;
}

/** A screen's mockup as the spec holds it (`design/mockups/S-05.yaml`, the kind `mockups.mockup`). */
export interface StoredMockup {
  readonly screen: string;
  readonly revision: number;
  readonly supports: readonly SupportId[];
}

export interface MockupScreen {
  readonly id: string;
  readonly title: string;
  readonly journey: string | null;
  /** The features it serves (`F-016`), which the agent reads with their criteria. */
  readonly features: string[];
  readonly state: MockupScreenState;
  /** The current revision and the supports it draws; null while the screen is not drawn. */
  readonly mockup: { readonly revision: number; readonly supports: SupportId[] } | null;
}

export interface MockupJourney {
  /** Null for the screens of no journey, listed last. */
  readonly id: string | null;
  /** Null for the screens of no journey: the window names that group. */
  readonly title: string | null;
  readonly screens: MockupScreen[];
}

/** Whether the team validated the list of screens (`design.validateScreenList` moves it to accepted, KO-707). */
export const listValidated = (list: { readonly state: string } | null): boolean =>
  list?.state === "accepted" || list?.state === "validated";

/** By number: `S-2` before `S-10`. */
const byNumber = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/**
 * The screens by journey, in the journeys' order and each journey's own order; a screen of no journey (or of a journey
 * not listed) comes last, by number, in a group with no id. Screens set aside from the list, and those still only
 * proposed, are left out. A screen an agent is drawing is `drawing` (KO-804's sessions): the spec's state does not
 * change while it draws.
 */
export function journeysOf(input: {
  readonly screens: readonly DesignScreenRow[];
  readonly journeys: readonly DesignJourneyRow[];
  readonly mockups: readonly StoredMockup[];
  readonly drawing: ReadonlySet<string>;
}): MockupJourney[] {
  const live = input.screens.filter(
    (screen) =>
      (screen.dismissed === null || screen.dismissed === undefined) && screen.state !== "proposed",
  );
  const byId = new Map(live.map((screen) => [screen.id, screen]));
  const mockupOf = new Map(input.mockups.map((mockup) => [mockup.screen, mockup]));
  const row = (screen: DesignScreenRow): MockupScreen => {
    const mockup = mockupOf.get(screen.id);
    return {
      id: screen.id,
      title: screen.title,
      journey: screen.journey,
      features: [...screen.features],
      state:
        input.drawing.has(screen.id) && screen.state !== "validated"
          ? "drawing"
          : (screen.state as Exclude<DesignScreenRow["state"], "proposed">),
      mockup: mockup
        ? {
            revision: mockup.revision,
            supports: SUPPORT_IDS.filter((id) => mockup.supports.includes(id)),
          }
        : null,
    };
  };
  const placed = new Set<string>();
  const journeys: MockupJourney[] = [...input.journeys]
    .sort((a, b) => a.position - b.position || byNumber(a.id, b.id))
    .map((journey) => {
      const screens = journey.screens.flatMap((id) => {
        const screen = byId.get(id);
        if (!screen || placed.has(id)) return [];
        placed.add(id);
        return [row(screen)];
      });
      return { id: journey.id, title: journey.title, screens };
    })
    .filter((journey) => journey.screens.length > 0);
  const loose = live
    .filter((screen) => !placed.has(screen.id))
    .sort((a, b) => byNumber(a.id, b.id))
    .map(row);
  return loose.length > 0 ? [...journeys, { id: null, title: null, screens: loose }] : journeys;
}

/**
 * The screen the window opens on: the first to draw in the sidebar's order, else the first to review, else the first
 * screen; undefined when there is none.
 */
export function startScreen(journeys: readonly MockupJourney[]): string | undefined {
  const all = journeys.flatMap((journey) => journey.screens);
  return (
    all.find((screen) => screen.state === "to_draw")?.id ??
    all.find((screen) => screen.state === "to_review")?.id ??
    all[0]?.id
  );
}

/** The supports kept for the version, the main one first (`Téléphone`, `Ordinateur`). */
export function keptSupports(supports: readonly DesignSupportRow[]): DesignSupportRow[] {
  const order = ["first", "then"] as const;
  return supports
    .filter((support) => support.priority !== "excluded")
    .sort(
      (a, b) =>
        order.indexOf(a.priority as "first" | "then") -
          order.indexOf(b.priority as "first" | "then") ||
        SUPPORT_IDS.indexOf(a.id) - SUPPORT_IDS.indexOf(b.id),
    );
}
