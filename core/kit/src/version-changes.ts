import { z } from "zod";
import type { ReviewableDeliverable } from "./review.ts";

/**
 * The changes of a version (KO-607, ADR 0003 "Diff, review and change requests"): what changes from one version to
 * another, element by element, each deliverable giving its own part. A module whose deliverable holds versioned elements
 * declares `versionChanges` in its definition, with the read that gives its part of the diff of two resolved versions
 * (signed ones read from their snapshot) and, when the client's change requests can be planned in a version, the read
 * that says which of its elements a version holds because she asked for them. `versions.diff` and `versions.elements`
 * ask the declared modules only, through the operations pipeline, so a deliverable joins without the Versions module
 * changing.
 */
export interface VersionChangesParticipation {
  /** The deliverable whose elements it compares (`functional`). */
  readonly deliverable: ReviewableDeliverable;
  /** The module's own read operation, input `versionDiffInput`, output `versionDiffOutput`. */
  readonly diff: string;
  /** Its read of the elements planned in a version at the client's request, input `versionRequestsInput`, output `versionRequestsOutput`. */
  readonly requested?: string;
}

const VersionNumber = z.string().trim().max(32);

export const versionDiffInput = z.object({
  projectId: z.uuid(),
  /** The version compared from (`0.1.0` or `v0.1.0`), usually the one just below `to`. */
  from: VersionNumber,
  /** The version whose changes are read (`0.2.0`). */
  to: VersionNumber,
});

/**
 * One line of an element on the before/after page: an item it holds (a criterion), or one of its own fields when it
 * changed (`title`, `summary`). `removed`: in the version before only, struck; `added`: in the version after only.
 */
export const versionDiffLine = z.object({
  /** `C2`, `F-008`, `title`, `summary`. */
  id: z.string(),
  text: z.string(),
  mark: z.enum(["same", "removed", "added"]),
});

export type VersionDiffLine = z.output<typeof versionDiffLine>;

/** One side of a screen's mockup on the before/after page (KO-810): its main support's document at a version. */
export const versionDiffMockup = z.object({
  support: z.enum(["phone", "desktop", "tablet"]),
  /** The support's width its document is laid out at (390 for a phone). */
  width: z.number().int().min(1).max(4000),
  /** Its HTML, sanitized; null when too large to show. */
  html: z.string().nullable(),
  /** The page's address in the desktop's browser bar; null for none. */
  address: z.string().nullable(),
  revision: z.number().int(),
});

/** An element that changes between the two versions: new in `to`, modified, or retired from it. */
export const versionDiffChange = z.object({
  /** `F-020`. */
  id: z.string(),
  /** Its title in `to`, or in `from` when retired. */
  title: z.string(),
  /** Where it sits in its deliverable (a group of the Functional spec, a journey of the Design), by its id and title. */
  part: z.object({ id: z.string(), title: z.string() }),
  change: z.enum(["new", "modified", "retired"]),
  /**
   * What changes, counted: the items it holds (`unit`: the criteria of a feature, the features a screen serves), how
   * many of them changed, and its own fields that changed.
   */
  what: z.object({
    /** `line`: the lines of an engine deliverable's item (its sheet's rows and its table's rows, KO-1302). */
    unit: z.enum(["criterion", "feature", "line"]),
    /** Items added, removed or rewritten; all of them for a new or retired element. */
    changed: z.number().int().min(0),
    /** The items it holds in `to` (in `from` once retired). */
    of: z.number().int().min(0),
    /**
     * Its own fields that changed: a feature's `title`, `summary`, `description`, `part` (its group); a screen's
     * `title`, `purpose`, `journey`, `states` (to code), `data` (shown) and `notes` (per support).
     */
    fields: z.array(
      z.enum([
        "title",
        "summary",
        "description",
        "part",
        "purpose",
        "journey",
        "states",
        "data",
        "notes",
        // A screen whose mockup changed (KO-810).
        "mockup",
        // Anything else an engine deliverable's item holds (KO-1302).
        "content",
      ]),
    ),
  }),
  /** Its lines in `from`; null when new. */
  before: z.array(versionDiffLine).nullable(),
  /** Its lines in `to`; null when retired. */
  after: z.array(versionDiffLine).nullable(),
  /** The client asked for it (a change request planned in `to`): who (a display name; null once erased) and when. */
  requested: z.object({ by: z.string().nullable(), at: z.string() }).nullable(),
  /** The window and page of its sheet, as it is in `to` (in `from` once retired). */
  open: z.object({ app: z.string(), path: z.string() }),
  /**
   * A screen's mockup on each side (KO-810), drawn side by side on the before/after page: its main support's HTML
   * document, sanitized by the module that stores it, rendered only in a frame without scripts or origin. A side is null
   * where the screen is not drawn (or not in that version). Left out for an element that has no mockup.
   */
  mockup: z
    .object({
      before: versionDiffMockup.nullable(),
      after: versionDiffMockup.nullable(),
    })
    .optional(),
});

export type VersionDiffChange = z.output<typeof versionDiffChange>;

export const versionDiffOutput = z.object({
  /** `0.1.0`. */
  from: z.string(),
  /** `0.2.0`. */
  to: z.string(),
  /** By part, then by number. */
  changes: z.array(versionDiffChange),
});

export type VersionDiff = z.output<typeof versionDiffOutput>;

export const versionRequestsInput = z.object({
  projectId: z.uuid(),
  /** `0.2.0` or `v0.2.0`. */
  version: VersionNumber,
});

export const versionRequestsOutput = z.object({
  /** The elements the version holds because the client asked for them, each with who asked and when. */
  requested: z.array(
    z.object({
      /** `F-020`. */
      id: z.string(),
      /** A display name; null once erased. */
      by: z.string().nullable(),
      at: z.string(),
    }),
  ),
});

export type VersionRequests = z.output<typeof versionRequestsOutput>;
