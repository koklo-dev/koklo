// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ActionsRead,
  type AgentsRead,
  actionsRoute,
  type LoggedActionRead,
  pageOf,
  type RightsRead,
} from "../src/domain/agents.ts";
import AgentsScreen from "../src/ui/app/agents-screen.tsx";

let current: ModuleHost;
const apps = new Set(["tickets"]);
const shell = { openApp: vi.fn(), hasApp: (key: string) => apps.has(key), layer: null };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
});

const MOUSSA = "0b7c6f9e-1d1a-4a8e-9a55-6a3a3a4f1e01";
const KARIM = "0b7c6f9e-1d1a-4a8e-9a55-6a3a3a4f1e02";

const TEAM: AgentsRead = {
  agents: [
    {
      id: MOUSSA,
      name: "Claude Code",
      client: "claude-code",
      machine: "MacBook Pro de Moussa",
      person: { id: "moussa", name: "Moussa Keita", role: "dev" },
      connectedAt: new Date("2027-02-10T09:00:00Z"),
      lastUsedAt: null,
      paused: null,
      mine: false,
      canManage: false,
    },
    {
      id: KARIM,
      name: "Codex",
      client: "codex",
      machine: null,
      person: { id: "karim", name: "Karim Haddad", role: "dev" },
      connectedAt: new Date("2027-02-10T09:00:00Z"),
      lastUsedAt: null,
      paused: null,
      mine: false,
      canManage: false,
    },
  ],
  people: [],
  mcpUrl: "https://mcp.koklo.atelier-lumiere.fr",
  you: { role: "designer", hasAgent: false, rights: [], reach: "design", canConnect: true },
};

/** 24 actions, the newest first, two about TK-110 (board FinAgentsActions). */
const LOG: LoggedActionRead[] = Array.from({ length: 24 }, (_, index) => {
  const moussa = index % 2 === 0;
  return {
    id: `a${index}`,
    operationId: "tickets.take",
    text: index === 0 || index === 5 ? `Passe TK-110 en cours (${index})` : `Action ${index}`,
    where: "Tickets",
    appId: "tickets",
    projectId: "p1",
    occurredAt: new Date(Date.now() - (index + 1) * 60_000).toISOString(),
    agent: {
      id: moussa ? MOUSSA : KARIM,
      name: moussa ? "Claude Code" : "Codex",
      client: moussa ? "claude-code" : "codex",
      person: moussa ? { id: "moussa", name: "Moussa Keita" } : { id: "karim", name: "Karim" },
    },
  };
});

/** What the server answers: 10 a page, the search in the words, one person's agents. */
function answer(input: { page?: number; query?: string; personId?: string }): ActionsRead {
  const page = input.page ?? 1;
  const found = LOG.filter(
    (line) =>
      (!input.query || line.text.toLowerCase().includes(input.query.toLowerCase())) &&
      (!input.personId || line.agent.person.id === input.personId),
  );
  return {
    actions: found.slice((page - 1) * 10, page * 10),
    total: found.length,
    page,
    perPage: 10,
  };
}

const RIGHTS: RightsRead = {
  rows: [
    { id: "readSpec", humanOnly: false },
    { id: "propose", humanOnly: false },
    { id: "takeTicket", humanOnly: false },
    { id: "pullRequest", humanOnly: false },
    { id: "editMockup", humanOnly: false },
    { id: "freeze", humanOnly: true },
    { id: "merge", humanOnly: true },
    { id: "sign", humanOnly: true },
  ],
  columns: [
    {
      roles: ["owner", "admin", "dev"],
      answers: {
        readSpec: "yes",
        propose: "yes",
        takeTicket: "yes",
        pullRequest: "yes",
        editMockup: "yes",
        freeze: "never",
        merge: "never",
        sign: "never",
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
        freeze: "never",
        merge: "never",
        sign: "never",
      },
    },
  ],
};

