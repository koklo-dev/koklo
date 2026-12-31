/**
 * Koklo's list of screens (KO-707), pure: the JSON object Koklo answers with (its schema for the provider), the rules
 * applied to it whoever wrote it (the model on the screen and MCP, Koklo in its conversation, a local agent), the texts
 * it is proposed from, and what the list page counts: the number each screen takes, the features no screen covers, and
 * the numbering that validating the list writes. Proportionate (rule `cadrage-libre`): "L'essentiel" by default.
 */
import type { DraftDepth } from "./proposal.ts";
import { byNumber, type DesignSystem, type Journey, type Screen, type Support } from "./spec.ts";

/** What each depth keeps, cut in code whatever was written: the fewest screens that cover the features. */
export const SCREEN_LIMITS: Readonly<
  Record<DraftDepth, { journeys: number; screens: number; features: number }>
> = {
  essential: { journeys: 6, screens: 24, features: 8 },
  complete: { journeys: 12, screens: 60, features: 16 },
};

/** A list as Koklo writes it: the journeys, then the screens in their order, each naming its journey by its title. */
export interface ScreensDraft {
  readonly journeys?: readonly { readonly title: string; readonly description?: string }[];
  readonly screens: readonly {
    readonly title: string;
    readonly purpose?: string;
    readonly journey?: string;
    readonly features?: readonly string[];
  }[];
}

/** The JSON schema handed to the provider: every key required, nothing else. */
export const SCREENS_SCHEMA: Readonly<Record<string, unknown>> = {
  type: "object",
  additionalProperties: false,
  required: ["journeys", "screens"],
  properties: {
    journeys: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "description"],
        properties: { title: { type: "string" }, description: { type: "string" } },
      },
    },
    screens: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "purpose", "journey", "features"],
        properties: {
          title: { type: "string" },
          purpose: { type: "string" },
          journey: { type: "string" },
          features: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
};

