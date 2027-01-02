import type { ModuleHost } from "@koklo/shell";

/**
 * The Agents module's reads for /dev/shell (KO-909), at the boards' moment (12 Feb. 2026, 10:50): `?open=agents` opens
 * its window on the team's agents (board FinAgents: Moussa's Claude Code waiting for the review of TK-110, Karim's Codex
 * fixing TK-112's drift, Awa's paused); `&agents=lea` as Léa without agent (board FinAgentsLea, with `who=lea`);
 * `&agents=fiche` on Moussa's agent's sheet (board FinAgentsFiche), `&agents=pause` with it paused (FinAgentsPause),
 * `&agents=sombre` on Karim's (FinAgentsSombre, with `theme=dark`); `loading` never answers; `failed` cannot read.
 * KO-910's connect page: `&agents=brancher` before any agent calls (FinAgentsBrancher), `&agents=autoriser` with Awa's
 * Claude Code asking from her MacBook Pro (FinAgentsAutoriser), `&agents=branche` once it is connected
 * (FinAgentsBranche). KO-911: `&agents=actions` on what the agents did (FinAgentsActions, 24 actions),
 * `&agents=droits` on their rights (FinAgentsDroits). Pausing, resuming, unplugging and answering are not played: the demo's state stays as the boards
 * draw it.
 */
export type AgentsDemo =
  | "list"
  | "lea"
  | "fiche"
  | "pause"
  | "sombre"
  | "brancher"
  | "autoriser"
  | "branche"
  | "actions"
  | "droits"
  | "loading"
  | "failed";

const DEMOS: readonly AgentsDemo[] = [
  "lea",
  "fiche",
  "pause",
  "sombre",
  "brancher",
  "autoriser",
  "branche",
  "actions",
  "droits",
  "loading",
  "failed",
];

export const agentsDemoOf = (value: string | null): AgentsDemo =>
  DEMOS.find((demo) => demo === value) ?? "list";

const MOUSSA = "4f6f1c2a-9b1e-4c1d-8a31-0d5e1a7c0101";
const KARIM = "4f6f1c2a-9b1e-4c1d-8a31-0d5e1a7c0102";
const AWA = "4f6f1c2a-9b1e-4c1d-8a31-0d5e1a7c0103";

/** The page the window opens on: an agent's sheet, else the list. */
export const agentsDemoAt = (demo: AgentsDemo): string | undefined =>
  ({
    fiche: `/agent/${MOUSSA}`,
    pause: `/agent/${MOUSSA}`,
    sombre: `/agent/${KARIM}`,
    brancher: "/connect",
    autoriser: "/connect",
    branche: "/connect",
    actions: "/actions",
    droits: "/rights",
  })[demo as string];

const at = (iso: string) => new Date(iso);

/** The three agents of the boards, as `agents.list` gives them to Awa (the Owner), or to Léa (a Designer). */
function agentsOf(demo: AgentsDemo) {
  const owner = demo !== "lea";
  return [
    {
      id: MOUSSA,
      name: "Claude Code",
      client: "claude-code",
      machine: "MacBook Pro de Moussa",
      person: { id: "moussa", name: "Moussa Keita", role: "dev" },
      connectedAt: at("2026-02-10T09:12:00Z"),
      lastUsedAt: at("2026-02-12T10:48:00Z"),
      paused: demo === "pause" ? { at: at("2026-02-12T10:49:00Z"), by: "Awa Diallo" } : null,
      mine: false,
      canManage: owner,
    },
    {
      id: KARIM,
      name: "Codex",
      client: "codex",
      machine: "Poste fixe de Karim",
      person: { id: "karim", name: "Karim Haddad", role: "dev" },
      connectedAt: at("2026-02-10T14:03:00Z"),
      lastUsedAt: at("2026-02-12T10:45:00Z"),
      paused: null,
      mine: false,
      canManage: owner,
    },
    {
      id: AWA,
      name: "Claude Code",
      client: "claude-code",
      machine: "MacBook Pro d’Awa",
      person: { id: "awa", name: "Awa Diallo", role: "owner" },
      connectedAt: at("2026-02-10T16:30:00Z"),
      lastUsedAt: at("2026-02-11T18:40:00Z"),
      paused: { at: at("2026-02-11T18:45:00Z"), by: "Awa Diallo" },
      mine: owner,
      canManage: owner,
    },
  ];
}

function listOf(demo: AgentsDemo) {
  const lea = demo === "lea";
  return {
    agents: agentsOf(demo),
    people: [
      { id: "awa", name: "Awa Diallo", role: "owner" },
      { id: "moussa", name: "Moussa Keita", role: "dev" },
      { id: "karim", name: "Karim Haddad", role: "dev" },
      { id: "lea", name: "Léa Martin", role: "designer" },
    ],
    mcpUrl: "https://mcp.koklo.atelier-lumiere.fr",
    you: lea
      ? {
          role: "designer",
          hasAgent: false,
          rights: ["readSpec", "propose", "editMockup"],
          reach: "design",
          canConnect: true,
        }
      : {
          role: "owner",
          hasAgent: true,
          rights: ["readSpec", "takeTicket", "pullRequest", "propose", "editMockup"],
          reach: "build",
          canConnect: true,
        },
  };
}

