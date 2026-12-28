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

/** `C1`, `C2`…: after the highest number of the feature's criteria. */
export const nextCriterionId = (criteria: readonly { readonly id: string }[]): string =>
  `C${highest(criteria.map((item) => item.id)) + 1}`;

/** Gives a number to the criteria that have none (sent without one by an agent), keeping the order. */
export function numbered(
  criteria: readonly { readonly id?: string | undefined; readonly text: string }[],
): Criterion[] {
  const known = criteria.flatMap((item) => (item.id ? [{ id: item.id }] : []));
  return criteria.map((item) => {
    if (item.id) return { id: item.id, text: item.text };
    const id = nextCriterionId(known);
    known.push({ id });
    return { id, text: item.text };
  });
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
