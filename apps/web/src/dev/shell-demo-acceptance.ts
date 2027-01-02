import type { ModuleHost } from "@koklo/shell";
import { notesOf } from "./shell-demo-acceptance-notes.ts";
import { reportOf } from "./shell-demo-acceptance-report.ts";
import {
  classificationOf,
  DEPOSIT,
  depositTrialOf,
  REMINDER,
  reminderClassification,
  returnOf,
  returnsOf,
} from "./shell-demo-acceptance-returns.ts";

/**
 * The Acceptance module's read for /dev/shell (KO-1001): `?open=acceptance` opens its window on v0.1.0 built (its 14
 * tickets done) with no campaign yet, on `Campagne proposée` (KO-1002: Koklo's 84 scenarios and 12 trials for Marie,
 * the test version from the Technical deliverable; the demo saves no change and opens nothing); `&acceptance=open` once
 * campaign R-1 is open on the test environment (board FinRecette: its six groups, 90 checks passed out of 96, 5 trials
 * of Marie to play and 1 blocking defect, KO-1004); `&acceptance=ready` once everything is played (FinRecettePret);
 * `&acceptance=group` on Rappels' checks (FinRecetteParcours); `&acceptance=feature` on F-016's scenarios
 * (FinRecetteScenarios); `&acceptance=trial` on Marie's trial E-07, her return and its class (FinRecetteAnomalie,
 * KO-1006); `&acceptance=returns` on the campaign's returns (FinRecetteRetours, KO-1007); `&acceptance=classify` on
 * Marie's trial E-05 reached from them, Koklo proposing a change request (FinRecetteClasser); `&acceptance=notes` on
 * the release notes Koklo wrote (FinRecetteNotes, KO-1008); `&acceptance=report` on the report not ready yet
 * (FinRecettePVPasPret, KO-1009); `&acceptance=signed` on the report Marie signed (FinRecetteSigne, KO-1010); `&acceptance=notbuilt` while 3 tickets are still open; `&acceptance=none` before any version is
 * signed; `loading` never answers; `failed` cannot read.
 */
export type AcceptanceDemo =
  | "proposed"
  | "open"
  | "ready"
  | "group"
  | "feature"
  | "trial"
  | "returns"
  | "classify"
  | "notes"
  | "report"
  | "signed"
  | "notbuilt"
  | "none"
  | "loading"
  | "failed";

const DEMOS: readonly AcceptanceDemo[] = [
  "open",
  "ready",
  "group",
  "feature",
  "trial",
  "returns",
  "classify",
  "notes",
  "report",
  "signed",
  "notbuilt",
  "none",
  "loading",
  "failed",
];

export const acceptanceDemoOf = (value: string | null): AcceptanceDemo =>
  DEMOS.find((demo) => demo === value) ?? "proposed";

/** Where the window opens for a demo: a group's or a feature's page (boards FinRecetteParcours, FinRecetteScenarios). */
export function acceptanceDemoAt(demo: AcceptanceDemo): string | undefined {
  if (demo === "group") return "/group/rappels";
  if (demo === "feature") return "/feature/F-016";
  if (demo === "trial") return "/trial/E-07";
  if (demo === "returns") return "/returns";
  if (demo === "classify") return "/trial/E-05?from=returns";
  if (demo === "notes") return "/notes";
  if (demo === "report" || demo === "signed") return "/report";
  return undefined;
}

/** The six groups of board FinRecette, with their checks passed, failed, and in all. */
const GROUPS = [
  ["prestations", "Prestations", 9, 0, 9],
  ["reservation", "Réservation d’un créneau", 39, 0, 40],
  ["acompte", "Paiement de l’acompte", 15, 0, 16],
  ["rappels", "Rappels", 9, 1, 11],
  ["agenda", "Agenda du salon", 11, 0, 12],
  ["connexion", "Connexion de l’équipe du salon", 7, 0, 8],
] as const;

const CAMPAIGN = { key: "R-1", version: "0.1.0", state: "open", commit: "a3f9c21e5b7d" };

