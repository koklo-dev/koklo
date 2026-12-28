import type { ModuleHost } from "@koklo/shell";

/**
 * `framing.overview` for /dev/shell: the demo project at the start of its framing (board FinCadrageDossier), or with
 * `?framing=end` at its end (FinCadrageDossierFin, FinCadrageBureau, FinCadrageEcarte), and with the Functional spec
 * frozen (`&spec=frozen`, FinCadrageFige).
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

export function demoOverview(end: boolean, frozen = false) {
  const stateOf = (id: string) => {
    if (id === "versions") return "todo";
    if (end) return id === "architecture" ? "dismissed" : "frozen";
    return frozen && id === "functional" ? "frozen" : "todo";
  };
  return {
    version: { number: "0.1.0", state: "framing", signed: false },
    deliverables: DELIVERABLES.map((id) => ({
      id,
      state: stateOf(id),
      suggested: !end && !frozen && id === "functional",
      ...(stateOf(id) === "todo"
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
    functional: end || frozen ? { features: 28, criteria: 72 } : null,
  };
}

/** The host given, answering the framing's operation from the demo. */
export function withDemoFraming(host: ModuleHost, end: boolean, frozen = false): ModuleHost {
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) =>
      operation === "framing.overview"
        ? Promise.resolve(demoOverview(end, frozen) as Output)
        : host.call<Output>(operation, input),
  };
}
