/** Pure rules of the Functional spec: the two element kinds, numbering, and what a version holds. */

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

const parts = (number: string) => number.replace(/^v/, "").split(".").map(Number);

/** Negative when `a` is a lower version than `b`. */
export function compareNumbers(a: string, b: string): number {
  const [left, right] = [parts(a), parts(b)];
  return (
    (left[0] ?? 0) - (right[0] ?? 0) ||
    (left[1] ?? 0) - (right[1] ?? 0) ||
    (left[2] ?? 0) - (right[2] ?? 0)
  );
}

/** Whether a version holds an element (ADR 0003): planned for it or a lower one; "Later" is in none. */
export const isIn = (plannedFor: string | null, version: string): boolean =>
  plannedFor !== null && compareNumbers(plannedFor, version) <= 0;