/** One line, trimmed, at most `max` characters; empty when nothing is left. */
export const oneLine = (value: unknown, max: number): string =>
  typeof value === "string"
    ? value
        .replace(/[\p{Cc}\u2028\u2029]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
        .trim()
    : "";

const FEATURE_ID = /^F-\d{3,6}$/;

/** `S-01`, `S-15`, `S-100`: a screen's number. */
export const screenId = (number: number): string => `S-${String(number).padStart(2, "0")}`;

/** The number of a screen id (`S-08` gives 8); 0 for anything else. */
export const numberOf = (id: string): number => Number(/^S-(\d+)$/.exec(id)?.[1] ?? 0);

/** The slug of a journey's title: `Après la réservation` gives `apres-la-reservation`. */
export function journeySlug(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug || "parcours";
}

/** A journey id that is not taken yet: `P-reserver`, then `P-reserver-2`. */
export function freeJourneyId(title: string, taken: ReadonlySet<string>): string {
  const base = `P-${journeySlug(title)}`;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export interface ScreensFacts {
  readonly depth: DraftDepth;
  /** The ids of the version's features; a screen keeps only those (all well-formed ids when the version has none). */
  readonly features: readonly string[];
}

export type ScreensResult =
  | { readonly ok: true; readonly screens: Screen[]; readonly journeys: Journey[] }
  | { readonly ok: false; readonly reason: string };

/**
 * A draft as the list Koklo writes, every screen `proposed`: texts on one line and to the spec's lengths, the depth's
 * limits cut in code, the features kept when they are the version's, each journey once (a screen naming a journey the
 * draft does not list opens it), numbered S-01 onwards in the draft's order. Journeys no screen uses are dropped.
 * Refused (with the reason, in English) when no screen is left.
 */
export function screensOfDraft(draft: ScreensDraft, facts: ScreensFacts): ScreensResult {
  const limits = SCREEN_LIMITS[facts.depth];
  const known = new Set(facts.features);
  const titled: { title: string; description: string }[] = [];
  const journeyOf = (title: string, description = "") => {
    const found = titled.find((item) => item.title.toLowerCase() === title.toLowerCase());
    if (found) return found;
    if (titled.length >= limits.journeys) return undefined;
    const added = { title, description };
    titled.push(added);
    return added;
  };
  for (const journey of draft.journeys ?? []) {
    const title = oneLine(journey.title, 120);
    if (title) journeyOf(title, oneLine(journey.description, 300));
  }
  const listed: {
    title: string;
    purpose: string;
    journey: string | null;
    features: string[];
  }[] = [];
  for (const screen of draft.screens ?? []) {
    if (listed.length >= limits.screens) break;
    const title = oneLine(screen.title, 120);
    if (!title) continue;
    const journeyTitle = oneLine(screen.journey, 120);
    const journey = journeyTitle ? (journeyOf(journeyTitle)?.title ?? null) : null;
    if (
      listed.some(
        (item) => item.journey === journey && item.title.toLowerCase() === title.toLowerCase(),
      )
    )
      continue;
    const features = [
      ...new Set(
        (screen.features ?? [])
          .map((feature) => oneLine(feature, 12).toUpperCase())
          .filter((id) => FEATURE_ID.test(id) && (known.size === 0 || known.has(id))),
      ),
    ].slice(0, limits.features);
    listed.push({ title, purpose: oneLine(screen.purpose, 300), journey, features });
  }
  if (listed.length === 0) return { ok: false, reason: "a list of screens needs one screen" };
  const used = titled.filter((journey) =>
    listed.some((screen) => screen.journey === journey.title),
  );
  const taken = new Set<string>();
  const ids = new Map<string, string>();
  for (const journey of used) {
    const id = freeJourneyId(journey.title, taken);
    taken.add(id);
    ids.set(journey.title, id);
  }
  const screens: Screen[] = listed.map((screen, index) => ({
    id: screenId(index + 1),
    title: screen.title,
    purpose: screen.purpose,
    journey: screen.journey ? (ids.get(screen.journey) ?? null) : null,
    features: screen.features,
    states: [],
    data: [],
    notes: {},
    state: "proposed",
  }));
  const journeys: Journey[] = used.map((journey, index) => {
    const id = ids.get(journey.title) as string;
    return {
      id,
      title: journey.title,
      description: journey.description,
      position: index + 1,
      screens: screens.filter((screen) => screen.journey === id).map((screen) => screen.id),
    };
  });
  return { ok: true, screens, journeys };
}

/** What the project says, as Koklo reads it for the list. */
export interface ScreensSources {
  readonly pages: readonly { readonly title: string; readonly text: string }[];
  readonly version: string | null;
  readonly features: readonly {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
  }[];
  readonly system: DesignSystem | null;
  readonly supports: readonly Support[];
}

const MAX_IDEA = 12_000;
const MAX_FEATURES = 16_000;

/** The texts handed to Koklo as data (ADR 0011): the features first, then the idea, the charte and the supports. */
export function screensSourceTexts(sources: ScreensSources): string[] {
  const version = sources.version ? `version ${sources.version}` : "the product";
  const features = sources.features
    .map(
      (feature) =>
        `- ${feature.id} ${feature.title}${feature.summary ? `: ${feature.summary}` : ""}`,
    )
    .join("\n")
    .slice(0, MAX_FEATURES);
  const share = Math.floor(MAX_IDEA / Math.max(1, sources.pages.length));
  const { system } = sources;
  return [
    sources.features.length > 0
      ? `The ${sources.features.length} features of ${version}:\n${features}`
      : `No feature is written for ${version} yet.`,
    ...sources.pages.map((page) => `The idea, page "${page.title}":\n${page.text.slice(0, share)}`),
    ...(system
      ? [
          `The design system's components: ${system.components
            .map((component) => `${component.name} (${component.role})`)
            .join("; ")}.`,
        ]
      : []),
    ...(sources.supports.length > 0
      ? [
          `Supports: ${sources.supports
            .map((support) => `${support.id} ${support.priority}`)
            .join(", ")}.`,
        ]
      : []),
  ];
}

/** What the list proposed before says, as the data of the next proposal. */
export function describeScreens(screens: readonly Screen[], journeys: readonly Journey[]): string {
  const title = (id: string | null) => journeys.find((journey) => journey.id === id)?.title ?? "—";
  return [
    "The list of screens proposed before, which this proposal replaces:",
    ...[...screens]
      .sort((a, b) => byNumber(a.id, b.id))
      .map(
        (screen) =>
          `- ${screen.title} (${title(screen.journey)}; ${screen.features.join(", ") || "no feature"})${
            screen.dismissed ? ` — set aside by the team: ${screen.dismissed.reason}` : ""
          }`,
      ),
  ].join("\n");
}

/** A screen in the list's order with the number it has, or will have once the list is validated (null when set aside). */
export interface ListedScreen {
  readonly screen: Screen;
  readonly number: string | null;
}

/**
 * The screens in the list's order (by number) with the number each one shows: before validation, the kept screens are
 * numbered in order, the set-aside ones skipped (board FinDesignListe: S-07, –, S-08), which is what validating writes;
 * once validated, its own.
 */
export function listedScreens(screens: readonly Screen[], validated: boolean): ListedScreen[] {
  let kept = 0;
  return [...screens]
    .sort((a, b) => byNumber(a.id, b.id))
    .map((screen) => {
      if (screen.dismissed) return { screen, number: null };
      kept += 1;
      return { screen, number: validated ? screen.id : screenId(kept) };
    });
}

/** The version's features that no kept screen covers, in their order. */
export function uncoveredFeatures<F extends { readonly id: string }>(
  features: readonly F[],
  screens: readonly Screen[],
): F[] {
  const covered = new Set(
    screens.filter((screen) => !screen.dismissed).flatMap((screen) => screen.features),
  );
  return features.filter((feature) => !covered.has(feature.id));
}

/**
 * The list once validated (KO-707): the kept screens numbered S-01 onwards in order and to draw, the set-aside ones
 * numbered after them and kept with why, every journey's screens renamed with them. `renamed` maps each id that changes.
 */
export function numberedList(
  screens: readonly Screen[],
  journeys: readonly Journey[],
): { screens: Screen[]; journeys: Journey[]; renamed: Map<string, string> } {
  const ordered = [...screens].sort((a, b) => byNumber(a.id, b.id));
  const kept = ordered.filter((screen) => !screen.dismissed);
  const aside = ordered.filter((screen) => screen.dismissed);
  const renamed = new Map<string, string>();
  const next = [...kept, ...aside].map((screen, index) => {
    const id = screenId(index + 1);
    if (id !== screen.id) renamed.set(screen.id, id);
    return {
      ...screen,
      id,
      state: screen.dismissed ? screen.state : ("to_draw" as const),
    };
  });
  const rename = (id: string) => renamed.get(id) ?? id;
  return {
    screens: next,
    journeys: journeys.map((journey) => ({ ...journey, screens: journey.screens.map(rename) })),
    renamed,
  };
}

/** The next free screen number, after every one the list holds. */
export const nextScreenId = (screens: readonly Screen[]): string =>
  screenId(Math.max(0, ...screens.map((screen) => numberOf(screen.id))) + 1);
