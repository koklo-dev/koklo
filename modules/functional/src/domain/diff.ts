/**
 * What changes in the Functional spec from one version to another (KO-607, `diffResolved` of ADR 0003): the features of
 * each version's resolved content compared one by one. Pure; the operation reads the two contents and the groups.
 */
import type { VersionDiffChange, VersionDiffLine } from "@koklo/kit";
import { byNumber, type Feature } from "./spec.ts";

type Compared = Pick<Feature, "id" | "group" | "title" | "summary" | "description" | "criteria">;

/** Who asked for a feature planned in the version compared to (a change request), and when. */
export interface Requested {
  readonly by: string | null;
  readonly at: string;
}

const linesOf = (feature: Compared, mark: VersionDiffLine["mark"]): VersionDiffLine[] =>
  feature.criteria.map((criterion) => ({ id: criterion.id, text: criterion.text, mark }));

/** The fields of its own a feature changed, besides its criteria. */
function fieldsOf(before: Compared, after: Compared): VersionDiffChange["what"]["fields"] {
  return [
    ...(before.title === after.title ? [] : (["title"] as const)),
    ...(before.summary === after.summary ? [] : (["summary"] as const)),
    ...(before.description === after.description ? [] : (["description"] as const)),
    ...(before.group === after.group ? [] : (["part"] as const)),
  ];
}

/**
 * The two columns of a modified feature: its changed title and summary first, then its criteria. A criterion rewritten
 * is struck in the first column and new in the second, one removed is struck only, one added is new only.
 */
function columnsOf(before: Compared, after: Compared) {
  const was = new Map(before.criteria.map((criterion) => [criterion.id, criterion.text]));
  const now = new Map(after.criteria.map((criterion) => [criterion.id, criterion.text]));
  const own = (field: "title" | "summary", mark: "removed" | "added", from: Compared) =>
    before[field] === after[field] || from[field] === ""
      ? []
      : [{ id: field, text: from[field], mark }];
  const left: VersionDiffLine[] = [
    ...own("title", "removed", before),
    ...own("summary", "removed", before),
    ...before.criteria.map((criterion) => ({
      id: criterion.id,
      text: criterion.text,
      mark: now.get(criterion.id) === criterion.text ? ("same" as const) : ("removed" as const),
    })),
  ];
  const right: VersionDiffLine[] = [
    ...own("title", "added", after),
    ...own("summary", "added", after),
    ...after.criteria.map((criterion) => ({
      id: criterion.id,
      text: criterion.text,
      mark: was.get(criterion.id) === criterion.text ? ("same" as const) : ("added" as const),
    })),
  ];
  const changed = new Set([
    ...before.criteria.filter((item) => now.get(item.id) !== item.text).map((item) => item.id),
    ...after.criteria.filter((item) => was.get(item.id) !== item.text).map((item) => item.id),
  ]).size;
  return { left, right, changed };
}

/**
 * The changes from `before` (the content of the version compared from) to `after` (the version whose changes are read):
 * new features, modified ones with what changed, retired ones; unchanged features are left out. Sorted by group, in
 * the order `groupRank` gives, then by number.
 */
export function diffFeatures(
  before: readonly Compared[],
  after: readonly Compared[],
  options: {
    readonly groupTitle: (id: string) => string;
    readonly groupRank: (id: string) => number;
    readonly requested: ReadonlyMap<string, Requested>;
    readonly open: (id: string, side: "from" | "to") => { app: string; path: string };
  },
): VersionDiffChange[] {
  const was = new Map(before.map((feature) => [feature.id, feature]));
  const now = new Map(after.map((feature) => [feature.id, feature]));
  const common = (feature: Compared, side: "from" | "to") => ({
    id: feature.id,
    title: feature.title,
    part: { id: feature.group, title: options.groupTitle(feature.group) },
    requested: side === "to" ? (options.requested.get(feature.id) ?? null) : null,
    open: options.open(feature.id, side),
  });
  const changes: VersionDiffChange[] = [];
  for (const feature of after) {
    const old = was.get(feature.id);
    if (!old) {
      changes.push({
        ...common(feature, "to"),
        change: "new",
        what: {
          unit: "criterion",
          changed: feature.criteria.length,
          of: feature.criteria.length,
          fields: [],
        },
        before: null,
        after: linesOf(feature, "added"),
      });
      continue;
    }
    const fields = fieldsOf(old, feature);
    const { left, right, changed } = columnsOf(old, feature);
    if (fields.length === 0 && changed === 0) continue;
    changes.push({
      ...common(feature, "to"),
      change: "modified",
      what: { unit: "criterion", changed, of: feature.criteria.length, fields },
      before: left,
      after: right,
    });
  }
  for (const feature of before) {
    if (now.has(feature.id)) continue;
    changes.push({
      ...common(feature, "from"),
      change: "retired",
      what: {
        unit: "criterion",
        changed: feature.criteria.length,
        of: feature.criteria.length,
        fields: [],
      },
      before: linesOf(feature, "removed"),
      after: null,
    });
  }
  return changes.sort(
    (a, b) => options.groupRank(a.part.id) - options.groupRank(b.part.id) || byNumber(a, b),
  );
}
