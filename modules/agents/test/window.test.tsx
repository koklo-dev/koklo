// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActivityRead, AgentRead, AgentSheetRead, AgentsRead } from "../src/domain/agents.ts";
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
  apps.clear();
  apps.add("tickets");
});

const MOUSSA = "0b7c6f9e-1d1a-4a8e-9a55-6a3a3a4f1e01";
const KARIM = "0b7c6f9e-1d1a-4a8e-9a55-6a3a3a4f1e02";
const AWA = "0b7c6f9e-1d1a-4a8e-9a55-6a3a3a4f1e03";
const now = Date.now();

const agent = (extra: Partial<AgentRead> & Pick<AgentRead, "id">): AgentRead => ({
  name: "Claude Code",
  client: "claude-code",
  machine: "MacBook Pro de Moussa",
  person: { id: "moussa", name: "Moussa Keita", role: "dev" },
  connectedAt: new Date("2027-02-10T09:00:00Z"),
  lastUsedAt: new Date(now - 2 * 60_000),
  paused: null,
  mine: false,
  canManage: false,
  ...extra,
});

/** Board FinAgents: Moussa's Claude Code, Karim's Codex, Awa's paused Claude Code. */
const TEAM: AgentsRead = {
  agents: [
    agent({ id: MOUSSA }),
    agent({
      id: KARIM,
      client: "codex",
      machine: "Poste fixe de Karim",
      person: { id: "karim", name: "Karim Haddad", role: "dev" },
      lastUsedAt: new Date(now - 5 * 60_000),
    }),
    agent({
      id: AWA,
      machine: null,
      person: { id: "awa", name: "Awa Diallo", role: "owner" },
      paused: { at: new Date(now - 3_600_000), by: "Awa Diallo" },
      lastUsedAt: null,
      mine: true,
      canManage: true,
    }),
  ],
  people: [
    { id: "awa", name: "Awa Diallo", role: "owner" },
    { id: "moussa", name: "Moussa Keita", role: "dev" },
  ],
  mcpUrl: "https://mcp.koklo.atelier-lumiere.fr",
  you: { role: "owner", hasAgent: true, rights: ["readSpec"], reach: "build", canConnect: true },
};

const ACTIVITY: ActivityRead[] = [
  {
    agentId: MOUSSA,
    key: "TK-110",
    title: "Rappel par SMS la veille",
    kind: "review",
    now: "attend la relecture",
    detail: "Pull request #42 ouverte, elle attend la relecture de Karim.",
    startedAt: "2027-02-19T08:00:00.000Z",
  },
];

const sheetOf = (line: AgentRead, extra: Partial<AgentSheetRead> = {}): AgentSheetRead => ({
  ...line,
  rights: ["readSpec", "takeTicket", "pullRequest", "propose"],
  actions: [
    {
      id: "a1",
      operationId: "tickets.linkPullRequest",
      text: "Ouvre la pull request #42 sur TK-110",
      where: "Tickets",
      projectId: "p1",
      occurredAt: new Date(now - 60_000).toISOString(),
    },
  ],
  ...extra,
});

