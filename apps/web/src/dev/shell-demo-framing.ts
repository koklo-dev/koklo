import type { ModuleHost } from "@koklo/shell";

/**
 * `framing.overview` for /dev/shell: the demo project at the start of its framing (board FinCadrageDossier), or with
 * `?framing=end` at its end (FinCadrageDossierFin, FinCadrageBureau, FinCadrageEcarte), and with the Functional spec
 * frozen (`&spec=frozen`, FinCadrageFige). With `&spec=written` the Functional spec is in progress, Koklo's 28 proposals
 * to review (the Review suggested under it, KO-504), and with `&spec=reviewed` in progress, all of them reviewed.
 */
const DELIVERABLES = [
  "functional",
  "data",
  "architecture",
  "technical",
  "security",
  "design",
  "quality",
  "versions",
];

/** Awa froze or set aside on the boards' 4 February. */
const changed = (reason: string | null) => ({ by: "Awa", at: "2027-02-04T10:00:00Z", reason });

/** What the Functional spec holds before it is frozen: nothing yet, Koklo's proposals to review, or all reviewed. */
export type DemoWritten = "none" | "proposed" | "reviewed";

/** `?spec=` as the framing reads it. */
export const writtenOf = (spec: string | null): DemoWritten =>
  spec === "written" ? "proposed" : spec === "reviewed" ? "reviewed" : "none";

export function demoOverview(end: boolean, frozen = false, written: DemoWritten = "none") {
  const stateOf = (id: string) => {
    if (id === "versions") return "todo";
    if (end) return id === "architecture" ? "dismissed" : "frozen";
    if (id !== "functional") return "todo";
    return frozen ? "frozen" : written === "none" ? "todo" : "in_progress";
  };
  return {
    version: { number: "0.1.0", state: "framing", signed: false },
    deliverables: DELIVERABLES.map((id) => ({
      id,
      state: stateOf(id),
      suggested: stateOf(id) === "todo" && id === "functional",
      ...(stateOf(id) === "todo" || stateOf(id) === "in_progress"
        ? {}
        : {
            changed: changed(
              stateOf(id) === "dismissed"
                ? "le site reste simple, un seul serveur et une base"
                : null,
            ),
          }),
    })),
    frozen: end ? 6 : frozen ? 1 : 0,
    total: end ? 6 : 7,
    submittable: end || frozen,
    canManage: true,
    client: "Marie",
    toReview: !end && !frozen && written === "proposed" ? 28 : 0,
    functional: end || frozen ? { groups: 6, features: 28, criteria: 72 } : null,
  };
}

/** The host given, answering the framing's operation from the demo. */
export function withDemoFraming(
  host: ModuleHost,
  end: boolean,
  frozen = false,
  written: DemoWritten = "none",
): ModuleHost {
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) =>
      operation === "framing.overview"
        ? Promise.resolve(demoOverview(end, frozen, written) as Output)
        : host.call<Output>(operation, input),
  };
}
