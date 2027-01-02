// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRead } from "../src/operations/overview.ts";
import TicketsScreen from "../src/ui/app/tickets-screen.tsx";

let current: ModuleHost;
const apps = new Set<string>();
const shell = { openApp: vi.fn(), hasApp: (key: string) => apps.has(key) };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
  apps.clear();
});

const BUILT: OverviewRead = {
  version: { number: "0.1.0", state: "construction" },
  brokenDown: true,
  proposed: null,
  tickets: { total: 9, done: 7 },
  sprints: [{ number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17", total: 7, done: 7 }],
  agents: { working: 2 },
  canManage: true,
};

const MOUSSA = "0b7c6f9e-1d1a-4a8e-9a55-6a3a3a4f1e01";
const KARIM = "0b7c6f9e-1d1a-4a8e-9a55-6a3a3a4f1e02";

/** Board FinTicketsAgents: Moussa's Claude Code and Karim's Codex at work, Léa without agent, Awa not building. */
const TEAM = {
  agents: [
    {
      id: MOUSSA,
      client: "claude-code",
      person: { id: "moussa", name: "Moussa Keita", role: "dev" },
      paused: null,
    },
    {
      id: KARIM,
      client: "codex",
      person: { id: "karim", name: "Karim Haddad", role: "dev" },
      paused: null,
    },
  ],
  people: [
    { id: "awa", name: "Awa Diallo", role: "owner" },
    { id: "moussa", name: "Moussa Keita", role: "dev" },
    { id: "karim", name: "Karim Haddad", role: "dev" },
    { id: "lea", name: "Léa Martin", role: "designer" },
  ],
  mcpUrl: "https://mcp.koklo.atelier-lumiere.fr",
};

const activity = (agentId: string, key: string, now: string) => ({
  agentId,
  key,
  title: "T",
  kind: "working",
  now,
  detail: now,
  startedAt: "2027-02-19T08:00:00.000Z",
});

function open(options: { team?: () => Promise<unknown>; activity?: () => Promise<unknown> } = {}) {
  const read = vi.fn((operation: string) => {
    if (operation === "tickets.overview") return Promise.resolve(BUILT);
    if (operation === "agents.list") return (options.team ?? (async () => TEAM))();
    if (operation === "tickets.agentActivity") {
      return (
        options.activity ??
        (async () => ({
          agents: [
            activity(MOUSSA, "TK-110", "attend la relecture"),
            activity(KARIM, "TK-112", "un contrôle bloque"),
          ],
        }))
      )();
    }
    return Promise.reject(new Error(operation));
  });
  current = {
    projectId: "p1",
    version: "0.1.0",
    read,
    call: read,
    can: () => true,
    errorOf: () => undefined,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const navigate = vi.fn();
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <TicketsScreen appKey="tickets" path="/agents" params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { read, navigate, view, user: userEvent.setup() };
}

describe("the Tickets app's Agents (KO-910)", () => {
  it("lists the agents at work and who builds without one, with the command to connect one (FinTicketsAgents)", async () => {
    const { view, user } = open();
    expect(await screen.findByRole("heading", { level: 1, name: "Agents" })).toBeTruthy();
    const table = await screen.findByRole("table", { name: "Les agents de l’équipe" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "MKMoussaClaude CodeDéveloppeurTK-110 · attend la relecture",
      "KHKarimCodexDéveloppeurTK-112 · un contrôle bloque",
      "LMLéaPas d’agent branchéDesignerRelit les écrans construits",
    ]);
    expect(screen.getByText("1–3 sur 3")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Brancher votre agent" })).toBeTruthy();
    const command = "claude mcp add --transport http koklo https://mcp.koklo.atelier-lumiere.fr";
    expect(screen.getByText(command)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Copier/ }));
    expect(await navigator.clipboard.readText()).toBe(command);
    expect(await screen.findByRole("button", { name: /Copié/ })).toBeTruthy();
    const line = within(screen.getByRole("list", { name: "Équipe" })).getByRole("button");
    expect(line.getAttribute("aria-current")).toBe("page");
    const result = await axe.run(view.container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });

  it("opens an agent's sheet in the Agents app where it is on, and says a paused or idle agent", async () => {
    apps.add("agents");
    const { user } = open({
      team: async () => ({
        ...TEAM,
        agents: [TEAM.agents[0], { ...TEAM.agents[1], paused: { at: "x", by: "Awa" } }],
      }),
      activity: () => Promise.reject(new Error("down")),
    });
    const table = await screen.findByRole("table", { name: "Les agents de l’équipe" });
    expect(within(table).getByText("Aucun ticket en cours")).toBeTruthy();
    expect(within(table).getByText("En pause")).toBeTruthy();
    await user.click(within(table).getByText("Moussa"));
    expect(shell.openApp).toHaveBeenCalledWith("agents", `/agent/${MOUSSA}`);
  });

  it("says when the team cannot be read, and reads it again", async () => {
    let fail = true;
    const { user } = open({
      team: async () => {
        if (fail) throw new Error("down");
        return TEAM;
      },
    });
    expect(await screen.findByText("Les agents n’ont pas pu être lus.")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("table", { name: "Les agents de l’équipe" })).toBeTruthy();
  });
});
