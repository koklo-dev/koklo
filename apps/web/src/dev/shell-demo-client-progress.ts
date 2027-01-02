import type { ModuleHost } from "@koklo/shell";
import { DEPOSIT, GROUPS } from "./shell-demo-functional.ts";

/**
 * Marie's `Avancement` on /dev/shell?who=marie&stage=construction (KO-912, boards FinMarieAvancement,
 * FinMarieAvancementGroupe, FinMarieAvancementFonctionnalite, FinMarieAvancementSombre): v0.1.0 signed on 9 February,
 * its tickets in two sprints until 24 February, 17 features ready out of 28. There is no API: the host answers
 * `tickets.progress` from this data (the Functional spec's six groups of the demo), and a change she asks holds until
 * the page is reloaded.
 */

/** Each group's features' readiness, in order, as the boards draw them: R ready, B being built, C to come. */
const READINESS: Readonly<Record<string, string>> = {
  prestations: "RRR",
  reservation: "BBBRRRRBRCRC",
  paiement: "BCCC",
  rappels: "RRR",
  agenda: "RRRB",
  connexion: "RR",
};
const STATE = { R: "ready", B: "building", C: "coming" } as const;

/** "Choisir un créneau" and its three criteria (board FinMarieAvancementFonctionnalite). */
const CRITERIA: Readonly<Record<string, readonly string[]>> = {
  "Choisir un créneau": [
    "Un clic réserve le créneau pendant 10 minutes.",
    "Ça marche aussi sur téléphone.",
    "Un message clair s’affiche en cas d’erreur.",
  ],
  "Payer un acompte": DEPOSIT,
};

function criteriaOf(title: string, count: number): string[] {
  const known = CRITERIA[title];
  return known
    ? [...known]
    : Array.from({ length: count }, (_, index) => `${title} : point ${index + 1}.`);
}

type Readiness = "ready" | "building" | "coming";

/** The demo's answer to `tickets.progress` (the Tickets module's `ProgressRead`: a module is never imported here). */
export function demoProgress() {
  const groups = GROUPS.map(([id, title, description, lines]) => {
    const states = READINESS[id] ?? "";
    const features = lines.map(([name, summary, count], index) => ({
      title: name,
      summary,
      criteria: criteriaOf(name, count),
      state: STATE[(states[index] ?? "C") as keyof typeof STATE] as Readiness,
    }));
    const ready = features.filter((feature) => feature.state === "ready").length;
    const state: Readiness =
      ready === features.length
        ? "ready"
        : features.every((feature) => feature.state === "coming")
          ? "coming"
          : "building";
    return { id, title, description, ready, total: features.length, state, features };
  });
  return {
    version: "0.1.0",
    brokenDown: true,
    current: "construction" as const,
    steps: {
      idea: "2027-02-02T10:00:00.000Z",
      preparation: "2027-02-06T10:00:00.000Z",
      validation: "2027-02-09T10:00:00.000Z",
      construction: "2027-02-24",
      trials: "2027-02-25",
      trialsEnd: null,
      live: "2027-03-04",
    },
    features: {
      ready: groups.reduce((sum, group) => sum + group.ready, 0),
      total: groups.reduce((sum, group) => sum + group.total, 0),
    },
    groups,
    canRequest: true,
  };
}

/** The host given, answering her `Avancement` from the demo. */
export function withDemoProgress(host: ModuleHost): ModuleHost {
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) =>
      operation === "tickets.progress"
        ? Promise.resolve(demoProgress() as Output)
        : host.call<Output>(operation, input),
  };
}
