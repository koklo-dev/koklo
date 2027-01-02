import type { ModuleHost } from "@koklo/shell";
import builtCapture from "./shell-demo-tickets-s04-built.png";
import { PULL_REQUEST_112, screenCheck112, TICKET_112 } from "./shell-demo-tickets-screen.ts";

/**
 * The Tickets module's read for /dev/shell (KO-901): `?open=tickets` opens its window on board FinTicketsDecoupage,
 * v0.1.0 signed by Marie and not broken down yet, Koklo proposing 14 tickets in 2 sprints (`tickets.breakdown`,
 * KO-902); `&tickets=sprints` once its 14 tickets exist, in 2 sprints with 9 done, three tickets waiting for a person
 * and 2 agents at work (board FinTickets, `tickets.sprints` and `tickets.search`, KO-903); `&tickets=sprint` on sprint
 * 2's board (boards FinTicketsSprint, FinTicketsListe and FinTicketsSombre, `tickets.sprint`, KO-904); `&tickets=ticket` on
 * TK-110's page (board FinTicketsTicket, `tickets.ticket` and `tickets.history`, KO-905; its `Session` tab, board
 * FinTicketsSession, `tickets.session`, KO-906; its `Pull request` tab, board FinTicketsPR, `tickets.pullRequest`, KO-907);
 * `&tickets=ecart` on TK-112's page, its pull request blocked by the screen check (board FinTicketsEcart, KO-908), and
 * `&tickets=comparer` on its comparison with the validated screen (board FinTicketsComparer, `tickets.screenCheck`);
 * `&tickets=agents` on the team's agents (board FinTicketsAgents, `agents.list` and `tickets.agentActivity`, KO-910);
 * `&tickets=none` before any
 * version is signed; `loading` never answers; `failed` cannot read. The signed version's card in Versions
 * (`?versions=signed`, board FinVersionsSignee) reads the same, so it offers `Générer les tickets`.
 */
export type TicketsDemo =
  | "decoupage"
  | "sprints"
  | "sprint"
  | "ticket"
  | "ecart"
  | "comparer"
  | "agents"
  | "none"
  | "loading"
  | "failed";

const DEMOS: readonly TicketsDemo[] = [
  "sprints",
  "sprint",
  "ticket",
  "ecart",
  "comparer",
  "agents",
  "none",
  "loading",
  "failed",
];

/** The demos where v0.1.0's tickets exist. */
const built = (demo: TicketsDemo) =>
  demo === "sprints" ||
  demo === "sprint" ||
  demo === "ticket" ||
  demo === "ecart" ||
  demo === "comparer" ||
  demo === "agents";

export const ticketsDemoOf = (value: string | null): TicketsDemo =>
  DEMOS.find((demo) => demo === value) ?? "decoupage";

