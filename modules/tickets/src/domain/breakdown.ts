/**
 * The breakdown of a signed version into tickets (sprint 9, KO-902), pure: computed from the signed screens, features
 * and journeys, never invented. One ticket per validated screen, carrying the features of the version it serves (at most
 * 3 a ticket: a screen serving more gives several, a group's features kept together); one ticket per feature of the
 * version served by no validated screen; in the journeys' order; grouped into one-week sprints of at most 7 tickets.
 * Koklo's model only names the tickets (and may reorder them inside a journey and a sprint): the structure never depends
 * on it, so the same signed version gives the same tickets.
 */
import type { ProposedTicket } from "../db/tables.ts";

/** At most 3 features a ticket (sprint 9 decisions). */
export const FEATURES_PER_TICKET = 3;
/** At most 7 tickets a one-week sprint. */
export const TICKETS_PER_SPRINT = 7;
/** A ticket's name, as Koklo gives it, is at most 80 characters. */
export const TITLE_MAX = 80;
/** The days of a sprint: one week. */
export const SPRINT_DAYS = 7;

/** A screen of the signed version, as the Design gives it. */
export interface ScreenFact {
  /** `S-02`. */
  readonly id: string;
  readonly title: string;
  readonly purpose?: string;
  /** Its journey (`P-reserver`); null for a screen in none. */
  readonly journey: string | null;
  /** The features it serves (`F-004`), in its order. */
  readonly features: readonly string[];
  readonly state: string;
}

/** A journey, in the project's order, with its screens in order. */
export interface JourneyFact {
  readonly id: string;
  readonly title: string;
  readonly screens: readonly string[];
}

/** A feature of the signed version, with its group. */
export interface FeatureFact {
  /** `F-016`. */
  readonly id: string;
  readonly title: string;
  /** Its group's id. */
  readonly group: string;
}

/** A ticket of the breakdown before it is named: the structure the rules give. */
export interface TicketDraft {
  /** Its screen; null for a feature served by no screen. */
  readonly screen: { readonly id: string; readonly title: string } | null;
  readonly features: readonly string[];
  /** The journey it follows (its rank in the project's order; journeys' count for none). */
  readonly journey: number;
  readonly sprint: number;
  /** The name the rules give: its screen's title (`(1/2)` when the screen gives several), else its feature's. */
  readonly title: string;
}

const byNumber = (a: string, b: string) =>
  Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")) || a.localeCompare(b);

/**
 * A screen's features cut into tickets of at most 3: group by group in the version's order of groups, a group kept in
 * one ticket when it fits, a group larger than 3 cut into threes.
 */
export function chunkFeatures(
  features: readonly string[],
  groupOf: (feature: string) => string,
  groupRank: (group: string) => number,
): string[][] {
  const groups = new Map<string, string[]>();
  for (const feature of features) {
    const group = groupOf(feature);
    groups.set(group, [...(groups.get(group) ?? []), feature]);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => groupRank(a) - groupRank(b));
  const chunks: string[][] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length > 0) chunks.push(current);
    current = [];
  };
  for (const [, own] of ordered) {
    if (own.length <= FEATURES_PER_TICKET) {
      if (current.length + own.length > FEATURES_PER_TICKET) flush();
      current = [...current, ...own];
      continue;
    }
    flush();
    for (let index = 0; index < own.length; index += FEATURES_PER_TICKET) {
      current = own.slice(index, index + FEATURES_PER_TICKET);
      if (current.length === FEATURES_PER_TICKET) flush();
    }
  }
  flush();
  return chunks;
}

/** The sprint of each of `count` tickets in order: as few sprints as 7 a sprint allows, as even as possible. */
export function sprintsOf(count: number): number[] {
  const sprints = Math.ceil(count / TICKETS_PER_SPRINT);
  const base = Math.floor(count / Math.max(sprints, 1));
  const larger = count - base * sprints;
  const out: number[] = [];
  for (let sprint = 1; sprint <= sprints; sprint += 1) {
    const size = base + (sprint <= larger ? 1 : 0);
    for (let index = 0; index < size; index += 1) out.push(sprint);
  }
  return out;
}

/**
 * The tickets of a signed version, in order, with their sprints: the structure, the same for the same version. Only
 * the validated screens count; a feature not of the version is left off its screen's ticket.
 */