/** `acceptance.group` for Rappels (board FinRecetteParcours): three features, all passed, and two trials of Marie. */
function rappelsOf() {
  const feature = (id: string, title: string, scenarios: number) => ({
    id,
    title,
    scenarios,
    passed: scenarios,
    failed: 0,
    toPlay: 0,
    playedBy: ["ci"],
  });
  return {
    campaign: CAMPAIGN,
    group: {
      id: "rappels",
      title: "Rappels",
      description: "Ce qui évite les rendez-vous oubliés.",
      passed: 9,
      total: 11,
    },
    features: [
      feature("F-020", "Recevoir un rappel par SMS", 4),
      feature("F-021", "Recevoir un rappel par e-mail", 2),
      feature("F-022", "Ne plus recevoir de rappels", 3),
    ],
    trials: [
      { key: "E-07", title: "Recevoir le rappel la veille", state: "returned", ticket: "TK-115" },
      { key: "E-08", title: "Ne plus recevoir de rappels", state: "to_do", ticket: null },
    ],
    client: "Marie",
  };
}

/** `acceptance.feature` for F-016 (board FinRecetteScenarios): its six scenarios, played by the CI on a3f9c21. */
function depositOf() {
  const texts = [
    "Le montant de l’acompte s’affiche avant le paiement.",
    "Le paiement passe par Stripe : aucune carte n’est enregistrée chez nous.",
    "Sans paiement réussi, le créneau est libéré au bout de 10 minutes.",
    "La cliente reçoit un reçu par e-mail.",
    "Annulée plus de 24 h avant, la réservation est remboursée.",
    "Le parcours marche aussi au clavier.",
  ];
  return {
    campaign: CAMPAIGN,
    group: { id: "acompte", title: "Paiement de l’acompte" },
    feature: { id: "F-016", title: "Payer un acompte" },
    scenarios: texts.map((text, index) => ({
      id: `TS-016-${index + 1}`,
      text,
      playedBy: "ci",
      result: "passed",
      note: null,
      returned: false,
    })),
    played: { at: "2027-02-25T09:00:00.000Z", commit: "a3f9c21e5b7d" },
    canRecord: true,
  };
}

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