function open(
  path: string,
  options: {
    actions?: (input: never) => Promise<ActionsRead>;
    rights?: () => Promise<RightsRead>;
  } = {},
) {
  const read = vi.fn((operation: string, input: unknown) => {
    if (operation === "agents.list") return Promise.resolve(TEAM);
    if (operation === "tickets.agentActivity") return Promise.resolve({ agents: [] });
    if (operation === "agents.actions") {
      return options.actions
        ? options.actions(input as never)
        : Promise.resolve(answer(input as { page?: number }));
    }
    if (operation === "agents.rights") return (options.rights ?? (async () => RIGHTS))();
    return Promise.reject(new Error(operation));
  });
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    read,
    call: vi.fn(),
    can: () => true,
    errorOf: () => undefined,
    proposalErrorText: () => undefined,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <AgentsScreen appKey="agents" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { read, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

const rowsOf = (name: string) =>
  within(screen.getByRole("table", { name })).getAllByRole("row").slice(1);

describe("what the agents did (KO-911, FinAgentsActions)", () => {
  it("reads its pages", () => {
    expect(pageOf("/actions")).toEqual({ kind: "actions", person: null });
    expect(pageOf(actionsRoute("moussa"))).toEqual({ kind: "actions", person: "moussa" });
    expect(pageOf("/rights")).toEqual({ kind: "rights" });
  });

  it("shows 10 actions a page, newest first, with the agent and its person, and opens where it happened", async () => {
    const { read, user, view } = open("/actions");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Ce qu’ils ont fait" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Chaque action d’un agent, avec la personne pour qui il agit. Rien ne s’efface.",
      ),
    ).toBeTruthy();
    await screen.findByRole("table", { name: "Les actions des agents" });
    const rows = rowsOf("Les actions des agents");
    expect(rows).toHaveLength(10);
    expect(rows[0]?.textContent).toMatch(
      /^Aujourd’hui \d{1,2} h \d{2}Claude Code · MoussaPasse TK-110 en cours \(0\)Tickets/,
    );
    expect(screen.getByText("1–10 sur 24")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Ce qu’ils ont fait/ }).getAttribute("aria-current"),
    ).toBeTruthy();
    await user.click(within(rows[0] as HTMLElement).getByRole("button"));
    expect(shell.openApp).toHaveBeenCalledWith("tickets");
    await user.click(screen.getByRole("button", { name: "Page 3" }));
    await waitFor(() => expect(rowsOf("Les actions des agents")).toHaveLength(4));
    expect(read).toHaveBeenCalledWith("agents.actions", { page: 3 });
    await a11y(view.container);
  });

  it("finds TK-110's two actions, and says a search without result", async () => {
    const { user } = open("/actions");
    const field = await screen.findByRole("searchbox", { name: "Rechercher" });
    await user.type(field, "TK-110");
    await waitFor(() => expect(rowsOf("Les actions des agents")).toHaveLength(2));
    expect(screen.getByText("1–2 sur 2")).toBeTruthy();
    await user.clear(field);
    await user.type(field, "zzz");
    expect(await screen.findByText("Aucune action ne correspond à « zzz ».")).toBeTruthy();
  });

  it("keeps one person's agents from Par personne, and goes back to all", async () => {
    const { read, navigate, user } = open(actionsRoute("moussa"));
    expect(await screen.findByText("Les agents de Moussa seulement.")).toBeTruthy();
    await screen.findByRole("table", { name: "Les actions des agents" });
    expect(read).toHaveBeenCalledWith("agents.actions", { page: 1, personId: "moussa" });
    const people = within(screen.getByRole("list", { name: "Par personne" })).getAllByRole(
      "button",
    );
    await user.click(people[1] as HTMLElement);
    expect(navigate).toHaveBeenCalledWith("/actions/person/karim");
    await user.click(screen.getByRole("button", { name: "Tout afficher" }));
    expect(navigate).toHaveBeenCalledWith("/actions");
  });

  it("says no action yet, and a failure with Réessayer", async () => {
    const empty = open("/actions", {
      actions: async () => ({ actions: [], total: 0, page: 1, perPage: 10 }),
    });
    expect(await screen.findByText("Aucun agent n’a encore rien fait dans Koklo.")).toBeTruthy();
    empty.view.unmount();
    let fail = true;
    const { user } = open("/actions", {
      actions: async (input) => {
        if (fail) throw new Error("down");
        return answer(input);
      },
    });
    expect(await screen.findByText("Les actions des agents n’ont pas pu être lues.")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("table", { name: "Les actions des agents" })).toBeTruthy();
  });
});

describe("the agents' rights (KO-911, FinAgentsDroits)", () => {
  it("shows the matrix by role: Jamais for what stays human, Non for the Designer's tickets", async () => {
    const { view } = open("/rights");
    expect(await screen.findByRole("heading", { level: 1, name: "Droits" })).toBeTruthy();
    await screen.findByRole("table", { name: "Droits" });
    const table = screen.getByRole("table", { name: "Droits" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Ce que l’agent peut faire", "Propriétaire, Admin, Développeur", "Designer"]);
    const rows = rowsOf("Droits").map((row) => row.textContent);
    expect(rows).toEqual([
      "Lire le cadrage et les écrans validésOuiOui",
      "Proposer dans le cadrageOuiOui",
      "Prendre un ticket, changer son étatOuiNon",
      "Ouvrir une pull request, lancer les contrôlesOuiNon",
      "Retoucher un écran dans MaquettesOuiOui",
      "Figer un livrableJamaisJamais",
      "Fusionner une pull requestJamaisJamais",
      "Signer une version ou un PVJamaisJamais",
    ]);
    expect(screen.getByText(/Fusionner et signer restent des gestes humains/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Droits/ }).getAttribute("aria-current"),
    ).toBeTruthy();
    await a11y(view.container);
  });

  it("says when the rights could not be read", async () => {
    open("/rights", {
      rights: async () => {
        throw new Error("down");
      },
    });
    expect(await screen.findByText("Les droits n’ont pas pu être lus.")).toBeTruthy();
  });
});
