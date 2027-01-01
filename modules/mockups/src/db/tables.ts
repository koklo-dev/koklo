import { defineTable, integer, json, person, text, timestamp, uuid } from "@koklo/kit";

/** A step a drawer reports ("read the validated charte"), in its own words, and when (KO-804). */
export interface DrawingStep {
  readonly label: string;
  readonly at: string;
}

/**
 * The drawing sessions of a screen (sprint 8 decisions, KO-801's migration, used from KO-804): a local agent (one of the
 * person's agent tokens, KO-709) or Koklo draws a screen. "L'agent dessine" is a session, not a state of the spec, so a
 * failed or abandoned session leaves the screen as it was. `state` is `running`, `pushed`, `failed` or `abandoned`;
 * `drawer` is `agent` or `koklo`.
 */
export const mockupsDrawings = defineTable(
  "mockups_drawings",
  {
    projectId: uuid(),
    /** The screen drawn (`S-06`). */
    screen: text(),
    drawer: text(),
    /** The agent token the session waits for; null when Koklo draws. */
    tokenId: uuid().optional(),
    /** Who launched it (the "start drawing" button); erased with her. */
    startedBy: person().optional(),
    steps: json<DrawingStep[]>(),
    state: text(),
    startedAt: timestamp(),
    endedAt: timestamp().optional(),
  },
  { indexes: [{ columns: ["organizationId", "projectId", "screen"] }] },
);

/**
 * The words pinned on a screen's mockup and their answers (sprint 8 decisions, KO-801's migration, used from KO-809): on
 * a revision and a support, on an element (`data-k`) or a point, by the client or the team; `parentId` is the word an
 * answer replies to. A word is its author's own and goes with her when she is erased.
 */
export const mockupsComments = defineTable(
  "mockups_comments",
  {
    projectId: uuid(),
    screen: text(),
    revision: integer(),
    support: text(),
    /** The element's `data-k`; null for a point. */
    elementKey: text().optional(),
    /** Where on the support, in its own px, when no element is there. */
    point: json<{ x: number; y: number }>().optional(),
    authorId: person().optional(),
    text: text(),
    parentId: uuid().optional(),
    resolvedAt: timestamp().optional(),
    resolvedBy: person().optional(),
  },
  { indexes: [{ columns: ["organizationId", "projectId", "screen"] }] },
);