/** `acceptance.trial` for E-07 (board FinRecetteAnomalie): Marie's return, classified as a blocking defect. */
function reminderTrialOf() {
  return {
    campaign: CAMPAIGN,
    group: { id: "rappels", title: "Rappels" },
    trial: {
      key: "E-07",
      title: "Recevoir le rappel la veille",
      minutes: 3,
      steps: [
        "Ouvrez la version de test : recette.salon-lumiere.fr.",
        "Réservez pour demain : le rappel arrive la veille à 18 h.",
        "Regardez si tout se passe comme écrit ci-dessous.",
      ],
      expected: [
        "Le SMS arrive la veille à 18 h.",
        "Il rappelle l’heure du rendez-vous et l’adresse du salon.",
      ],
      state: "returned",
      playedAt: "2027-02-27T10:00:00.000Z",
    },
    client: "Marie",
    return: {
      words: "Le rappel est arrivé à 17 h, pas à 18 h.",
      at: "2027-02-27T10:00:00.000Z",
      by: { name: "Marie Lefèvre", initials: "ML" },
      class: "blocking",
      closed: false,
      note: null,
      hasCapture: false,
      capture: null,
    },
    classification: reminderClassification(),
  };
}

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
export function demoOverviewOf(demo: AcceptanceDemo) {
  const base = {
    version: { number: "0.1.0", state: "construction" },
    tickets: { total: 14, done: 14 },
    built: true,
    proposal: { scenarios: 84, trials: TRIALS.length },
    campaign: null,
    groups: [],
    totals: { passed: 0, failed: 0, toPlay: 0, total: 0 },
    trials: { toDo: 0, played: 0, total: 0 },
    decide: [] as { kind: "fix" | "classify"; id: string; title: string; fromClient: boolean }[],
    allPlayed: false,
    client: null,
    run: null,
    returns: { open: 0, blocking: 0 },
    report: "not_ready",
    canManage: true,
  };
  if (demo === "none") return { ...base, version: null, built: false, proposal: null };
  if (demo === "notbuilt") {
    return { ...base, built: false, proposal: null, tickets: { total: 14, done: 11 } };
  }
  if (demo === "proposed") return base;
  const ready = demo === "ready" || demo === "signed";
  return {
    ...base,
    version: { number: "0.1.0", state: "acceptance" },
    proposal: null,
    campaign: {
      key: "R-1",
      number: 1,
      state: demo === "signed" ? "signed" : "open",
      startsOn: "2027-02-25",
      endsOn: "2027-03-03",
      environment: {
        name: "l’environnement de recette",
        url: "https://recette.portail-lumiere.fr",
      },
      repository: "atelier-lumiere/portail",
      commit: "a3f9c21e5b7d",
    },
    groups: GROUPS.map(([id, title, passed, failed, total]) => ({
      id,
      title,
      passed: ready ? total : passed,
      failed: ready ? 0 : failed,
      total,
      playedBy: ["ci", "client"],
    })),
    totals: ready
      ? { passed: 96, failed: 0, toPlay: 0, total: 96 }
      : { passed: 90, failed: 1, toPlay: 5, total: 96 },
    trials: { toDo: ready ? 0 : 5, played: ready ? 12 : 7, total: 12 },
    // What waits for the team's decision on the desktop (KO-1012, board FinBureauRecette).
    decide: ready
      ? []
      : [
          {
            kind: "fix" as const,
            id: REMINDER,
            title: "Le rappel part à 17 h au lieu de 18 h",
            fromClient: true,
          },
          {
            kind: "classify" as const,
            id: DEPOSIT,
            title: "Choisir le montant de l’acompte",
            fromClient: true,
          },
        ],
    allPlayed: ready,
    client: "Marie",
    run: { commit: "a3f9c21e5b7d", at: "2027-02-25T09:00:00.000Z", total: 120, passed: 119 },
    returns: ready ? { open: 0, blocking: 0 } : { open: 2, blocking: 1 },
    report: demo === "signed" ? "signed" : ready ? "ready" : "not_ready",
  };
}

export function withDemoAcceptance(host: ModuleHost, demo: AcceptanceDemo): ModuleHost {
  const answer = <Output>(operation: string, input: unknown, next: ModuleHost["call"]) => {
    if (!operation.startsWith("acceptance.")) return next<Output>(operation, input);
    if (demo === "loading") return new Promise<Output>(() => undefined);
    if (demo === "failed") return Promise.reject(new Error("The demo cannot read the acceptance."));
    if (operation === "acceptance.overview") return Promise.resolve(demoOverviewOf(demo) as Output);
    if (operation === "acceptance.proposal") return Promise.resolve(proposalOf() as Output);
    if (operation === "acceptance.group") return Promise.resolve(rappelsOf() as Output);
    if (operation === "acceptance.feature") return Promise.resolve(depositOf() as Output);
    if (operation === "acceptance.trial") {
      const trial = (input as { trial?: unknown }).trial;
      const deposit = trial === 5 || trial === "E-05";
      return Promise.resolve((deposit ? depositTrialOf() : reminderTrialOf()) as Output);
    }
    if (operation === "acceptance.returns") return Promise.resolve(returnsOf() as Output);
    if (operation === "acceptance.notes") return Promise.resolve(notesOf() as Output);
    if (operation === "acceptance.report")
      return Promise.resolve(reportOf(demo === "signed") as Output);
    const id = String((input as { return?: unknown }).return ?? "");
    if (operation === "acceptance.return") return Promise.resolve(returnOf(id) as Output);
    // Koklo's proposal is already there: asking again answers the same.
    if (operation === "acceptance.proposeClass") {
      const { return: row } = classificationOf(id);
      return Promise.resolve({ id: row.id, proposal: row.proposal } as Output);
    }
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