function open(
  options: {
    path?: string;
    list?: () => Promise<AgentsRead>;
    activity?: () => Promise<{ agents: ActivityRead[] }>;
    sheet?: (id: string) => Promise<AgentSheetRead>;
    write?: (operation: string, input: unknown) => Promise<unknown>;
  } = {},
) {
  const read = vi.fn((operation: string, input: unknown) => {
    if (operation === "agents.list") return (options.list ?? (async () => TEAM))();
    if (operation === "tickets.agentActivity") {
      return (options.activity ?? (async () => ({ agents: ACTIVITY })))();
    }
    if (operation === "agents.get") {
      const id = (input as { agentId: string }).agentId;
      const line = TEAM.agents.find((one) => one.id === id);
      return options.sheet
        ? options.sheet(id)
        : line
          ? Promise.resolve(sheetOf(line))
          : Promise.reject({ key: "agents.error.notFound" });
    }
    return Promise.reject(new Error(operation));
  });
  const call = vi.fn((operation: string, input: unknown) =>
    (options.write ?? (async () => ({})))(operation, input),
  );
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    read,
    call,
    can: () => true,
    errorOf: (error: unknown) =>
      error && typeof error === "object" && "key" in error
        ? { key: String((error as { key: string }).key), params: {} }
        : undefined,
    proposalErrorText: () => undefined,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <AgentsScreen appKey="agents" path={options.path ?? "/"} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { read, call, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("the Agents window (KO-909)", () => {
  it("lists the team's agents, what each does now and its last action, never a token (FinAgents)", async () => {
    const { read, navigate, view, user } = open();
    expect(await screen.findByRole("heading", { level: 1, name: "Agents" })).toBeTruthy();
    expect(read).toHaveBeenCalledWith("tickets.agentActivity", { projectId: "p1" });
    const table = screen.getByRole("table", { name: "Les agents de l’équipe" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent?.replace(/[\u00a0\u202f]/g, " "))).toEqual([
      "MKMoussa KeitaClaude CodeMacBook Pro de MoussaTK-110 · attend la relectureil y a 2 minchevron_right",
      "KHKarim HaddadCodexPoste fixe de KarimAucun ticket en coursil y a 5 minchevron_right",
      "ADAwa DialloClaude CodePoste non préciséEn pauseJamaischevron_right",
    ]);
    expect(screen.getByText("1–3 sur 3")).toBeTruthy();
    expect(screen.getByText(/Aucun agent ne fusionne ni ne signe\./)).toBeTruthy();
    // The sidebar: the agents with their count, the pages to come, each person and her agent.
    const people = within(screen.getByRole("list", { name: "Par personne" })).getAllByRole(
      "button",
    );
    expect(people.map((line) => line.textContent)).toEqual([
      "MoussaClaude Code",
      "KarimCodex",
      "AwaClaude Code",
    ]);
    await user.click(screen.getByRole("button", { name: /Ce qu’ils ont fait/ }));
    expect(navigate).toHaveBeenCalledWith("/actions");
    await user.click(screen.getByRole("button", { name: /Droits/ }));
    expect(navigate).toHaveBeenCalledWith("/rights");
    await user.click(people[1] as HTMLElement);
    expect(navigate).toHaveBeenCalledWith(`/agent/${KARIM}`);
    await user.click(within(rows[0] as HTMLElement).getByRole("button"));
    expect(navigate).toHaveBeenCalledWith(`/agent/${MOUSSA}`);
    await a11y(view.container);
  });

  it("tells Léa without agent what hers could do with her rights (FinAgentsLea)", async () => {
    const lea: AgentsRead = {
      ...TEAM,
      agents: TEAM.agents.map((line) => ({ ...line, mine: false, canManage: false })),
      you: {
        role: "designer",
        hasAgent: false,
        rights: ["readSpec", "editMockup"],
        reach: "design",
        canConnect: true,
      },
    };
    const { view } = open({ list: async () => lea });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Agents de l’équipe" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Vous n’avez pas encore branché d’agent" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Votre agent pourra lire les écrans validés et retoucher une maquette, avec vos droits de Designer. Deux minutes suffisent.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Brancher mon agent" })).toBeTruthy();
    // Only the sidebar's line: the page's own button gives way to her card's.
    expect(screen.getAllByRole("button", { name: /Brancher un agent/ })).toHaveLength(1);
    await a11y(view.container);
  });

  it("lists the agents without what they do where the Tickets app is off or cannot say", async () => {
    apps.clear();
    const { read } = open();
    expect(await screen.findByText("MacBook Pro de Moussa")).toBeTruthy();
    expect(read).not.toHaveBeenCalledWith("tickets.agentActivity", expect.anything());
    cleanup();
    apps.add("tickets");
    open({ activity: () => Promise.reject(new Error("down")) });
    expect(await screen.findByText("MacBook Pro de Moussa")).toBeTruthy();
    expect(screen.getAllByText("Aucun ticket en cours")).toHaveLength(2);
  });

  it("says when no agent is plugged in", async () => {
    open({
      list: async () => ({
        ...TEAM,
        agents: [],
        you: { role: "owner", hasAgent: false, rights: [], reach: "read", canConnect: true },
      }),
    });
    expect(await screen.findByRole("heading", { name: "Aucun agent branché" })).toBeTruthy();
    expect(screen.queryByText("1–0 sur 0")).toBeNull();
    expect(
      screen.getByText(/lire le cadrage et les écrans validés, avec vos droits de Propriétaire/),
    ).toBeTruthy();
  });

  it("shows Moussa's agent at work, its rights and latest actions, without pausing for Karim (FinAgentsFiche)", async () => {
    const { navigate, user, view } = open({ path: `/agent/${MOUSSA}` });
    expect(await screen.findByRole("heading", { level: 1, name: "Claude Code" })).toBeTruthy();
    expect(
      screen.getByText("Moussa Keita · MacBook Pro de Moussa · branché le 10 févr."),
    ).toBeTruthy();
    expect(screen.getByText("Au travail")).toBeTruthy();
    expect(screen.getByText("· dernière action il y a 2 min")).toBeTruthy();
    expect(screen.getByText("TK-110 · Rappel par SMS la veille")).toBeTruthy();
    expect(
      screen.getByText("Pull request #42 ouverte, elle attend la relecture de Karim."),
    ).toBeTruthy();
    const can = within(screen.getByRole("region", { name: "Ce qu’il peut faire" }));
    expect(can.getAllByRole("listitem")).toHaveLength(4);
    const never = within(screen.getByRole("region", { name: "Ce qu’il ne fera jamais" }));
    expect(never.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "blockFusionner une pull request",
      "blockFiger un livrable ou signer une version",
      "blockLire les secrets et les clés",
    ]);
    expect(
      screen.getByText(
        "Les droits de Moussa : Développeur. Ils changent avec son rôle, dans Équipe.",
      ),
    ).toBeTruthy();
    const actions = within(screen.getByRole("table", { name: "Les dernières actions de l’agent" }));
    expect(actions.getAllByRole("row")[1]?.textContent).toMatch(
      /^Aujourd’hui \d{1,2} h \d{2}Claude Code · MoussaOuvre la pull request #42 sur TK-110Tickets/,
    );
    // Karim is neither its person, the Owner nor an Admin: no pause, no unplug.
    expect(screen.queryByRole("button", { name: "Mettre en pause" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Débrancher…" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ouvrir le ticket" }));
    expect(shell.openApp).toHaveBeenCalledWith("tickets", "/ticket/TK-110");
    // `Tout voir`: what Moussa's agents did (KO-911).
    await user.click(screen.getByRole("button", { name: /Tout voir/ }));
    expect(navigate).toHaveBeenCalledWith("/actions/person/moussa");
    await a11y(view.container);
  });

  it("pauses an agent, resumes it, and unplugs it once confirmed (FinAgentsPause)", async () => {
    let paused = false;
    const line = { ...(TEAM.agents[0] as AgentRead), canManage: true };
    const { call, navigate, user } = open({
      path: `/agent/${MOUSSA}`,
      sheet: async () =>
        sheetOf(line, paused ? { paused: { at: new Date(), by: "Awa Diallo" } } : {}),
      write: async (operation) => {
        if (operation === "agents.pause") paused = true;
        if (operation === "agents.resume") paused = false;
        return {};
      },
    });
    await user.click(await screen.findByRole("button", { name: "Mettre en pause" }));
    expect(call).toHaveBeenCalledWith("agents.pause", { agentId: MOUSSA });
    expect(
      await screen.findByText(
        "En pause, il ne prend aucun ticket. Ses droits restent, son historique aussi.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("En pause")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ouvrir le ticket" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Reprendre" }));
    expect(call).toHaveBeenCalledWith("agents.resume", { agentId: MOUSSA });
    expect(await screen.findByText("Au travail")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Débrancher…" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Débrancher Claude Code ?" });
    await user.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(call).not.toHaveBeenCalledWith("agents.revokeToken", expect.anything());
    await user.click(screen.getByRole("button", { name: "Débrancher…" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Débrancher" }),
    );
    expect(call).toHaveBeenCalledWith("agents.revokeToken", { tokenId: MOUSSA });
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith("/"));
  });

  it("says an action that failed, an agent unplugged since, and an idle agent without rights", async () => {
    const line = { ...(TEAM.agents[1] as AgentRead), canManage: true };
    const { user } = open({
      path: `/agent/${KARIM}`,
      sheet: async () => sheetOf(line, { rights: [], actions: [] }),
      write: () => Promise.reject(new Error("down")),
    });
    expect(await screen.findByText("Disponible")).toBeTruthy();
    expect(screen.getByText("Il n’a pas de ticket en cours.")).toBeTruthy();
    expect(screen.getByText("Son rôle ne lui donne aucun de ces droits.")).toBeTruthy();
    expect(screen.getByText("Aucune action encore.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Mettre en pause" }));
    expect(await screen.findByText("Cela n’a pas pu se faire. Réessayez.")).toBeTruthy();
    cleanup();
    const gone = open({
      path: `/agent/${MOUSSA}`,
      sheet: () => Promise.reject({ key: "agents.error.notFound" }),
    });
    expect(await screen.findByText("Cet agent n’est plus branché.")).toBeTruthy();
    await gone.user.click(screen.getByRole("button", { name: "Retour aux agents" }));
    expect(gone.navigate).toHaveBeenCalledWith("/");
    cleanup();
    let fail = true;
    open({
      path: `/agent/${MOUSSA}`,
      sheet: async () => {
        if (fail) throw new Error("down");
        return sheetOf(TEAM.agents[0] as AgentRead);
      },
    });
    expect(await screen.findByText("Les agents n’ont pas pu être lus.")).toBeTruthy();
    fail = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Claude Code" })).toBeTruthy();
  });

  it("shows the reading, a failure with Réessayer, and a refusal", async () => {
    open({ list: () => new Promise(() => undefined) });
    expect(screen.getByText("Lecture des agents…")).toBeTruthy();
    cleanup();
    let fail = true;
    const failed = open({
      list: async () => {
        if (fail) throw new Error("down");
        return TEAM;
      },
    });
    expect(await screen.findByRole("alert")).toBeTruthy();
    fail = false;
    await failed.user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Agents" })).toBeTruthy();
    cleanup();
    open({ list: () => Promise.reject({ key: "kit.error.forbidden" }) });
    expect(
      await screen.findByRole("heading", {
        name: "Votre rôle ne montre pas les agents de l’équipe.",
      }),
    ).toBeTruthy();
  });
});