export function breakDown(input: {
  readonly screens: readonly ScreenFact[];
  readonly journeys: readonly JourneyFact[];
  readonly features: readonly FeatureFact[];
}): TicketDraft[] {
  const features = new Map(input.features.map((feature) => [feature.id, feature]));
  const groups = [...new Set(input.features.map((feature) => feature.group))];
  const groupRank = (group: string) => groups.indexOf(group);
  const groupOf = (id: string) => features.get(id)?.group ?? "";
  const journeyRank = (id: string | null) => {
    const rank = input.journeys.findIndex((journey) => journey.id === id);
    return rank === -1 ? input.journeys.length : rank;
  };
  const place = (screen: ScreenFact) => {
    const journey = input.journeys.find((item) => item.id === screen.journey);
    const at = journey ? journey.screens.indexOf(screen.id) : -1;
    return at === -1 ? Number.MAX_SAFE_INTEGER : at;
  };
  const screens = input.screens
    .filter((screen) => screen.state === "validated")
    .sort(
      (a, b) =>
        journeyRank(a.journey) - journeyRank(b.journey) ||
        place(a) - place(b) ||
        byNumber(a.id, b.id),
    );
  const served = new Set<string>();
  const drafts: Omit<TicketDraft, "sprint">[] = [];
  for (const screen of screens) {
    const own = [...new Set(screen.features)].filter((id) => features.has(id));
    for (const id of own) served.add(id);
    const chunks = own.length === 0 ? [[]] : chunkFeatures(own, groupOf, groupRank);
    chunks.forEach((chunk, index) => {
      drafts.push({
        screen: { id: screen.id, title: screen.title },
        features: chunk,
        journey: journeyRank(screen.journey),
        title: chunks.length > 1 ? `${screen.title} (${index + 1}/${chunks.length})` : screen.title,
      });
    });
  }
  const alone = input.features
    .filter((feature) => !served.has(feature.id))
    .sort((a, b) => groupRank(a.group) - groupRank(b.group) || byNumber(a.id, b.id));
  for (const feature of alone) {
    drafts.push({
      screen: null,
      features: [feature.id],
      journey: input.journeys.length,
      title: feature.title,
    });
  }
  const sprints = sprintsOf(drafts.length);
  return drafts.map((draft, index) => ({ ...draft, sprint: sprints[index] ?? 1 }));
}

/** A name Koklo gave: the ticket it names (1 for the first) and the words. */
export interface GivenName {
  readonly ticket: number;
  readonly title: string;
}

/** A name on one line, without what a title does not hold; empty when nothing is left. */
const cleanTitle = (title: string) =>
  title
    .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The tickets named: each name Koklo gave checked (non-empty, at most 80 characters, one per ticket; the first kept
 * when a ticket is named twice), the rules' name otherwise; reordered as Koklo listed them, but only inside a sprint and
 * a journey, so no ticket changes sprint. `named` says whether Koklo named at least one.
 */
export function nameTickets(
  drafts: readonly TicketDraft[],
  names: readonly GivenName[] | null,
): { tickets: ProposedTicket[]; named: boolean } {
  const given = new Map<number, { title: string; rank: number }>();
  (names ?? []).forEach((name, rank) => {
    const title = cleanTitle(name.title);
    const index = name.ticket - 1;
    if (!Number.isInteger(index) || index < 0 || index >= drafts.length) return;
    if (title.length === 0 || title.length > TITLE_MAX || given.has(index)) return;
    given.set(index, { title, rank });
  });
  // A ticket Koklo did not name keeps its place after those it named, in the rules' order.
  const order = drafts
    .map((draft, index) => ({
      draft,
      index,
      rank: given.get(index)?.rank ?? drafts.length + index,
    }))
    .sort(
      (a, b) =>
        a.draft.sprint - b.draft.sprint || a.draft.journey - b.draft.journey || a.rank - b.rank,
    );
  return {
    tickets: order.map(({ draft, index }) => ({
      title: given.get(index)?.title ?? draft.title,
      screen: draft.screen?.id ?? null,
      screenTitle: draft.screen?.title ?? null,
      features: [...draft.features],
      sprint: draft.sprint,
    })),
    named: given.size > 0,
  };
}

/** What Koklo reads to name the tickets: one line each, numbered, with its screen and its features' titles. */
export function namingSources(
  drafts: readonly TicketDraft[],
  input: {
    readonly screens: readonly ScreenFact[];
    readonly journeys: readonly JourneyFact[];
    readonly features: readonly FeatureFact[];
  },
): string[] {
  const titles = new Map(input.features.map((feature) => [feature.id, feature.title]));
  const lines = drafts.map((draft, index) => {
    const screen = input.screens.find((item) => item.id === draft.screen?.id);
    const journey = input.journeys[draft.journey]?.title;
    const features = draft.features.map((id) => `${id} ${titles.get(id) ?? ""}`.trim());
    return [
      `${index + 1}.`,
      screen ? `screen ${screen.id} "${screen.title}"` : "no screen",
      screen?.purpose ? `(${screen.purpose})` : "",
      journey ? `journey "${journey}"` : "",
      `sprint ${draft.sprint}`,
      `features: ${features.join("; ")}`,
    ]
      .filter(Boolean)
      .join(" ");
  });
  return [`Tickets to name, in order:\n${lines.join("\n")}`];
}

/** The first and last days of each sprint, one week each, the first starting on `first` (a calendar date). */
export function sprintDays(
  count: number,
  first: string,
  addDays: (date: string, days: number) => string,
): { number: number; startsOn: string; endsOn: string }[] {
  return Array.from({ length: count }, (_, index) => {
    const startsOn = addDays(first, index * SPRINT_DAYS);
    return { number: index + 1, startsOn, endsOn: addDays(startsOn, SPRINT_DAYS - 1) };
  });
}
