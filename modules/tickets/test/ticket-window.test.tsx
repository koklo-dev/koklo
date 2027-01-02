// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRead } from "../src/operations/overview.ts";
import type { TicketRead } from "../src/operations/ticket.ts";
import TicketsScreen, { pageOf } from "../src/ui/app/tickets-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), hasApp: vi.fn(() => true), layer: null };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
  shell.hasApp.mockImplementation(() => true);
});

const OVERVIEW: OverviewRead = {
  version: { number: "0.1.0", state: "construction" },
  brokenDown: true,
  proposed: null,
  tickets: { total: 14, done: 9 },
  sprints: [
    { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17", total: 7, done: 7 },
    { number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24", total: 7, done: 2 },
  ],
  agents: { working: 2 },
  canManage: true,
};

/** TK-110 of board FinTicketsTicket. */
function ticketOf(extra: Partial<TicketRead> = {}): TicketRead {
  const group = { id: "acompte", title: "Paiement de l’acompte" };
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
      { id: "F-016", title: "Payer un acompte", group, criteria: 5, scenario: "@TS-016" },
      { id: "F-017", title: "Recevoir un reçu", group, criteria: 2, scenario: "@TS-017" },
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
      mockup: { support: "desktop", width: 1280, html: "<main data-k='pay'>Payer</main>" },
      validated: {
        by: "Marie Lefèvre",
        at: "2027-02-08T10:00:00.000Z",
        supports: ["phone", "desktop"],
      },
      pushed: true,
    },
    canManage: true,
    ...extra,
  };
}

function open(
  options: {
    path?: string;
    ticket?: () => Promise<TicketRead>;
    history?: () => Promise<unknown>;
    session?: () => Promise<unknown>;
    pullRequest?: () => Promise<unknown>;
    errorKey?: string;
  } = {},
) {
  const listeners = new Set<() => void>();
  const read = vi.fn((operation: string) => {
    if (operation === "tickets.overview") return Promise.resolve(OVERVIEW);
    if (operation === "tickets.ticket") return (options.ticket ?? (async () => ticketOf()))();
    if (operation === "tickets.session") {
      return (options.session ?? (async () => ({ session: null })))();
    }
    if (operation === "tickets.pullRequest") {
      return (
        options.pullRequest ??
        (async () => ({
          key: "TK-110",
          conventions: { branch: "tk-110-payer-l-acompte", titleSuffix: "(TK-110)" },
          pullRequest: null,
        }))
      )();
    }
    if (operation === "tickets.history") {
      return (
        options.history ??
        (async () => ({
          entries: [
            {
              id: "a",
              author: "Karim",
              text: "a passé TK-110 à « À relire »",
              when: "10 févr. 10:42",
            },
            {
              id: "b",
              author: "Awa",
              text: "a créé 14 tickets pour v0.1.0",
              when: "9 févr. 11:00",
            },
          ],
          complete: true,
        }))
      )();
    }
    return Promise.reject(new Error(operation));
  });
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    version: "0.1.0",
    call: read,
    read,
    can: () => true,
    errorOf: () => (options.errorKey ? { key: options.errorKey } : undefined),
    proposalErrorText: () => undefined,
    onChanged: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <TicketsScreen
        appKey="tickets"
        path={options.path ?? "/ticket/TK-110"}
        params={{}}
        navigate={navigate}
      />
    </FormatProvider>,
  );
  const changed = () => {
    for (const listener of listeners) listener();
  };
  return { view, read, navigate, changed, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const { violations } = await axe.run(container, {
    iframes: false,
    rules: { region: { enabled: false } },
  });
  expect(violations.map((violation) => violation.id)).toEqual([]);
}

const ready = () => screen.findByRole("heading", { level: 1, name: "Payer l’acompte" });

