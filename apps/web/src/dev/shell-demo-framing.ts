import type { ModuleHost } from "@koklo/shell";

/**
 * `framing.overview` for /dev/shell: the demo project at the start of its framing (board FinCadrageDossier), or with
 * `?framing=end` at its end (FinCadrageDossierFin).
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

function overview(end: boolean) {
  const stateOf = (id: string) =>
    !end || id === "versions" ? "todo" : id === "architecture" ? "dismissed" : "frozen";
  return {
    version: { number: "0.1.0", state: "framing" },
    deliverables: DELIVERABLES.map((id) => ({
      id,
      state: stateOf(id),
      suggested: !end && id === "functional",
    })),
    frozen: end ? 6 : 0,
    total: end ? 6 : 7,
    submittable: end,
  };
}

/** The host given, answering the framing's operation from the demo. */
export function withDemoFraming(host: ModuleHost, end: boolean): ModuleHost {
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) =>
      operation === "framing.overview"
        ? Promise.resolve(overview(end) as Output)
        : host.call<Output>(operation, input),
  };
}
