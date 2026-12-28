/** Pure rules of the Functional spec: the two element kinds and their numbering. */

export const GROUP_KIND = "functional.group";
export const FEATURE_KIND = "functional.feature";

export interface Criterion {
  readonly id: string;
  readonly text: string;
}

export interface Group {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly position: number;
}

export interface Feature {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  readonly summary: string;
  readonly description: string;
  readonly criteria: readonly Criterion[];
  readonly nextCriterion?: number;
  readonly addedIn?: string;
  readonly source?: { readonly page: string; readonly version: number };
  /** Set on what Koklo proposed; `toReview` goes away once a person keeps it (KO-405). */
  readonly proposedBy?: "koklo";
  readonly toReview?: true;
  /** How a person reviewed it (KO-502): accepted as it was, or modified. None on a proposal kept before it existed. */
  readonly reviewed?: Reviewed;
  /** Why Koklo proposed it (KO-503): one or two sentences. None on what a person wrote or on older proposals. */
  readonly proposedWhy?: string;
}

export type Reviewed = "accepted" | "modified";

/** The longest reason Koklo may give for a proposal: what the feature's file allows (`FUNCTIONAL_WHY_MAX`). */
export const WHY_MAX = 600;

/** Lower case, without accents, one kind of apostrophe: "Rembourse" finds "Remboursée", "l'e" finds "l’e". */
export const foldText = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\u2019/g, "'")
    .toLowerCase();

/** Whether the words are in the feature's number, title, summary or one of its criteria, case and accents aside. */
export function matches(
  feature: Pick<Feature, "id" | "title" | "summary" | "criteria">,
  words: string,
): boolean {
  const wanted = foldText(words);
  return [feature.id, feature.title, feature.summary, ...feature.criteria.map((item) => item.text)]
    .map(foldText)
    .some((text) => text.includes(wanted));
}

const numberOf = (id: string): number => Number(id.replace(/^\D+/, "")) || 0;
const highest = (ids: readonly string[]) => ids.reduce((max, id) => Math.max(max, numberOf(id)), 0);

export const byNumber = (a: { readonly id: string }, b: { readonly id: string }) =>
  numberOf(a.id) - numberOf(b.id);

/** `F-001`, `F-002`…: after the highest number the project ever gave, so none is given twice. */
export const nextFeatureId = (used: readonly string[]): string =>
  `F-${String(highest(used) + 1).padStart(3, "0")}`;

/**
 * The number the next criterion takes: after every number the feature ever gave. `stored` is the mark kept on the
 * feature when its highest criteria were removed.
 */
export const nextCriterionNumber = (
  criteria: readonly { readonly id: string }[],
  stored = 1,
): number => Math.max(stored, highest(criteria.map((item) => item.id)) + 1);

/**
 * The criteria as they are stored, in the order sent. One sent without a number (by an agent), or with a number the
 * feature no longer has, takes a new one. `nextCriterion` is kept only when the criteria no longer tell it.
 */
export function numbered(
  sent: readonly { readonly id?: string | undefined; readonly text: string }[],
  current: { readonly criteria: readonly Criterion[]; readonly nextCriterion?: number } = {
    criteria: [],
  },
): { criteria: Criterion[]; nextCriterion?: number } {
  const known = new Set(current.criteria.map((item) => item.id));
  const mark = nextCriterionNumber(current.criteria, current.nextCriterion);
  const keeps = (id: string) => known.has(id) || numberOf(id) >= mark;
  const given = sent.flatMap((item) => (item.id && keeps(item.id) ? [{ id: item.id }] : []));
  let next = nextCriterionNumber(given, mark);
  const criteria = sent.map((item) => ({
    id: item.id && keeps(item.id) ? item.id : `C${next++}`,
    text: item.text,
  }));
  return next > nextCriterionNumber(criteria) ? { criteria, nextCriterion: next } : { criteria };
}