/**
 * `agents.authorizations` on the connect page: none before the agent calls, Awa's Claude Code asking from her MacBook
 * Pro a few seconds before the boards' moment, then connected as her agent (the list's third line).
 */
function authorizationsOf(demo: AgentsDemo) {
  const asking = {
    id: "8d2f4c1a-6b3e-4a9d-9c21-5e7f0a1b2c03",
    flow: "code",
    client: "claude-code",
    name: "Claude Code",
    machine: "MacBook Pro d’Awa",
    place: "Paris",
    createdAt: at("2026-02-12T10:49:52Z"),
    expiresAt: at("2026-02-12T10:59:52Z"),
    state: "pending",
    tokenId: null,
  };
  if (demo === "autoriser") return { canConnect: true, requests: [asking] };
  if (demo === "branche") {
    return { canConnect: true, requests: [{ ...asking, state: "connected", tokenId: AWA }] };
  }
  return { canConnect: true, requests: [] };
}

/** `tickets.agentActivity` of the board's project: what Moussa's and Karim's agents are at. */
const ACTIVITY = {
  agents: [
    {
      agentId: MOUSSA,
      key: "TK-110",
      title: "Rappel par SMS la veille",
      kind: "review",
      now: "attend la relecture",
      detail: "Pull request #42 ouverte, elle attend la relecture de Karim.",
      startedAt: "2026-02-12T09:58:00.000Z",
    },
    {
      agentId: KARIM,
      key: "TK-112",
      title: "Écran Choix du créneau",
      kind: "fix",
      now: "corrige un écart de 6 px",
      detail:
        "Le contrôle « écran conforme » bloque : le bouton « Continuer » est 6 px trop bas (sur ordinateur).",
      startedAt: "2026-02-12T09:30:00.000Z",
    },
  ],
};

const action = (id: string, time: string, text: string) => ({
  id,
  operationId: "tickets.report",
  text,
  where: "Tickets",
  projectId: "portail",
  occurredAt: `2026-02-12T${time}:00.000Z`,
});

/** Each agent's latest actions, newest first (the sheet's five rows). */
const ACTIONS: Record<string, ReturnType<typeof action>[]> = {
  [MOUSSA]: [
    action("m1", "10:42", "Ouvre la pull request #42 sur TK-110"),
    action("m2", "10:40", "Lance les contrôles : 18 sur 18 passent"),
    action("m3", "10:21", "Pousse la branche tk-110-rappel-sms"),
    action("m4", "10:05", "Écrit 9 tests pour TK-110"),
    action("m5", "09:58", "Prend TK-110"),
  ],
  [KARIM]: [
    action("k1", "10:31", "Signale l’écart de 6 px sur Choix du créneau"),
    action("k2", "10:12", "Pousse l’écran S-04 construit"),
    action("k3", "09:47", "Ouvre la pull request #44 sur TK-112"),
    action("k4", "09:40", "Lance les contrôles : 22 sur 22 passent"),
    action("k5", "09:30", "Prend TK-112"),
  ],
};

/** The rights the Developer's role gives its agent: the same five rows the platform derives from the roles. */
const DEVELOPER_RIGHTS = ["readSpec", "takeTicket", "pullRequest", "propose", "editMockup"];

const CLAUDE = { client: "claude-code", name: "Claude Code" } as const;
const CODEX = { client: "codex", name: "Codex" } as const;
const BY = {
  moussa: { id: MOUSSA, ...CLAUDE, person: { id: "moussa", name: "Moussa Keita" } },
  karim: { id: KARIM, ...CODEX, person: { id: "karim", name: "Karim Haddad" } },
  awa: { id: AWA, ...CLAUDE, person: { id: "awa", name: "Awa Diallo" } },
} as const;

/** One line of the log (board FinAgentsActions): when (`2026-02-12T10:42`), who, what, where. */
const logged = (
  id: string,
  when: string,
  who: keyof typeof BY,
  text: string,
  where: "Tickets" | "Design" | "Relecture" | "Technique" = "Tickets",
) => ({
  id,
  operationId: "tickets.report",
  text,
  where,
  appId: { Tickets: "tickets", Design: "design", Relecture: "review", Technique: "technical" }[
    where
  ],
  projectId: "portail",
  occurredAt: `${when}:00.000Z`,
  agent: BY[who],
});

