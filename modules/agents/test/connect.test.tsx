// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type AgentsRead,
  type AuthorizationRead,
  commandOf,
  pageOf,
  requestShown,
} from "../src/domain/agents.ts";
import AgentsScreen from "../src/ui/app/agents-screen.tsx";
import { browser } from "../src/ui/app/connect.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), hasApp: () => false, layer: null };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const REQUEST = "5a1c8d2e-0f4b-4c1a-9d3e-7b6a5c4d3e21";
const AGENT_ID = "5a1c8d2e-0f4b-4c1a-9d3e-7b6a5c4d3e99";
const MCP = "https://mcp.koklo.atelier-lumiere.fr";

const AWA: AgentsRead = {
  agents: [],
  people: [{ id: "awa", name: "Awa Diallo", role: "owner" }],
  mcpUrl: MCP,
  you: {
    role: "owner",
    hasAgent: false,
    rights: ["readSpec", "takeTicket", "pullRequest", "propose"],
    reach: "build",
    canConnect: true,
  },
};

const request = (extra: Partial<AuthorizationRead> = {}): AuthorizationRead => ({
  id: REQUEST,
  flow: "code",
  client: "claude-code",
  name: "Claude Code",
  machine: "MacBook Pro d’Awa",
  place: "Paris",
  createdAt: new Date(),
  expiresAt: new Date(Date.now() + 600_000),
  state: "pending",
  tokenId: null,
  ...extra,
});

