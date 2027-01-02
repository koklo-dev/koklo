import type { ModuleHost } from "@koklo/shell";

/**
 * The Acceptance module's read for /dev/shell (KO-1001): `?open=acceptance` opens its window on v0.1.0 built (its 14
 * tickets done) with no campaign yet, on `Campagne proposée` (KO-1002: Koklo's 84 scenarios and 12 trials for Marie,
 * the test version from the Technical deliverable; the demo saves no change and opens nothing); `&acceptance=open` once campaign R-1 is open on the test
 * environment (the sidebar of board FinRecette: its six groups, 2 returns open, the report not ready); `&acceptance=notbuilt`
 * while 3 tickets are still open; `&acceptance=none` before any version is signed; `loading` never answers; `failed`
 * cannot read.
 */
export type AcceptanceDemo = "proposed" | "open" | "notbuilt" | "none" | "loading" | "failed";

const DEMOS: readonly AcceptanceDemo[] = ["open", "notbuilt", "none", "loading", "failed"];

export const acceptanceDemoOf = (value: string | null): AcceptanceDemo =>
  DEMOS.find((demo) => demo === value) ?? "proposed";

/** The six groups of board FinRecette, with their checks passed out of all. */
const GROUPS = [
  ["prestations", "Prestations", 9, 9],
  ["reservation", "Réservation d’un créneau", 39, 40],
  ["acompte", "Paiement de l’acompte", 15, 16],
  ["rappels", "Rappels", 9, 11],
  ["agenda", "Agenda du salon", 11, 12],
  ["connexion", "Connexion de l’équipe du salon", 7, 8],
] as const;

/** Marie's twelve trials, two per group, as Koklo proposes them for the board's project. */
const TRIALS = [
  ["prestations", "F-001", "Trouver une prestation et son prix"],
  ["prestations", "F-002", "Voir le détail d’une coupe"],
  ["reservation", "F-010", "Réserver un créneau samedi matin"],
  ["reservation", "F-012", "Changer l’heure d’un rendez-vous"],
  ["acompte", "F-016", "Payer l’acompte de 10 €"],
  ["acompte", "F-017", "Annuler et être remboursée"],
  ["rappels", "F-020", "Recevoir le rappel de la veille"],
  ["rappels", "F-021", "Annuler depuis le rappel"],
  ["agenda", "F-024", "Voir les rendez-vous du jour"],
  ["agenda", "F-025", "Bloquer une après-midi"],
  ["connexion", "F-027", "Se connecter comme coiffeuse"],
  ["connexion", "F-028", "Retrouver son mot de passe"],
] as const;

/** `acceptance.proposal` as the module answers it for the board's project, the proposal waiting. */
function proposalOf() {
  return {
    version: { number: "0.1.0", state: "construction" },
    built: true,
    openTickets: 0,
    openCampaign: null,
    nextKey: "R-1",
    proposal: {
      id: "5d1c3b9e-8a47-4f6e-9a0b-6f2d1e7c4b21",
      namedBy: "koklo",
      createdAt: "2027-02-24T16:20:00.000Z",
      scenarios: 84,
      groups: GROUPS.length,
      trials: TRIALS.map(([group, feature, title], index) => ({
        key: `E-${String(index + 1).padStart(2, "0")}`,
        number: index + 1,
        group: { id: group, title: GROUPS.find(([id]) => id === group)?.[1] ?? null },
        features: [feature],
        title,
        steps: ["Ouvrir la version de test", "Suivre le parcours"],
        expected: ["Tout se passe comme prévu"],
        minutes: index % 3 === 0 ? 5 : 3,
        state: "to_do",
        namedBy: "koklo",
      })),
    },
    groups: GROUPS.map(([id, title]) => ({
      id,
      title,
      features: TRIALS.filter(([group]) => group === id).map(([, feature, name]) => ({
        id: feature,
        title: name,
      })),
    })),
    defaults: {
      environment: { name: "Recette", url: "https://recette.portail-lumiere.fr" },
      repository: "atelier-lumiere/portail",
      commit: null,
      startsOn: "2027-02-25",
      endsOn: "2027-03-04",
    },
    client: "Marie",
    canManage: true,
  };
}

/** `acceptance.overview` as the module answers it for the board's project. */
function overviewOf(demo: AcceptanceDemo) {
  const base = {
    version: { number: "0.1.0", state: "construction" },
    tickets: { total: 14, done: 14 },
    built: true,
    proposal: { scenarios: 84, trials: TRIALS.length },
    campaign: null,
    groups: [],
    run: null,
    returns: { open: 0 },
    report: "not_ready",
    canManage: true,
  };
  if (demo === "none") return { ...base, version: null, built: false, proposal: null };
  if (demo === "notbuilt") {
    return { ...base, built: false, proposal: null, tickets: { total: 14, done: 11 } };
  }
  if (demo !== "open") return base;
  return {
    ...base,
    version: { number: "0.1.0", state: "acceptance" },
    proposal: null,
    campaign: {
      key: "R-1",
      number: 1,
      state: "open",
      startsOn: "2027-02-25",
      endsOn: "2027-03-03",
      environment: {
        name: "l’environnement de recette",
        url: "https://recette.portail-lumiere.fr",
      },
      repository: "atelier-lumiere/portail",
      commit: "a3f9c21e5b7d",
    },
    groups: GROUPS.map(([id, title, passed, total]) => ({
      id,
      title,
      passed,
      total,
      playedBy: ["ci", "client"],
    })),
    run: null,
    returns: { open: 2 },
  };
}

export function withDemoAcceptance(host: ModuleHost, demo: AcceptanceDemo): ModuleHost {
  const answer = <Output>(operation: string, input: unknown, next: ModuleHost["call"]) => {
    if (!operation.startsWith("acceptance.")) return next<Output>(operation, input);
    if (demo === "loading") return new Promise<Output>(() => undefined);
    if (demo === "failed") return Promise.reject(new Error("The demo cannot read the acceptance."));
    if (operation === "acceptance.overview") return Promise.resolve(overviewOf(demo) as Output);
    if (operation === "acceptance.proposal") return Promise.resolve(proposalOf() as Output);
    // Editing the trials and opening the campaign are not played in the demo: the board's state stays as it is.
    return Promise.reject(new Error("The demo changes no campaign."));
  };
  const read = host.read?.bind(host);
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) =>
      answer<Output>(operation, input, host.call.bind(host)),
    ...(read
      ? {
          read: <Output>(operation: string, input: unknown) =>
            answer<Output>(operation, input, read),
        }
      : {}),
  };
}