describe("a ticket's page (KO-905, board FinTicketsTicket)", () => {
  it("reads the ticket's page from its address, whatever the key's case", () => {
    expect(pageOf("/ticket/TK-110", OVERVIEW)).toEqual({ ticket: "TK-110" });
    expect(pageOf("/ticket/tk-0110", OVERVIEW)).toEqual({ ticket: "TK-110" });
    expect(pageOf("/ticket/110", OVERVIEW)).toEqual({ ticket: "TK-110" });
    expect(pageOf("/ticket/abc", OVERVIEW)).toBe("sprints");
  });

  it("shows what TK-110 asks: its three features and 9 criteria, its scenarios, when it is done", async () => {
    const { view, navigate, user } = open();
    await ready();
    expect(screen.getByText("À relire")).toBeTruthy();
    expect(screen.getByText("TK-110 · Sprint 2 · Moussa et son agent")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Fonctionnalités 9 critères" })).toBeTruthy();
    const rows = within(screen.getByRole("region", { name: /Fonctionnalités/ })).getAllByRole(
      "button",
    );
    expect(rows.map((row) => row.textContent)).toEqual([
      "F-016Payer un acomptePaiement de l’acompte5 critèreschevron_right",
      "F-017Recevoir un reçuPaiement de l’acompte2 critèreschevron_right",
      "F-011Garder le créneau pendant le paiementRéservation d’un créneau2 critèreschevron_right",
    ]);
    await user.click(rows[0] as HTMLElement);
    expect(shell.openApp).toHaveBeenCalledWith("functional", "/feature/F-016");
    expect(
      screen.getByText(
        "9 scénarios, un par critère, étiquetés @TS-016, @TS-017, @TS-011 dans les tests. La CI les rejoue à chaque pull request.",
      ),
    ).toBeTruthy();
    const done = within(screen.getByRole("region", { name: "Fait quand" })).getAllByRole(
      "listitem",
    );
    expect(done.map((line) => line.textContent)).toEqual([
      "checkChaque critère a son test, et tous passent.",
      "checkL’écran construit ne s’écarte pas de plus de 4 px de l’écran validé.",
      "checkUne personne a relu et fusionné la pull request sur GitHub.",
    ]);
    const side = screen.getByRole("complementary", { name: "Écran validé" });
    expect(within(side).getByRole("figure", { name: "Maquette de S-06" })).toBeTruthy();
    expect(side.querySelector("iframe")?.getAttribute("sandbox")).toBe("");
    expect(
      within(side).getByText("Validé par Marie le 8 févr., ordinateur et téléphone"),
    ).toBeTruthy();
    expect(
      within(side).getByRole("button", { name: "Comparer avec l’écran construit" }),
    ).toBeTruthy();
    expect(within(side).getByText("Moussa Keita")).toBeTruthy();
    expect(within(side).getByText("avec Claude Code, branché par MCP")).toBeTruthy();
    const trail = screen.getByRole("navigation", { name: "Chemin dans la fenêtre" });
    expect(trail.textContent).toBe("Sprint 2chevron_rightTK-110");
    const line = within(screen.getByRole("list", { name: "Sprints" })).getAllByRole("button")[1];
    expect(line?.getAttribute("aria-current")).toBe("page");
    await user.click(within(trail).getByRole("button", { name: "Sprint 2" }));
    expect(navigate).toHaveBeenCalledWith("/sprint/2");
    await user.click(screen.getByRole("button", { name: "Retour au sprint" }));
    expect(navigate).toHaveBeenLastCalledWith("/sprint/2");
    await a11y(view.container);
  });

  it("says when there is no screen, no person and no agent, and opens no feature without Functional", async () => {
    shell.hasApp.mockImplementation(() => false);
    open({
      ticket: async () =>
        ticketOf({
          ticket: { ...ticketOf().ticket, assignee: null, agent: null, blockedReason: "attend" },
          screen: null,
          criteria: null,
          features: [
            { id: "F-020", title: null, group: null, criteria: null, scenario: "@TS-020" },
          ],
        }),
    });
    await ready();
    expect(screen.getByText("TK-110 · Sprint 2 · Pas encore attribué")).toBeTruthy();
    expect(screen.getByText("Bloqué : attend")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Fonctionnalités" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /F-020/ })).toBeNull();
    expect(
      screen.getByText(
        "Un scénario par critère, étiqueté @TS-020 dans les tests. La CI les rejoue à chaque pull request.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/ne s’écarte pas/)).toBeNull();
    const side = screen.getByRole("complementary", { name: "Écran validé" });
    expect(within(side).getByText("Pas d’écran pour ce ticket.")).toBeTruthy();
    expect(within(side).getByText("Pas encore attribué")).toBeTruthy();
  });

  it("says a screen not drawn nor validated yet, a person without agent, and hides the comparison", async () => {
    const base = ticketOf();
    open({
      ticket: async () =>
        ticketOf({
          ticket: { ...base.ticket, agent: null, assignee: { id: "x", name: null } },
          screen: { id: "S-06", title: null, mockup: null, validated: null, pushed: false },
        }),
    });
    await ready();
    expect(screen.getByText("TK-110 · Sprint 2 · Pas encore attribué")).toBeTruthy();
    const side = screen.getByRole("complementary", { name: "Écran validé" });
    expect(within(side).getByText("Pas encore dessiné")).toBeTruthy();
    expect(within(side).getByText("Pas encore validé par le client.")).toBeTruthy();
    expect(within(side).queryByRole("button")).toBeNull();
    expect(within(side).queryByText(/branché par MCP/)).toBeNull();
  });

  it("says who validated without a name for a former member, and another agent in words", async () => {
    const base = ticketOf();
    open({
      ticket: async () =>
        ticketOf({
          ticket: { ...base.ticket, agent: { client: "other" } },
          screen: {
            ...(base.screen as NonNullable<TicketRead["screen"]>),
            validated: { by: null, at: "2027-02-08T10:00:00.000Z", supports: ["phone"] },
          },
        }),
    });
    await ready();
    expect(screen.getByText("Validé le 8 févr., téléphone")).toBeTruthy();
    expect(screen.getByText("avec son agent, branché par MCP")).toBeTruthy();
  });

  it("lists the ticket's history, newest first, and says an empty session and pull request", async () => {
    const { user } = open();
    await ready();
    await user.click(screen.getByRole("tab", { name: "Session" }));
    expect(await screen.findByText("Aucun agent n’a encore pris ce ticket.")).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Pull request" }));
    expect(await screen.findByText("Pas encore de pull request.")).toBeTruthy();
    expect(
      screen.getByText(
        "Koklo la trouve par sa branche tk-110-payer-l-acompte… ou par son titre qui finit par (TK-110), puis lance ses contrôles.",
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Historique" }));
    const history = await screen.findByRole("region", { name: "Historique de TK-110" });
    expect(
      within(history)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Karim a passé TK-110 à « À relire »10 févr. 10:42",
      "Awa a créé 14 tickets pour v0.1.09 févr. 11:00",
    ]);
  });

  it("says an empty or partial history, and a history that cannot be read", async () => {
    const empty = open({ history: async () => ({ entries: [], complete: false }) });
    await ready();
    await empty.user.click(screen.getByRole("tab", { name: "Historique" }));
    expect(await screen.findByText("Rien n’est encore arrivé à ce ticket.")).toBeTruthy();
    expect(
      screen.getByText("Les entrées plus anciennes du journal du projet ne sont pas lues ici."),
    ).toBeTruthy();
    cleanup();
    const failed = open({ history: () => Promise.reject(new Error("down")) });
    await ready();
    await failed.user.click(screen.getByRole("tab", { name: "Historique" }));
    expect((await screen.findByRole("alert")).textContent).toBe("L’historique n’a pas pu être lu.");
  });

  it("says a ticket the project does not have, and goes back to the sprints", async () => {
    const { navigate, user } = open({
      path: "/ticket/TK-999",
      ticket: () => Promise.reject(new Error("none")),
      errorKey: "tickets.error.noTicket",
    });
    expect(await screen.findByRole("heading", { name: "Ce ticket n’existe pas." })).toBeTruthy();
    expect(screen.getByText("Aucun ticket TK-999 dans ce projet.")).toBeTruthy();
    const trail = screen.getByRole("navigation", { name: "Chemin dans la fenêtre" });
    expect(trail.textContent).toBe("Sprintschevron_rightTK-999");
    await user.click(screen.getByRole("button", { name: "Retour aux sprints" }));
    expect(navigate).toHaveBeenCalledWith("/sprints");
  });

  it("says when the ticket cannot be read, and reads it again", async () => {
    let fail = true;
    const { read, user } = open({
      ticket: () => (fail ? Promise.reject(new Error("down")) : Promise.resolve(ticketOf())),
    });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Les tickets n’ont pas pu être lus.",
    );
    expect(screen.getByRole("heading", { level: 1, name: "TK-110" })).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await ready();
    expect(read.mock.calls.filter(([operation]) => operation === "tickets.ticket")).toHaveLength(2);
  });
});

/** TK-110's session of board FinTicketsSession: Moussa's Claude Code, its first steps. */
function sessionOf(extra: Record<string, unknown> = {}, steps = STEPS) {
  return {
    session: {
      state: "working",
      client: "claude-code",
      person: { id: "moussa", name: "Moussa Keita", role: "dev" },
      startedAt: "2027-02-19T08:11:00.000Z",
      endedAt: null,
      steps,
      ...extra,
    },
  };
}

const STEPS = [
  {
    id: "s1",
    at: "2027-02-19T08:12:00.000Z",
    source: "koklo",
    text: "A lu TK-110 : 3 fonctionnalités, 9 critères et l’écran S-06",
  },
  {
    id: "s2",
    at: "2027-02-19T08:13:00.000Z",
    source: "agent",
    text: "A créé la branche tk-110-acompte",
  },
];

describe("a ticket's Session tab (KO-906, board FinTicketsSession)", () => {
  it("shows the agent, its rights, and its steps with their time, adding a reported one live", async () => {
    let steps = STEPS;
    const { user, changed, view } = open({ session: async () => sessionOf({}, steps) });
    await ready();
    await user.click(screen.getByRole("tab", { name: "Session" }));
    expect(await screen.findByText("Agent de Moussa · Claude Code, branché par MCP")).toBeTruthy();
    expect(
      screen.getByText("Il agit avec les droits de Moussa (Développeur). Il ne fusionne pas."),
    ).toBeTruthy();
    const list = screen.getByRole("list", { name: "Étapes de la session" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "09:12A lu TK-110 : 3 fonctionnalités, 9 critères et l’écran S-06",
      "09:13A créé la branche tk-110-acompte",
    ]);
    steps = [
      ...STEPS,
      {
        id: "s3",
        at: "2027-02-19T08:40:00.000Z",
        source: "agent",
        text: "A écrit 9 tests, un par critère",
      },
    ];
    changed();
    expect(await screen.findByText("A écrit 9 tests, un par critère")).toBeTruthy();
    await a11y(view.container);
  });

  it("says an ended session, another agent, an unknown role and no step yet", async () => {
    const { user } = open({
      session: async () =>
        sessionOf(
          {
            state: "ended",
            endedAt: "2027-02-19T10:02:00.000Z",
            client: "other",
            person: { id: "moussa", name: "Moussa Keita", role: null },
          },
          [],
        ),
    });
    await ready();
    await user.click(screen.getByRole("tab", { name: "Session" }));
    expect(await screen.findByText("Agent de Moussa, branché par MCP")).toBeTruthy();
    expect(screen.getByText("Il agit avec les droits de Moussa. Il ne fusionne pas.")).toBeTruthy();
    expect(screen.getByText("L’agent n’a encore rien signalé.")).toBeTruthy();
    expect(screen.getByText("Session terminée à 11:02.")).toBeTruthy();
  });

  it("says when the session cannot be read", async () => {
    const { user } = open({ session: async () => Promise.reject(new Error("down")) });
    await ready();
    await user.click(screen.getByRole("tab", { name: "Session" }));
    expect((await screen.findByRole("alert")).textContent).toBe("La session n’a pas pu être lue.");
  });
});

/** TK-110's pull request #42 as board FinTicketsPR shows it, or changed by `extra`. */
function pullRequestOf(extra: Record<string, unknown> = {}) {
  const check = (id: string, state: string, detail: string) => ({ id, state, detail });
  return {
    key: "TK-110",
    conventions: { branch: "tk-110-payer-l-acompte", titleSuffix: "(TK-110)" },
    pullRequest: {
      repository: "acme/portail",
      number: 42,
      title: "Payer l’acompte (TK-110)",
      url: "https://github.com/acme/portail/pull/42",
      headBranch: "tk-110-acompte",
      base: "develop",
      state: "open",
      openedAt: "2027-02-19T09:42:00.000Z",
      mergedAt: null,
      openedBy: { kind: "agent", name: "Moussa Keita", login: "moussa-k" },
      checks: [
        check("tests", "passed", "48 sur 48 passent"),
        check("scenarios", "passed", "9 sur 9 : @TS-016, @TS-017, @TS-011"),
        check("screen", "pending", "Pas encore d’écran construit."),
        check("version", "passed", "Le ticket fait partie de spec-v0.1.0"),
        check("review", "pending", "Awa ou Karim, sur GitHub"),
      ],
      blocking: false,
      checkedAt: "2027-02-19T09:58:00.000Z",
      ...extra,
    },
  };
}

describe("a ticket's Pull request tab (KO-907, board FinTicketsPR)", () => {
  it("shows #42, its branch, who opened it, Ouvrir sur GitHub, its five checks and that Koklo never merges", async () => {
    const { user, view } = open({ pullRequest: async () => pullRequestOf() });
    await ready();
    await user.click(screen.getByRole("tab", { name: "Pull request" }));
    expect(await screen.findByText("#42 · Payer l’acompte (TK-110)")).toBeTruthy();
    expect(
      screen.getByText(
        "Branche tk-110-acompte vers develop · ouverte par l’agent de Moussa à 10:42",
      ),
    ).toBeTruthy();
    const link = screen.getByRole("link", { name: "Ouvrir sur GitHub" });
    expect(link.getAttribute("href")).toBe("https://github.com/acme/portail/pull/42");
    expect(link.getAttribute("target")).toBe("_blank");
    const checks = screen.getByRole("list", { name: "Contrôles" });
    expect(
      within(checks)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "check_circleTests48 sur 48 passent",
      "check_circleScénarios du ticket9 sur 9 : @TS-016, @TS-017, @TS-011",
      "scheduleÉcran conforme à l’écran validéPas encore d’écran construit.",
      "check_circleVersion signéeLe ticket fait partie de spec-v0.1.0",
      "scheduleRelecture humaineAwa ou Karim, sur GitHub",
    ]);
    expect(within(checks).getAllByRole("img", { name: "réussi" })).toHaveLength(3);
    expect(within(checks).getAllByRole("img", { name: "en attente" })).toHaveLength(2);
    expect(
      screen.getByText(
        "Koklo lance les contrôles et ne fusionne jamais : une personne fusionne sur GitHub.",
      ),
    ).toBeTruthy();
    await a11y(view.container);
  });

  it("says a blocking check, a merged or closed pull request and who opened it otherwise", async () => {
    let pull = pullRequestOf({
      blocking: true,
      openedBy: { kind: "person", name: "Karim Haidara", login: null },
    });
    const { user, changed } = open({ pullRequest: async () => pull });
    await ready();
    await user.click(screen.getByRole("tab", { name: "Pull request" }));
    expect(
      await screen.findByText(
        "Branche tk-110-acompte vers develop · ouverte par Karim à 10:42 · un contrôle bloque",
      ),
    ).toBeTruthy();
    pull = pullRequestOf({
      state: "merged",
      openedBy: { kind: "github", name: null, login: "moussa-k" },
    });
    changed();
    expect(
      await screen.findByText(
        "Branche tk-110-acompte vers develop · ouverte par moussa-k à 10:42 · fusionnée sur GitHub",
      ),
    ).toBeTruthy();
    pull = pullRequestOf({
      state: "closed",
      openedBy: { kind: "github", name: null, login: null },
    });
    changed();
    expect(
      await screen.findByText(
        "Branche tk-110-acompte vers develop · ouverte à 10:42 · fermée sans fusion",
      ),
    ).toBeTruthy();
  });

  it("leads to the comparison while the built screen drifts (KO-908, board FinTicketsEcart)", async () => {
    const pull = pullRequestOf({ blocking: true });
    const checks = pull.pullRequest.checks.map((item) =>
      item.id === "screen"
        ? {
            ...item,
            state: "failed",
            detail: "S-06 · le bouton « Payer » est 6 px trop bas, seuil 4 px",
          }
        : item,
    );
    const { user, navigate } = open({
      pullRequest: async () => ({ ...pull, pullRequest: { ...pull.pullRequest, checks } }),
    });
    await ready();
    await user.click(screen.getByRole("button", { name: "Comparer avec l’écran construit" }));
    expect(navigate).toHaveBeenLastCalledWith("/ticket/TK-110/compare");
    await user.click(screen.getByRole("tab", { name: "Pull request" }));
    await user.click(await screen.findByRole("button", { name: "Comparer avec l’écran validé" }));
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("link", { name: "Ouvrir sur GitHub" })).toBeNull();
  });

  it("keeps the last known checks when a read fails later, and says one that cannot be read", async () => {
    let fails = false;
    const { user, changed } = open({
      pullRequest: async () => {
        if (fails) throw new Error("down");
        return pullRequestOf();
      },
    });
    await ready();
    await user.click(screen.getByRole("tab", { name: "Pull request" }));
    expect(await screen.findByText("#42 · Payer l’acompte (TK-110)")).toBeTruthy();
    fails = true;
    changed();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByText("#42 · Payer l’acompte (TK-110)")).toBeTruthy();
    cleanup();
    const failed = open({ pullRequest: async () => Promise.reject(new Error("down")) });
    await ready();
    await failed.user.click(screen.getByRole("tab", { name: "Pull request" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "La pull request de ce ticket n’a pas pu être lue.",
    );
  });
});