function open(options: {
  path: string;
  list?: AgentsRead;
  requests?: () => AuthorizationRead[];
  canConnect?: boolean;
}) {
  const read = vi.fn(async (operation: string) => {
    if (operation === "agents.list") return options.list ?? AWA;
    throw new Error(operation);
  });
  const call = vi.fn(async (operation: string, _input: unknown) => {
    if (operation === "agents.authorizations") {
      return { canConnect: options.canConnect ?? true, requests: options.requests?.() ?? [] };
    }
    return { id: REQUEST, name: "Claude Code", state: "approved" };
  });
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    read,
    call,
    can: () => true,
    errorOf: () => undefined,
    proposalErrorText: () => undefined,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <AgentsScreen appKey="agents" path={options.path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { call, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("connecting an agent (KO-910)", () => {
  it("gives the command for the agent chosen, copies it, and waits for its call (FinAgentsBrancher)", async () => {
    const { call, user, view } = open({ path: "/connect" });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Brancher un agent" }),
    ).toBeTruthy();
    const agents = within(screen.getByRole("group", { name: "1. Votre agent" })).getAllByRole(
      "button",
    );
    expect(agents.map((one) => [one.textContent, one.getAttribute("aria-pressed")])).toEqual([
      ["Claude Code", "true"],
      ["Codex", "false"],
      ["Cursor", "false"],
      ["Autre agent", "false"],
    ]);
    expect(screen.getByText(`claude mcp add --transport http koklo ${MCP}`)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Copier" }));
    expect(await navigator.clipboard.readText()).toBe(
      `claude mcp add --transport http koklo ${MCP}`,
    );
    expect(await screen.findByRole("button", { name: "Copié" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Codex" }));
    expect(screen.getByText(`codex mcp add koklo --url ${MCP}`)).toBeTruthy();
    expect(call).toHaveBeenCalledWith("agents.authorizations", {});
    expect(
      screen.getByRole("button", { name: /Brancher un agent/ }).getAttribute("aria-current"),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "C’est collé" }));
    expect(screen.getByText("En attente")).toBeTruthy();
    await a11y(view.container);
  });

  it("asks Awa on the page her agent opened, and sends her browser back to it (FinAgentsAutoriser)", async () => {
    const go = vi.spyOn(browser, "go").mockImplementation(() => undefined);
    const { call, user } = open({ path: `/authorize/${REQUEST}`, requests: () => [request()] });
    const dialog = await screen.findByRole("dialog", {
      name: "Claude Code veut se brancher à Koklo",
    });
    expect(dialog.textContent).toContain("Depuis le MacBook Pro d’Awa · Paris · à l’instant");
    expect(
      within(dialog)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "checkLire le cadrage, les écrans validés et les tickets",
      "checkPrendre un ticket et changer son état",
      "checkOuvrir une pull request et lancer les contrôles",
      "checkProposer dans le cadrage : la proposition part dans Relecture",
      "blockFusionner une pull request",
      "blockFiger un livrable ou signer une version",
      "blockLire les secrets et les clés",
    ]);
    expect(call).toHaveBeenCalledWith("agents.authorizations", { requestId: REQUEST });
    await user.click(within(dialog).getByRole("button", { name: "Autoriser" }));
    expect(call).toHaveBeenCalledWith("agents.authorize", { requestId: REQUEST });
    await waitFor(() => expect(go).toHaveBeenCalledWith(`/api/oauth/continue?request=${REQUEST}`));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks in the window Awa has open when her agent calls, step 3 waiting behind", async () => {
    open({ path: "/connect", requests: () => [request()] });
    expect(
      await screen.findByRole("dialog", { name: "Claude Code veut se brancher à Koklo" }),
    ).toBeTruthy();
    expect(screen.getByText("En attente", { selector: "span" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "C’est collé", hidden: true })).toBeNull();
  });

  it("says the agent is connected and opens its sheet (FinAgentsBranche)", async () => {
    const { navigate, user } = open({
      path: "/connect",
      requests: () => [request({ state: "connected", tokenId: AGENT_ID })],
    });
    expect(await screen.findByText("Claude Code est branché")).toBeTruthy();
    expect(
      screen.getByText("Sur le MacBook Pro d’Awa, avec vos droits de Propriétaire."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Voir l’agent" }));
    expect(navigate).toHaveBeenCalledWith(`/agent/${AGENT_ID}`);
  });

  it("takes the code of an agent without a browser, and refuses it without leaving Koklo", async () => {
    const go = vi.spyOn(browser, "go").mockImplementation(() => undefined);
    const { call, user } = open({
      path: "/device/WDJB-MJHT",
      requests: () => [request({ flow: "device", client: "other", name: "Koklo CLI" })],
    });
    const dialog = await screen.findByRole("dialog", {
      name: "Koklo CLI veut se brancher à Koklo",
    });
    expect(
      screen
        .getByRole("button", { name: "Autre agent", hidden: true })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("koklo mcp --url https://mcp.koklo.atelier-lumiere.fr")).toBeTruthy();
    expect(call).toHaveBeenCalledWith("agents.authorizations", { userCode: "WDJB-MJHT" });
    await user.click(within(dialog).getByRole("button", { name: "Refuser" }));
    expect(call).toHaveBeenCalledWith("agents.refuse", {
      requestId: REQUEST,
      userCode: "WDJB-MJHT",
    });
    expect(go).not.toHaveBeenCalled();
  });

  it("says a code matches nothing, a refusal, a lapse, and starts again", async () => {
    const { user } = open({ path: "/device" });
    await user.type(
      await screen.findByRole("textbox", { name: "Code affiché par votre agent" }),
      "zzzz",
    );
    await user.click(screen.getByRole("button", { name: "Valider" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    cleanup();
    let state: AuthorizationRead["state"] = "refused";
    const refused = open({ path: "/connect", requests: () => [request({ state })] });
    expect(
      await screen.findByText("Vous avez refusé Claude Code : il n’a reçu aucun accès."),
    ).toBeTruthy();
    await refused.user.click(screen.getByRole("button", { name: "Recommencer" }));
    expect(await screen.findByRole("button", { name: "C’est collé" })).toBeTruthy();
    cleanup();
    state = "expired";
    open({ path: "/connect", requests: () => [request({ state })] });
    expect(await screen.findByText(/a expiré sans réponse/)).toBeTruthy();
  });

  it("tells the client side it connects no agent, and offers only Refuser", async () => {
    open({ path: `/authorize/${REQUEST}`, requests: () => [request()], canConnect: false });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "Votre rôle ne branche pas d’agent.",
    );
    expect(within(dialog).queryByRole("button", { name: "Autoriser" })).toBeNull();
    expect(screen.getAllByText("Votre rôle ne branche pas d’agent.")).toHaveLength(2);
  });
});

describe("connecting's pure rules", () => {
  it("reads the pages and gives each agent its command", () => {
    expect(pageOf("/connect")).toEqual({ kind: "connect" });
    expect(pageOf(`/authorize/${REQUEST.toUpperCase()}`)).toEqual({
      kind: "authorize",
      id: REQUEST,
    });
    expect(pageOf("/device")).toEqual({ kind: "device", code: null });
    expect(pageOf("/device/wdjb-mjht")).toEqual({ kind: "device", code: "WDJB-MJHT" });
    expect(commandOf("cursor", MCP)).toBe(
      `cursor --add-mcp '{"name":"koklo","type":"http","url":"${MCP}"}'`,
    );
    expect(requestShown([request({ state: "refused" })], null)).toBeUndefined();
    expect(requestShown([request()], REQUEST)?.id).toBe(REQUEST);
  });
});
