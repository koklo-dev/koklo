import { DELIVERABLE_LOOKS, DELIVERABLES, type Deliverable } from "@koklo/kit";

/**
 * The deliverables of a version's framing (boards FinCadrageDossier*), in the folder's order, and what their line in the
 * folder says. Pure: the API gives the facts, the screen gives the words.
 */
export const FRAMING_DELIVERABLES = DELIVERABLES;
export type FramingDeliverable = Deliverable;

/** Each deliverable's fixed icon and colour (the bottom of its tile's gradient), from the boards: the Kit's. */
export { DELIVERABLE_LOOKS };

/** The six squares of the folder's tile on the desktop (board FinBureauCadrage). */
export const FOLDER_COLORS = ["#2563eb", "#e8590c", "#7c3aed", "#334155", "#16a34a", "#db2777"];

/**
 * The spec kinds whose elements make the Functional spec "in progress": the minimal app of v0.1.0 (`feature`) while
 * `functional` is off, and the Functional module's groups and features (KO-403) while it is on. The other deliverables
 * say it themselves, through their module's `framing` participation (KO-1302).
 */
export const deliverableKinds = (
  functional: boolean,
): Readonly<Partial<Record<FramingDeliverable, readonly string[]>>> => ({
  functional: functional ? ["functional.group", "functional.feature"] : ["feature"],
});

export type DeliverableState = "todo" | "in_progress" | "frozen" | "dismissed";

export interface DeliverableLine {
  readonly id: FramingDeliverable;
  readonly state: DeliverableState;
  /** Koklo suggests starting with it. Nothing is locked: the order is free. */
  readonly suggested: boolean;
}

export interface FramingFacts {
  /** The rows of `version_deliverables` of the version; a deliverable with none is open. */
  readonly stored: readonly { readonly deliverable: string; readonly state: string }[];
  /** The deliverables that hold at least one element in the version. */
  readonly started: ReadonlySet<FramingDeliverable>;
  /** The state of the version (ADR 0003). */
  readonly versionState: string;
  /**
   * The deliverables an app writes, in the folder's order, among which Koklo suggests what to start with: the
   * Functional spec alone by default, then those whose module takes part in the framing (KO-1302).
   */
  readonly available?: readonly FramingDeliverable[];
}

/** A version the client has not been given yet: a frozen Functional spec makes it ready to submit. */
const BEFORE_SUBMISSION = new Set(["ideas", "framing", "changes_requested"]);

export function framingOf({
  stored,
  started,
  versionState,
  available = ["functional"],
}: FramingFacts) {
  const states = new Map(stored.map((row) => [row.deliverable, row.state]));
  const stateOf = (id: FramingDeliverable): DeliverableState => {
    const kept = states.get(id);
    return kept === "frozen" || kept === "dismissed"
      ? kept
      : started.has(id)
        ? "in_progress"
        : "todo";
  };
  // Koklo suggests one deliverable to start with, never locks the others: the first one still to do that an app
  // writes, in the folder's order (the Functional spec first, then Data, Architecture, Technical), KO-1302.
  const suggestion = FRAMING_DELIVERABLES.find(
    (id) => available.includes(id) && stateOf(id) === "todo",
  );
  const deliverables: DeliverableLine[] = FRAMING_DELIVERABLES.map((id) => {
    const state = stateOf(id);
    return { id, state, suggested: id === suggestion };
  });
  // What the desktop's tile counts: the deliverables to freeze, so neither Versions nor what was set aside.
  const counted = deliverables.filter(
    (line) => line.id !== "versions" && line.state !== "dismissed",
  );
  return {
    deliverables,
    frozen: counted.filter((line) => line.state === "frozen").length,
    total: counted.length,
    submittable: states.get("functional") === "frozen" && BEFORE_SUBMISSION.has(versionState),
  };
}
