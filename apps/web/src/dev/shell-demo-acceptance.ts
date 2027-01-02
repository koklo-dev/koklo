import type { ModuleHost } from "@koklo/shell";

/**
 * The Acceptance module's read for /dev/shell (KO-1001): `?open=acceptance` opens its window on v0.1.0 built (its 14
 * tickets done) with no campaign yet, on `Campagne proposée`; `&acceptance=open` once campaign R-1 is open on the test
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

/** `acceptance.overview` as the module answers it for the board's project. */
function overviewOf(demo: AcceptanceDemo) {
  const base = {
    version: { number: "0.1.0", state: "construction" },
    tickets: { total: 14, done: 14 },
    built: true,
    proposal: null,
    campaign: null,
    groups: [],
    returns: { open: 0 },
    report: "not_ready",
    canManage: true,
  };
  if (demo === "none") return { ...base, version: null, built: false };
  if (demo === "notbuilt") return { ...base, built: false, tickets: { total: 14, done: 11 } };
  if (demo !== "open") return base;
  return {
    ...base,
    version: { number: "0.1.0", state: "acceptance" },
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
    returns: { open: 2 },
  };
}

export function withDemoAcceptance(host: ModuleHost, demo: AcceptanceDemo): ModuleHost {
  const answer = <Output>(operation: string, input: unknown, next: ModuleHost["call"]) => {
    if (!operation.startsWith("acceptance.")) return next<Output>(operation, input);
    if (demo === "loading") return new Promise<Output>(() => undefined);
    if (demo === "failed") return Promise.reject(new Error("The demo cannot read the acceptance."));
    if (operation === "acceptance.overview") return Promise.resolve(overviewOf(demo) as Output);
    // Opening the campaign is not played in the demo: the board's state stays as it is.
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