/** The team's agents' 24 actions, newest first: the board's ten, then two days before. */
const LOG = [
  logged("l1", "2026-02-12T10:42", "moussa", "Ouvre la pull request #42 sur TK-110"),
  logged("l2", "2026-02-12T10:40", "moussa", "Lance les contrôles : 18 sur 18 passent"),
  logged("l3", "2026-02-12T10:31", "karim", "Signale l’écart de 6 px sur Choix du créneau"),
  logged("l4", "2026-02-12T10:12", "karim", "Passe TK-112 en cours"),
  logged("l5", "2026-02-12T09:58", "moussa", "Lit l’écran validé S-09 et ses 3 critères", "Design"),
  logged("l6", "2026-02-12T09:55", "moussa", "Passe TK-110 en cours"),
  logged(
    "l7",
    "2026-02-11T18:40",
    "awa",
    "Propose 2 scénarios de test pour le rappel",
    "Relecture",
  ),
  logged("l8", "2026-02-11T17:05", "karim", "Ouvre la pull request #41 sur TK-109"),
  logged("l9", "2026-02-11T16:20", "moussa", "Passe TK-108 à fini après la fusion par Karim"),
  logged("l10", "2026-02-11T15:02", "karim", "Lit le contrat de l’API Créneaux", "Technique"),
  ...Array.from({ length: 14 }, (_, index) =>
    logged(
      `l${11 + index}`,
      `2026-02-10T${String(18 - Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "05" : "35"}`,
      index % 3 === 0 ? "karim" : "moussa",
      `Lance les contrôles de TK-${107 - Math.floor(index / 3)}`,
    ),
  ),
];

/** `agents.actions`: 10 a page, searched in the words, one person's agents. */
function actionsOf(input: unknown) {
  const {
    page = 1,
    query,
    personId,
  } = (input ?? {}) as {
    page?: number;
    query?: string;
    personId?: string;
  };
  const found = LOG.filter(
    (line) =>
      (!query || `${line.text} ${line.where}`.toLowerCase().includes(query.toLowerCase())) &&
      (!personId || line.agent.person.id === personId),
  );
  return {
    actions: found.slice((page - 1) * 10, page * 10),
    total: found.length,
    page,
    perPage: 10,
  };
}

/**
 * `agents.rights` as the platform derives it from the roles: the Developer may retouch a screen in Mockups, so the
 * Owner, the Admin and the Developer share a column; no role freezes, merges or signs through an agent.
 */
function rightsOf() {
  const never = { freeze: "never", merge: "never", sign: "never" };
  return {
    rows: [
      "readSpec",
      "propose",
      "takeTicket",
      "pullRequest",
      "editMockup",
      "freeze",
      "merge",
      "sign",
    ].map((id) => ({ id, humanOnly: ["freeze", "merge", "sign"].includes(id) })),
    columns: [
      {
        roles: ["owner", "admin", "dev"],
        answers: {
          readSpec: "yes",
          propose: "yes",
          takeTicket: "yes",
          pullRequest: "yes",
          editMockup: "yes",
          ...never,
        },
      },
      {
        roles: ["designer"],
        answers: {
          readSpec: "yes",
          propose: "yes",
          takeTicket: "no",
          pullRequest: "no",
          editMockup: "yes",
          ...never,
        },
      },
    ],
  };
}

function sheetOf(demo: AgentsDemo, input: unknown) {
  const id = (input as { agentId?: string } | null)?.agentId;
  const agent = agentsOf(demo).find((line) => line.id === id);
  if (!agent) return undefined;
  return { ...agent, rights: DEVELOPER_RIGHTS, actions: ACTIONS[agent.id] ?? [] };
}

export function withDemoAgents(host: ModuleHost, demo: AgentsDemo | null): ModuleHost {
  if (demo === null) return host;
  const answer = <Output>(operation: string, input: unknown, next: ModuleHost["call"]) => {
    const ours = operation.startsWith("agents.") || operation === "tickets.agentActivity";
    if (!ours) return next<Output>(operation, input);
    if (demo === "loading") return new Promise<Output>(() => undefined);
    if (demo === "failed") return Promise.reject(new Error("The demo cannot read the agents."));
    if (operation === "agents.list") return Promise.resolve(listOf(demo) as Output);
    if (operation === "tickets.agentActivity") return Promise.resolve(ACTIVITY as Output);
    if (operation === "agents.authorizations") {
      return Promise.resolve(authorizationsOf(demo) as Output);
    }
    if (operation === "agents.actions") return Promise.resolve(actionsOf(input) as Output);
    if (operation === "agents.rights") return Promise.resolve(rightsOf() as Output);
    if (operation === "agents.get") {
      const sheet = sheetOf(demo, input);
      return sheet
        ? Promise.resolve(sheet as Output)
        : Promise.reject({ key: "agents.error.notFound" });
    }
    // Pausing, resuming, unplugging or answering an agent is not played in the demo.
    return Promise.reject(new Error("The demo changes no agent."));
  };
  const read = host.read?.bind(host);
  return {
    ...host,
    // The window reads what each agent does in the open project (the team's host has none of its own).
    projectId: host.projectId ?? "portail",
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
