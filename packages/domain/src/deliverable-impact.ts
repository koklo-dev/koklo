import { DELIVERABLE_DEPENDENCIES, type DeliverableKey } from "./deliverables.ts";

/**
 * Upstream impact (TK-100 batch C, B1): when a source changes, the deliverables that depend on it, step by step, are to
 * be reviewed. Pure rules, without reads or clock.
 */
export type SourceNode = "idea" | DeliverableKey;

/** Sources of each deliverable: the Features deliverable reads the idea folder, the others their B1 upstream (a single table). */
export const DELIVERABLE_SOURCES: Readonly<Record<DeliverableKey, readonly SourceNode[]>> = {
  ...DELIVERABLE_DEPENDENCIES,
  functional: ["idea"],
};

/**
 * Deliverables made stale by the change of these sources: their dependents, direct or not, in graph order.
 */
export function staleLivrables(changed: readonly SourceNode[]): DeliverableKey[] {
  const stale = new Set<SourceNode>();
  const keys = Object.keys(DELIVERABLE_SOURCES) as DeliverableKey[];
  let grew = true;
  while (grew) {
    grew = false;
    for (const key of keys) {
      const touched = DELIVERABLE_SOURCES[key].some(
        (source) => changed.includes(source) || stale.has(source),
      );
      if (touched && !stale.has(key)) {
        stale.add(key);
        grew = true;
      }
    }
  }
  return keys.filter((key) => stale.has(key));
}

/** Fingerprint of an idea folder: version of each page (`idea_versions.pages_versions`), key = page identifier. */
export type PagesVersions = Readonly<Record<string, number>>;

export interface IdeaPagesDiff {
  added: string[];
  modified: string[];
  removed: string[];
  /** Added, changed or removed pages. */
  changedPages: number;
}

/** Difference between two idea versions; lists sorted by page identifier. */
export function ideaPagesDiff(from: PagesVersions, to: PagesVersions): IdeaPagesDiff {
  const has = (versions: PagesVersions, slug: string) => Object.hasOwn(versions, slug);
  const sorted = (list: string[]) => list.sort();
  const added = sorted(Object.keys(to).filter((slug) => !has(from, slug)));
  const modified = sorted(
    Object.keys(to).filter((slug) => has(from, slug) && from[slug] !== to[slug]),
  );
  const removed = sorted(Object.keys(from).filter((slug) => !has(to, slug)));
  return {
    added,
    modified,
    removed,
    changedPages: added.length + modified.length + removed.length,
  };
}
