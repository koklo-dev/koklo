/**
 * The kinds of the Design spec (KO-701) and what the overview says of them. Pure: the operations read the spec, these
 * functions count; the screen gives the words. The schemas and files are the platform's (`@koklo/schema`, codecs in
 * `core/sync`), which a module does not import: the data here is typed as the codecs validate it.
 */

export const SYSTEM_KIND = "design.system";
export const SUPPORTS_KIND = "design.supports";
export const SCREEN_LIST_KIND = "design.screen-list";
export const SCREEN_KIND = "design.screen";
export const JOURNEY_KIND = "design.journey";

export const DESIGN_KINDS = [
  SYSTEM_KIND,
  SUPPORTS_KIND,
  SCREEN_LIST_KIND,
  SCREEN_KIND,
  JOURNEY_KIND,
] as const;

/** Who did a step and when: a person's id, or `koklo`. */
export interface Step {
  readonly by: string;
  readonly at: string;
}

export type ProposalState = "proposed" | "accepted" | "validated";

export interface Steps {
  readonly state: ProposalState;
  readonly proposed?: Step;
  readonly accepted?: Step;
  /** When the team last sent it to the client to validate (KO-703); the state stays `accepted` meanwhile. */
  readonly sent?: Step;
  readonly validated?: Step;
}

export interface Typeface {
  readonly font: string;
  readonly fallback: string;
  readonly weight: number;
  readonly sizes: { readonly phone?: number; readonly desktop?: number; readonly tablet?: number };
  readonly lineHeight: number;
}

/**
 * How a component is drawn, as the team set it in the inspector (KO-705): its fill and text colours by name, the
 * text's size and weight, its radius, height and inline padding in px. What is left out comes from its tokens.
 */
export interface ComponentLook {
  readonly fill?: string;
  readonly text?: { readonly color: string; readonly size: number; readonly weight: number };
  readonly radius?: number;
  readonly height?: number;
  readonly padding?: number;
}

export interface Component {
  readonly name: string;
  readonly role: string;
  readonly tokens: readonly string[];
  readonly states: readonly string[];
  readonly look?: ComponentLook;
}

export interface DesignSystem extends Steps {
  readonly revision: number;
  readonly colors: readonly {
    readonly name: string;
    readonly value: string;
    readonly usage: string;
  }[];
  readonly typography: { readonly titles: Typeface; readonly text: Typeface };
  readonly components: readonly Component[];
  readonly why: readonly string[];
  /** The words the typography sample shows (KO-702). */
  readonly sample?: { readonly title: string; readonly text: string };
  /** What Koklo proposed it from (KO-702): the client's logo or not, and how many features of the version. */
  readonly basis?: { readonly logo: boolean; readonly features: number };
}

export const SUPPORT_IDS = ["phone", "desktop", "tablet"] as const;
export type SupportId = (typeof SUPPORT_IDS)[number];
export const SUPPORT_PRIORITIES = ["first", "then", "excluded"] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];

export interface Support {
  readonly id: SupportId;
  readonly priority: SupportPriority;
  readonly width: number;
  readonly clientValidates: boolean;
}

export const SCREEN_STATES = [
  "proposed",
  "to_draw",
  "to_review",
  "with_client",
  "validated",
] as const;
export type ScreenState = (typeof SCREEN_STATES)[number];

export interface Screen {
  readonly id: string;
  readonly title: string;
  readonly purpose: string;
  readonly journey: string | null;
  readonly features: readonly string[];
  /** The design system's components it uses or expects, by name (KO-709); left out while none is said. */
  readonly components?: readonly string[];
  /** The exact texts it shows, in reading order (KO-709); left out while none is said. */
  readonly texts?: readonly string[];
  readonly states: readonly string[];
  readonly data: readonly string[];
  readonly notes: Partial<Record<SupportId, string>>;
  readonly state: ScreenState;
  readonly dismissed?: Step & { readonly reason: string };
}

export interface Journey {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly position: number;
  readonly screens: readonly string[];
}

/** By number: `S-2` before `S-10`. */
export const byNumber = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** The screens that count: the ones not set aside from the list. */
export const liveScreens = (screens: readonly Screen[]): Screen[] =>
  screens.filter((screen) => screen.dismissed === undefined).sort((a, b) => byNumber(a.id, b.id));

export interface ScreenCounts {
  readonly total: number;
  readonly validated: number;
  readonly withClient: number;
  readonly toReview: number;
}

/** "3 écrans validés sur 14, 1 chez Marie, 1 à relire". */
export function screenCounts(screens: readonly Screen[]): ScreenCounts {
  const live = liveScreens(screens);
  const count = (state: ScreenState) => live.filter((screen) => screen.state === state).length;
  return {
    total: live.length,
    validated: count("validated"),
    withClient: count("with_client"),
    toReview: count("to_review"),
  };
}