/** The page the window opens on: sprint 2's board, TK-110's page, else the app's start. */
export const ticketsDemoAt = (demo: TicketsDemo): string | undefined =>
  ({
    sprint: "/sprint/2",
    ticket: "/ticket/TK-110",
    ecart: "/ticket/TK-112",
    comparer: "/ticket/TK-112/compare",
    agents: "/agents",
  })[demo as string];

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
  if (!built(demo)) return base;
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
  const done = built(demo);
  return {
    version: { number: "0.1.0", state: done ? "construction" : "validated" },
    signature: { by: "Marie Lefèvre", at: "2027-02-09T10:00:00.000Z" },
    brokenDown: done,
    proposal: done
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

/** Board FinTicketsTicket's mockup in its 268 × 148 px frame: its bars, its eight tiles, its dark button. */
const MOCKUP_WIDTH = 1280;
const px = (value: number) => `${((value * MOCKUP_WIDTH) / 268).toFixed(2)}px`;
const block = (x: number, y: number, width: number, height: number, color: string, radius = 4) =>
  `<div style="position:absolute;left:${px(x)};top:${px(y)};width:${px(width)};height:${px(height)};border-radius:${px(radius)};background:${color}"></div>`;
const MOCKUP_HTML = [
  '<!doctype html><html><head><meta charset="utf-8"></head>',
  '<body style="margin:0;background:#f8f8fa"><main data-k="page" style="position:relative;height:100vh">',
  block(12, 12, 146, 10, "#d4d2dd", 5),
  block(12, 28, 98, 8, "#e8e7ee"),
  ...[48, 83].flatMap((y, row) =>
    [12, 74, 137, 199].map((x, index) =>
      block(
        x,
        y,
        index === 1 ? 58 : 57,
        row === 0 ? 30 : 29,
        row === 0 && index === 2 ? "#d4d2dd" : "#e8e7ee",
      ),
    ),
  ),
  block(186, 118, 70, 18, "#16141f", 9).replace("<div ", '<div data-k="pay" '),
  "</main></body></html>",
].join("");

/**
 * `tickets.ticket` of TK-110 (board FinTicketsTicket): `À relire`, Moussa's with Claude Code, three features and 9
 * criteria, screen S-06 validated by Marie on the desktop and the phone, a built screen pushed.
 */
function ticketOf() {
  const deposit = { id: "acompte", title: "Paiement de l’acompte" };
  return {
    version: { number: "0.1.0", state: "construction" },
    ticket: {
      key: "TK-110",
      number: 110,
      title: "Payer l’acompte",
      state: "in_review",
      sprint: 2,
      blockedReason: null,
      assignee: { id: "moussa", name: "Moussa Keita" },
      agent: { client: "claude-code" },
    },
    features: [
      { id: "F-016", title: "Payer un acompte", group: deposit, criteria: 5, scenario: "@TS-016" },
      { id: "F-017", title: "Recevoir un reçu", group: deposit, criteria: 2, scenario: "@TS-017" },
      {
        id: "F-011",
        title: "Garder le créneau pendant le paiement",
        group: { id: "reservation", title: "Réservation d’un créneau" },
        criteria: 2,
        scenario: "@TS-011",
      },
    ],
    criteria: 9,
    driftLimit: 4,
    screen: {
      id: "S-06",
      title: "Paiement de l’acompte",
      mockup: { support: "desktop", width: MOCKUP_WIDTH, html: MOCKUP_HTML },
      validated: {
        by: "Marie Lefèvre",
        at: "2027-02-08T10:00:00.000Z",
        supports: ["phone", "desktop"],
      },
      pushed: true,
    },
    canManage: true,
  };
}

/** `tickets.history` of TK-110: moved to `À relire`, taken, created. */
const HISTORY = {
  entries: [
    {
      id: "00000000-0000-4000-8000-000000009053",
      operationId: "tickets.move",
      text: "a passé TK-110 à « À relire »",
      author: "Moussa, par son agent",
      occurredAt: "2027-02-19T10:42:00.000Z",
      when: "19 févr. 2027, 11:42",
    },
    {
      id: "00000000-0000-4000-8000-000000009052",
      operationId: "tickets.assign",
      text: "a attribué TK-110",
      author: "Karim",
      occurredAt: "2027-02-18T09:05:00.000Z",
      when: "18 févr. 2027, 10:05",
    },
    {
      id: "00000000-0000-4000-8000-000000009051",
      operationId: "tickets.create",
      text: "a créé 14 tickets pour v0.1.0 (TK-101 à TK-114)",
      author: "Awa",
      occurredAt: "2027-02-09T11:00:00.000Z",
      when: "9 févr. 2027, 12:00",
    },
  ],
  complete: true,
};

/** `tickets.session` of TK-110 (board FinTicketsSession): Moussa's Claude Code, its five steps of the morning. */
const SESSION = {
  session: {
    state: "working",
    client: "claude-code",
    person: { id: "moussa", name: "Moussa Keita", role: "dev" },
    startedAt: "2027-02-19T09:11:00.000Z",
    endedAt: null,
    steps: [
      ["09:12", "koklo", "A lu TK-110 : 3 fonctionnalités, 9 critères et l’écran S-06"],
      ["09:13", "agent", "A créé la branche tk-110-acompte"],
      ["09:40", "agent", "A écrit 9 tests, un par critère"],
      ["10:31", "agent", "Tous les tests passent sur sa machine"],
      ["10:42", "agent", "A ouvert la pull request #42 et demandé une relecture"],
    ].map(([time, source, text], index) => ({
      id: `00000000-0000-4000-8000-00000000906${index}`,
      at: `2027-02-19T${time}:00.000Z`,
      source,
      text,
    })),
  },
};

/**
 * `tickets.pullRequest` of TK-110 (board FinTicketsPR): #42 opened by Moussa's agent at 10:42, four checks as the board
 * draws them, the built S-06 pushed 1 px off (KO-908).
 */
const PULL_REQUEST = {
  key: "TK-110",
  conventions: { branch: "tk-110-payer-l-acompte", titleSuffix: "(TK-110)" },
  pullRequest: {
    repository: "atelier-lumiere/portail-reservation",
    number: 42,
    title: "Payer l’acompte (TK-110)",
    url: "https://github.com/atelier-lumiere/portail-reservation/pull/42",
    headBranch: "tk-110-acompte",
    base: "develop",
    state: "open",
    openedAt: "2027-02-19T10:42:00.000Z",
    mergedAt: null,
    openedBy: { kind: "agent", name: "Moussa Keita", login: "moussa-keita" },
    checks: [
      ["tests", "passed", "48 sur 48 passent"],
      ["scenarios", "passed", "9 sur 9 : @TS-016, @TS-017, @TS-011"],
      ["screen", "passed", "S-06 · écart maximal 1 px, seuil 4 px"],
      ["version", "passed", "Le ticket fait partie de spec-v0.1.0"],
      ["review", "pending", "Awa ou Karim, sur GitHub"],
    ].map(([id, state, detail]) => ({ id, state, detail })),
    blocking: false,
    checkedAt: "2027-02-19T10:58:00.000Z",
  },
};

const MOUSSA_AGENT = "4f6f1c2a-9b1e-4c1d-8a31-0d5e1a7c0101";
const KARIM_AGENT = "4f6f1c2a-9b1e-4c1d-8a31-0d5e1a7c0102";

const agentOf = (id: string, name: string, client: string, person: string, personName: string) => ({
  id,
  name,
  client,
  machine: null,
  person: { id: person, name: personName, role: "dev" },
  connectedAt: "2027-02-10T09:12:00.000Z",
  lastUsedAt: "2027-02-19T10:48:00.000Z",
  paused: null,
  mine: false,
  canManage: true,
});

/** `agents.list` as board FinTicketsAgents draws the team: Moussa's and Karim's agents, Léa without one. */
const TEAM_AGENTS = {
  agents: [
    agentOf(MOUSSA_AGENT, "Claude Code", "claude-code", "moussa", "Moussa Keita"),
    agentOf(KARIM_AGENT, "Codex", "codex", "karim", "Karim Haddad"),
  ],
  people: [
    { id: "moussa", name: "Moussa Keita", role: "dev" },
    { id: "karim", name: "Karim Haddad", role: "dev" },
    { id: "lea", name: "Léa Martin", role: "designer" },
  ],
  mcpUrl: "https://mcp.koklo.atelier-lumiere.fr",
  you: {
    role: "owner",
    hasAgent: false,
    rights: ["readSpec", "takeTicket", "pullRequest", "propose", "editMockup"],
    reach: "build",
    canConnect: true,
  },
};

/** `tickets.agentActivity`: Moussa's agent waits for the review of TK-110, a check blocks Karim's on TK-112. */
const AGENT_ACTIVITY = {
  agents: [
    {
      agentId: MOUSSA_AGENT,
      key: "TK-110",
      title: "Rappel par SMS la veille",
      kind: "review",
      now: "attend la relecture",
      detail: "Pull request #42 ouverte, elle attend la relecture de Karim.",
      startedAt: "2027-02-19T09:58:00.000Z",
    },
    {
      agentId: KARIM_AGENT,
      key: "TK-112",
      title: "Choisir un créneau",
      kind: "fix",
      now: "un contrôle bloque",
      detail: "Le contrôle « écran conforme » bloque la pull request #44.",
      startedAt: "2027-02-19T09:30:00.000Z",
    },
  ],
};

export function withDemoTickets(host: ModuleHost, demo: TicketsDemo): ModuleHost {
  const answer = <Output>(operation: string, input: unknown, next: ModuleHost["call"]) => {
    if (demo === "agents" && operation === "agents.list") {
      return Promise.resolve(TEAM_AGENTS as Output);
    }
    if (!operation.startsWith("tickets.")) return next<Output>(operation, input);
    if (demo === "loading") return new Promise<Output>(() => undefined);
    if (demo === "failed") return Promise.reject(new Error("The demo cannot read the tickets."));
    if (operation === "tickets.breakdown") return Promise.resolve(breakdownOf(demo) as Output);
    if (operation === "tickets.overview") return Promise.resolve(overviewOf(demo) as Output);
    if (operation === "tickets.sprints") return Promise.resolve(sprintsOf() as Output);
    if (operation === "tickets.search") return Promise.resolve(searchOf(input) as Output);
    if (operation === "tickets.sprint") return Promise.resolve(sprintOf(input) as Output);
    const ticket = (input as { ticket?: string } | undefined)?.ticket?.toUpperCase();
    if (operation === "tickets.ticket") {
      return Promise.resolve((ticket === "TK-112" ? TICKET_112 : ticketOf()) as Output);
    }
    if (operation === "tickets.screenCheck") {
      return Promise.resolve(screenCheck112(builtCapture) as Output);
    }
    if (operation === "tickets.agentActivity") return Promise.resolve(AGENT_ACTIVITY as Output);
    if (operation === "tickets.history") return Promise.resolve(HISTORY as Output);
    if (operation === "tickets.session") return Promise.resolve(SESSION as Output);
    if (operation === "tickets.pullRequest") {
      return Promise.resolve((ticket === "TK-112" ? PULL_REQUEST_112 : PULL_REQUEST) as Output);
    }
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
