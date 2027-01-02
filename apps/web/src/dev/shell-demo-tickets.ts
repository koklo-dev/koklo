import type { ModuleHost } from "@koklo/shell";

/**
 * The Tickets module's read for /dev/shell (KO-901): `?open=tickets` opens its window on board FinTicketsDecoupage,
 * v0.1.0 signed by Marie and not broken down yet, Koklo proposing 14 tickets in 2 sprints (`tickets.breakdown`,
 * KO-902); `&tickets=sprints` once its 14 tickets exist, in 2 sprints with 9 done, three tickets waiting for a person
 * and 2 agents at work (board FinTickets, `tickets.sprints` and `tickets.search`, KO-903); `&tickets=sprint` on sprint
 * 2's board (boards FinTicketsSprint, FinTicketsListe and FinTicketsSombre, `tickets.sprint`, KO-904); `&tickets=none` before any
 * version is signed; `loading` never answers; `failed` cannot read. The signed version's card in Versions
 * (`?versions=signed`, board FinVersionsSignee) reads the same, so it offers `Générer les tickets`.
 */
export type TicketsDemo = "decoupage" | "sprints" | "sprint" | "none" | "loading" | "failed";

const DEMOS: readonly TicketsDemo[] = ["sprints", "sprint", "none", "loading", "failed"];

export const ticketsDemoOf = (value: string | null): TicketsDemo =>
  DEMOS.find((demo) => demo === value) ?? "decoupage";

/** The page the window opens on: sprint 2's board for `&tickets=sprint`, else the app's start. */
export const ticketsDemoAt = (demo: TicketsDemo): string | undefined =>
  demo === "sprint" ? "/sprint/2" : undefined;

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
  if (demo !== "sprints" && demo !== "sprint") return base;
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
  const built = demo === "sprints" || demo === "sprint";
  return {
    version: { number: "0.1.0", state: built ? "construction" : "validated" },
    signature: { by: "Marie Lefèvre", at: "2027-02-09T10:00:00.000Z" },
    brokenDown: built,
    proposal: built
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

/** Sprint 2's tickets on boards FinTicketsSprint and FinTicketsListe: [key, title, state, person, features, screen]. */
const SPRINT_2: readonly [number, string, string, "moussa" | "karim", number, string, string][] = [
  [111, "Rembourser et libérer le créneau", "to_do", "moussa", 2, "S-06", "Paiement de l’acompte"],
  [
    113,
    "Plusieurs prestations, pour une proche",
    "to_do",
    "karim",
    2,
    "S-03",
    "Détail d’une prestation",
  ],
  [114, "Imprimer la semaine", "to_do", "moussa", 1, "S-13", "Impression de la semaine"],
  [112, "Choisir son créneau", "in_progress", "karim", 3, "S-04", "Choix du créneau"],
  [110, "Payer l’acompte", "in_review", "moussa", 3, "S-06", "Paiement de l’acompte"],
  [108, "Annuler ou déplacer depuis l’e-mail", "done", "karim", 3, "S-08", "Votre rendez-vous"],
  [109, "Rappels par SMS et par e-mail", "done", "moussa", 3, "S-14", "E-mails et SMS"],
];

/**
 * `tickets.sprint` of sprint 2 (KO-904): 3, 1, 1 and 2 tickets in the columns; TK-111 blocked on Stripe's test key,
 * TK-112's screen 6 px off, agents at work on TK-112 and TK-110. MK and KH as the boards draw them (their avatars'
 * tones follow their names), `Moussa` and `Karim` in the list.
 */
function sprintOf(input: unknown) {
  const people = {
    moussa: { id: "moussa", name: "Moussa Kane" },
    karim: { id: "karim", name: "Karim Haidara" },
  };
  const number = Number((input as { sprint?: unknown } | null)?.sprint ?? 0);
  const sprint = sprintsOf().sprints.find((candidate) => candidate.number === number) ?? null;
  const positions = new Map<string, number>();
  return {
    version: { number: "0.1.0", state: "construction" },
    sprint,
    sprints: [1, 2],
    tickets:
      number === 2
        ? SPRINT_2.map(([key, title, state, person, features, screen, screenTitle]) => {
            const position = positions.get(state) ?? 0;
            positions.set(state, position + 1);
            return {
              key: `TK-${key}`,
              number: key,
              title,
              state,
              position,
              blockedReason: key === 111 ? "attend la clé Stripe de test" : null,
              assignee: people[person],
              screen: { id: screen, title: screenTitle },
              features,
              agent: key === 110 || key === 112,
              drift: key === 112 ? 6 : null,
              pullRequest: key === 110 ? { number: 42 } : null,
            };
          })
        : [],
    people: Object.values(people),
    canManage: true,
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
    if (operation === "tickets.sprint") return Promise.resolve(sprintOf(input) as Output);
    // Creating or moving the tickets is not played in the demo: the board's state stays as it is.
    return Promise.reject(new Error("The demo changes no tickets."));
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