/** The journeys in their order, each with the number of its live screens (the window's sidebar). */
export function journeyLines(journeys: readonly Journey[], screens: readonly Screen[]) {
  const live = liveScreens(screens);
  return [...journeys]
    .sort((a, b) => a.position - b.position || byNumber(a.id, b.id))
    .map((journey) => ({
      id: journey.id,
      title: journey.title,
      description: journey.description,
      count: live.filter((screen) => screen.journey === journey.id).length,
    }));
}

/** The supports in the boards' order: first, then, the excluded ones. */
export const orderedSupports = (supports: readonly Support[]): Support[] =>
  [...supports].sort(
    (a, b) =>
      SUPPORT_PRIORITIES.indexOf(a.priority) - SUPPORT_PRIORITIES.indexOf(b.priority) ||
      SUPPORT_IDS.indexOf(a.id) - SUPPORT_IDS.indexOf(b.id),
  );

/** The width a support is drawn at when none is given (board FinDesignSupports). */
export const DEFAULT_WIDTHS: Readonly<Record<SupportId, number>> = {
  phone: 390,
  desktop: 1440,
  tablet: 768,
};

/** A support as the team sets it (KO-706, `design.setSupports`): its width is kept when left out. */
export interface SupportChange {
  readonly id: SupportId;
  readonly priority: SupportPriority;
  readonly clientValidates: boolean;
  readonly width?: number;
}

/**
 * The supports once the team's changes apply (KO-706). The supports not named stay as they are. Only one support comes
 * first: setting one first puts the one that was first next (`then`). When none is first any more, the first kept one
 * (in the order phone, desktop, tablet) becomes first. The client validates on no excluded support. Undefined when no
 * support would be kept: the screens need at least one.
 */
export function supportsAfter(
  current: readonly Support[],
  changes: readonly SupportChange[],
): Support[] | undefined {
  const firstNow = changes.find((change) => change.priority === "first")?.id;
  const ids = SUPPORT_IDS.filter(
    (id) => current.some((item) => item.id === id) || changes.some((item) => item.id === id),
  );
  const next: Support[] = ids.map((id) => {
    const change = changes.find((item) => item.id === id);
    const before = current.find((item) => item.id === id);
    const priority =
      change?.priority ??
      (before?.priority === "first" && firstNow && firstNow !== id
        ? "then"
        : (before?.priority as SupportPriority));
    const width = change?.width ?? before?.width ?? DEFAULT_WIDTHS[id];
    const clientValidates =
      priority !== "excluded" && (change?.clientValidates ?? before?.clientValidates ?? false);
    return { id, priority, width, clientValidates };
  });
  // Two named first: the earliest wins, the other comes next.
  let first = false;
  const once = next.map((support) => {
    if (support.priority !== "first") return support;
    if (first) return { ...support, priority: "then" as const };
    first = true;
    return support;
  });
  const kept = once.filter((support) => support.priority !== "excluded");
  if (kept.length === 0) return undefined;
  if (!first) {
    const promoted = kept[0]?.id;
    return orderedSupports(
      once.map((support) =>
        support.id === promoted ? { ...support, priority: "first" as const } : support,
      ),
    );
  }
  return orderedSupports(once);
}

/** Whether two lists of supports say the same (order aside). */
export const sameSupports = (a: readonly Support[], b: readonly Support[]): boolean =>
  a.length === b.length &&
  a.every((support) => {
    const other = b.find((item) => item.id === support.id);
    return (
      other !== undefined &&
      other.priority === support.priority &&
      other.width === support.width &&
      other.clientValidates === support.clientValidates
    );
  });

export type HowStepId = "system" | "list" | "screens" | "frozen";
export type HowStepState = "done" | "now" | "todo";

export interface HowFacts {
  readonly system: ProposalState | null;
  readonly list: ProposalState | null;
  readonly counts: ScreenCounts;
  readonly frozen: boolean;
}

/**
 * The four steps of `Comment se fait le Design`: `Design system`, `Liste des écrans`, `Écrans un par un`,
 * `Figé avec la version`. Each one is done once the client validated it (the screens: all of them), and the first one not done is
 * the one to do now.
 */
export function howSteps(facts: HowFacts): { id: HowStepId; state: HowStepState }[] {
  const done: Record<HowStepId, boolean> = {
    system: facts.frozen || facts.system === "validated",
    list: facts.frozen || facts.list === "validated",
    screens:
      facts.frozen || (facts.counts.total > 0 && facts.counts.validated === facts.counts.total),
    frozen: facts.frozen,
  };
  const ids: HowStepId[] = ["system", "list", "screens", "frozen"];
  const now = ids.find((id) => !done[id]);
  return ids.map((id) => ({ id, state: done[id] ? "done" : id === now ? "now" : "todo" }));
}

/** The first word of a person's name: "Marie" for "Marie Lefèvre". */
export const firstNameOf = (name: string): string => name.trim().split(/\s+/)[0] ?? "";
