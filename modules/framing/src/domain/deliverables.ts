/**
 * The deliverables of a version's framing (boards FinCadrageDossier*), in the folder's order, and what their line in the
 * folder says. Pure: the API gives the facts, the screen gives the words.
 */
export const FRAMING_DELIVERABLES = [
  "functional",
  "data",
  "architecture",
  "technical",
  "security",
  "design",
  "quality",
  "versions",
] as const;
export type FramingDeliverable = (typeof FRAMING_DELIVERABLES)[number];

/** Each deliverable's fixed icon and colour (the bottom of its tile's gradient), from the boards. */
export const DELIVERABLE_LOOKS: Readonly<
  Record<FramingDeliverable, { readonly icon: string; readonly color: string }>
> = {
  functional: { icon: "checklist", color: "#1e40af" },
  data: { icon: "database", color: "#c2410c" },
  architecture: { icon: "account_tree", color: "#3f4a5a" },
  technical: { icon: "terminal", color: "#262a33" },
  security: { icon: "shield", color: "#047857" },
  design: { icon: "palette", color: "#e11d48" },
  quality: { icon: "fact_check", color: "#0e7490" },
  versions: { icon: "sell", color: "#d9363e" },
};

/** The six squares of the folder's tile on the desktop (board FinBureauCadrage). */
export const FOLDER_COLORS = ["#2563eb", "#e8590c", "#7c3aed", "#334155", "#16a34a", "#db2777"];

/**
 * The spec kinds whose elements make a deliverable "in progress". The Functional spec is the minimal app of v0.1.0
 * (`feature`) while `functional` is off, and the Functional module's groups and features (KO-403) while it is on. The
 * other deliverables have no element yet.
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
}

/** A version the client has not been given yet: a frozen Functional spec makes it ready to submit. */
const BEFORE_SUBMISSION = new Set(["ideas", "framing", "changes_requested"]);

export function framingOf({ stored, started, versionState }: FramingFacts) {
  const states = new Map(stored.map((row) => [row.deliverable, row.state]));
  const deliverables: DeliverableLine[] = FRAMING_DELIVERABLES.map((id) => {
    const kept = states.get(id);
    const state: DeliverableState =
      kept === "frozen" || kept === "dismissed" ? kept : started.has(id) ? "in_progress" : "todo";
    // Later sprints add their own rule; for now Koklo only suggests the Functional spec, while it is not started.
    return { id, state, suggested: id === "functional" && state === "todo" };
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
