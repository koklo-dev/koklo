import type { ModuleHost } from "@koklo/shell";

/**
 * The Tickets module's read for /dev/shell (KO-901): `?open=tickets` opens its window on board FinTicketsDecoupage,
 * v0.1.0 signed by Marie and not broken down yet, Koklo proposing 14 tickets in 2 sprints (`tickets.breakdown`,
 * KO-902); `&tickets=sprints` once its 14 tickets exist, in 2 sprints with 9 done, three tickets waiting for a person
 * and 2 agents at work (board FinTickets, `tickets.sprints` and `tickets.search`, KO-903); `&tickets=none` before any
 * version is signed; `loading` never answers; `failed` cannot read. The signed version's card in Versions
 * (`?versions=signed`, board FinVersionsSignee) reads the same, so it offers `Générer les tickets`.
 */
export type TicketsDemo = "decoupage" | "sprints" | "none" | "loading" | "failed";

const DEMOS: readonly TicketsDemo[] = ["sprints", "none", "loading", "failed"];

export const ticketsDemoOf = (value: string | null): TicketsDemo =>
  DEMOS.find((demo) => demo === value) ?? "decoupage";

/** `tickets.overview` as the module answers it for the board's project. */
function overviewOf(demo: TicketsDemo) {
  const base = {
    version: { number: "0.1.0", state: "validated" },
    brokenDown: false,
    proposed: 14,
    tickets: { total: 0, done: 0 },
    sprints: [],
    agents: { working: 0 },
    canManage: true,
  };
  if (demo === "none") return { ...base, version: null, proposed: null };
  if (demo !== "sprints") return base;
  return {
    ...base,
    version: { number: "0.1.0", state: "construction" },
    brokenDown: true,
    proposed: null,
    tickets: { total: 14, done: 9 },
    sprints: [
      { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17", total: 7, done: 7 },
      { number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24", total: 7, done: 2 },
    ],
    agents: { working: 2 },
  };
}

/** Board FinTicketsDecoupage's proposal: 14 tickets in 2 sprints, 28 features, 14 validated screens. */
const PROPOSED: readonly [string, number, string, string][] = [
  ["Afficher les prestations", 3, "S-02", "Prestations"],
  ["Connexion de l’équipe par lien", 1, "S-09", "Connexion de l’équipe"],
  ["Gérer les accès des employées", 1, "S-12", "Accès des employées"],
  ["Réserver sans compte", 1, "S-05", "Vos coordonnées"],
  ["Confirmer par e-mail", 2, "S-07", "Confirmation"],
  ["Agenda du jour", 1, "S-10", "Agenda du jour"],
  ["Bloquer des créneaux, marquer une absence", 2, "S-11", "Bloquer un créneau"],
  ["Annuler ou déplacer depuis l’e-mail", 3, "S-08", "Votre rendez-vous"],
  ["Rappels par SMS et par e-mail", 3, "S-14", "E-mails et SMS"],
  ["Payer l’acompte", 3, "S-06", "Paiement de l’acompte"],
  ["Choisir un créneau", 2, "S-03", "Choix du créneau"],
  ["Accueil du salon", 2, "S-01", "Accueil"],
  ["Choisir une employée", 2, "S-04", "Choix de l’employée"],
  ["Réglages du salon", 2, "S-13", "Réglages"],
];

/** `tickets.breakdown` as the module answers it for the board's project, before the tickets are created. */
function breakdownOf(demo: TicketsDemo) {
  let feature = 0;
  return {
    version: { number: "0.1.0", state: demo === "sprints" ? "construction" : "validated" },
    signature: { by: "Marie Lefèvre", at: "2027-02-09T10:00:00.000Z" },
    brokenDown: demo === "sprints",
    proposal:
      demo === "sprints"
        ? null
        : {
            id: "00000000-0000-4000-8000-000000000902",
            namedBy: "koklo",
            createdAt: "2027-02-09T11:00:00.000Z",
            features: 28,
            screens: 14,
            sprints: 2,
            tickets: PROPOSED.map(([title, count, id, screen], index) => ({
              key: `TK-${101 + index}`,
              title,
              screen: { id, title: screen },
              features: Array.from({ length: count }, () => {
                feature += 1;
                return `F-${String(feature).padStart(3, "0")}`;
              }),
              sprint: index < 7 ? 1 : 2,
            })),
          },
    canManage: true,
  };
}

/**
 * `tickets.sprints` of board FinTickets: sprint 1 done, sprint 2 going; TK-110's pull request to review, TK-111 blocked
 * on Stripe's test key, TK-112's screen 6 px off the validated one (KO-903).
 */
function sprintsOf() {
  // MK and KH, as the board draws them (their avatars' tones follow their names).
  const mamadou = { id: "mamadou", name: "Mamadou Koné" };
  return {
    version: { number: "0.1.0", state: "construction" },
    signedAt: "2027-02-09T10:00:00.000Z",
    tickets: { total: 14, done: 9 },
    sprints: [
      { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17", total: 7, done: 7, state: "done" },
      {
        number: 2,
        startsOn: "2027-02-18",
        endsOn: "2027-02-24",
        total: 7,
        done: 2,
        state: "in_progress",
      },
    ],
    waiting: [
      { key: "TK-110", title: "Payer l’acompte", assignee: mamadou, reason: { kind: "review" } },
      {
        key: "TK-111",
        title: "Rembourser et libérer le créneau",
        assignee: mamadou,
        reason: { kind: "blocked", reason: "attend la clé Stripe de test" },
      },
      {
        key: "TK-112",
        title: "Choisir son créneau",
        assignee: { id: "kofi", name: "Kofi Hounsou" },
        reason: { kind: "drift", pixels: 6 },
      },
    ],
  };
}

/** `tickets.search` over the board's 14 tickets: by number or title, as the module searches them. */
function searchOf(input: unknown) {
  const query = String((input as { query?: unknown } | null)?.query ?? "")
    .trim()
    .toLowerCase();
  const found = PROPOSED.map(([title], index) => ({
    key: `TK-${101 + index}`,
    title,
    sprint: index < 7 ? 1 : 2,
    state: index < 9 ? "done" : index === 9 ? "in_review" : "in_progress",
    blocked: index === 10,
  })).filter(
    (ticket) =>
      query !== "" &&
      (ticket.key.toLowerCase().includes(query) || ticket.title.toLowerCase().includes(query)),
  );
  return { items: [], tickets: found, total: found.length };
}

export function withDemoTickets(host: ModuleHost, demo: TicketsDemo): ModuleHost {
  const answer = <Output>(operation: string, input: unknown, next: ModuleHost["call"]) => {
    if (!operation.startsWith("tickets.")) return next<Output>(operation, input);
    if (demo === "loading") return new Promise<Output>(() => undefined);
    if (demo === "failed") return Promise.reject(new Error("The demo cannot read the tickets."));
    if (operation === "tickets.breakdown") return Promise.resolve(breakdownOf(demo) as Output);
    if (operation === "tickets.overview") return Promise.resolve(overviewOf(demo) as Output);
    if (operation === "tickets.sprints") return Promise.resolve(sprintsOf() as Output);
    if (operation === "tickets.search") return Promise.resolve(searchOf(input) as Output);
    // Creating the tickets is not played in the demo: the board's state stays as it is.
    return Promise.reject(new Error("The demo creates no tickets."));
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
