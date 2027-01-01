import { defineTable, integer, json, person, text, timestamp, uuid } from "@koklo/kit";

/**
 * A step a drawer reports (`A lu la charte validée`), in its own words: done, the one it is on, or one still to come
 * (KO-804); `at` is when it was last reported.
 */
export interface DrawingStep {
  readonly label: string;
  readonly state?: "done" | "current" | "next";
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
    /**
     * The token's name when the session was launched ("Claude Code · poste de Léa", KO-804): the team reads who draws
     * without reading another person's tokens.
     */
    agentName: text().optional(),
    /** Who launched it (the "start drawing" button); erased with her. */
    startedBy: person().optional(),
    /**
     * A retouch asked of the drawer (KO-807, "Envoyer à l'agent"): the person's words, the element selected (its
     * `data-k`) if any, and the revision the drawer starts from. Null for a whole drawing.
     */
    request: text().optional(),
    requestElement: text().optional(),
    fromRevision: integer().optional(),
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
 * answer replies to. A word is its author's own and goes with her when she is erased. `kind` is `word` for a pinned
 * word or an answer, `change` for the change the client asked on a revision she was sent (KO-808, "Demander un
 * changement"), which is pinned nowhere: no support, no element, no point.
 */
export const mockupsComments = defineTable(
  "mockups_comments",
  {
    projectId: uuid(),
    screen: text(),
    revision: integer(),
    kind: text().default("word"),
    /** The support it is pinned on; null for a change request. */
    support: text().optional(),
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
