// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { journeysOf, keptSupports } from "../src/domain/screens.ts";
import type { ScreensRead } from "../src/operations/screens.ts";
import MockupsScreen from "../src/ui/app/mockups-screen.tsx";
import { FIN_JOURNEYS, FIN_SCREENS, FIN_SUPPORTS } from "./fin.ts";

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn() };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

// Radix measures its radio items; jsdom has no ResizeObserver.
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
});

/** `mockups.screens` as board FinMaquettesADessiner shows it. */
const FIN: ScreensRead = {
  listValidated: true,
  version: "0.1.0",
  journeys: journeysOf({
    screens: FIN_SCREENS,
    journeys: FIN_JOURNEYS,
    mockups: [],
    drawing: new Set(),
  }),
  start: "S-06",
  supports: keptSupports(FIN_SUPPORTS).map(({ id, width, clientValidates }) => ({
    id,
    width,
    clientValidates,
  })),
  client: "Marie",
};

function open(
  read: () => Promise<ScreensRead>,
  params: Record<string, string> = {},
  answers: Record<string, (input: Record<string, unknown>) => unknown> = {},
) {
  const call = vi.fn((operation: string, input: Record<string, unknown> = {}) => {
    if (operation === "mockups.screens") return read();
    const answer = answers[operation];
    return answer ? Promise.resolve().then(() => answer(input)) : Promise.reject(new Error());
  });
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    version: "0.1.0",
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
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <MockupsScreen
        appKey="mockups"
        path={params.screen ? `/screen/${params.screen}` : "/"}
        params={params}
        navigate={navigate}
      />
    </FormatProvider>,
  );
  return { call, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("the Mockups window (board FinMaquettesADessiner, KO-801)", () => {
  it("lists the three journeys and opens on S-06, the first screen to draw", async () => {
    const { view, call, navigate, user } = open(async () => FIN);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Paiement de l’acompte" }),
    ).toBeTruthy();
    expect(call).toHaveBeenCalledWith("mockups.screens", { projectId: "p1", versionId: "0.1.0" });
    const journeys = ["Réserver", "Après la réservation", "Espace du salon"].map((name) =>
      screen.getByRole("list", { name }),
    );
    expect(
      within(journeys[0] as HTMLElement)
        .getAllByRole("button")
        .map((item) => item.textContent),
    ).toEqual([
      "Accueil du salonvalidé",
      "Prestationsvalidé",
      "Détail d’une prestationvalidé",
      "Choix du créneauchez Marie",
      "Vos coordonnéesà relire",
      "Paiement de l’acompteà dessiner",
      "Confirmationà dessiner",
    ]);
    expect(
      within(journeys[0] as HTMLElement)
        .getByRole("button", { name: /Paiement/ })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(screen.getByText("S-06")).toBeTruthy();
    expect(screen.getByText("À dessiner")).toBeTruthy();
    const supports = screen.getByRole("radiogroup", { name: "Support" });
    expect(
      within(supports)
        .getAllByRole("radio")
        .map((item) => item.textContent),
    ).toEqual(["Téléphone", "Ordinateur"]);
    expect(
      within(supports).getByRole("radio", { name: "Téléphone" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: "Jouer" })).toBeTruthy();
    const frame = screen.getByRole("region", { name: "Maquette de S-06 sur Téléphone" });
    expect(within(frame).getByText("Pas encore dessiné")).toBeTruthy();
    expect(within(frame).getByText("Lancez un agent local, ou demandez à Koklo.")).toBeTruthy();
    const tabs = screen.getByRole("tablist", { name: "Onglets de l’écran" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Agent", "Retouche", "Avis"]);
    expect(screen.getByRole("heading", { name: "Attaquer cet écran" })).toBeTruthy();
    expect(screen.getByText("F-016, F-011 et leurs critères")).toBeTruthy();
    await a11y(view.container);
    await user.click(
      within(journeys[1] as HTMLElement).getByRole("button", { name: /E-mails et SMS/ }),
    );
    expect(navigate).toHaveBeenCalledWith("/screen/S-14");
  });

  it("moves to the screen below or above with the arrow keys in the sidebar (KO-806)", async () => {
    const { navigate, user } = open(async () => FIN);
    const entry = await screen.findByRole("button", { name: /Paiement de l’acompte/ });
    entry.focus();
    await user.keyboard("{ArrowDown}");
    expect(navigate).toHaveBeenLastCalledWith("/screen/S-07");
    await user.keyboard("{ArrowUp}");
    expect(navigate).toHaveBeenLastCalledWith("/screen/S-05");
    // Elsewhere the arrows keep their meaning.
    navigate.mockClear();
    screen.getByRole("radio", { name: "Téléphone" }).focus();
    await user.keyboard("{ArrowDown}");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("opens the screen of the address, and switches the support", async () => {
    const { user } = open(async () => FIN, { screen: "S-05" });
    expect(await screen.findByRole("heading", { level: 1, name: "Vos coordonnées" })).toBeTruthy();
    expect(screen.getByText("À relire")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "Ordinateur" }));
    expect(screen.getByRole("region", { name: "Maquette de S-05 sur Ordinateur" })).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Avis" }));
    expect(
      screen.getByText(
        "Marie laisse un mot en touchant un endroit de l’écran. Elle ne voit jamais le code.",
      ),
    ).toBeTruthy();
  });

  it("says a screen of the address is not in the list, and opens the first to draw", async () => {
    const { navigate, user } = open(async () => FIN, { screen: "S-99" });
    expect(await screen.findByText("Cet écran n’est pas dans la liste validée.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ouvrir le premier écran à dessiner" }));
    expect(navigate).toHaveBeenCalledWith("/screen/S-06");
  });

  it("says the list of screens is not validated yet, and opens the Design", async () => {
    const { view, user } = open(async () => ({
      ...FIN,
      listValidated: false,
      journeys: [],
      start: null,
      supports: [],
      client: null,
    }));
    expect(
      await screen.findByRole("heading", { name: "La liste des écrans n’est pas encore validée." }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ouvrir le Design" }));
    expect(shell.openApp).toHaveBeenCalledWith("design", "/screens");
    expect(screen.queryByRole("tablist")).toBeNull();
    await a11y(view.container);
  });

  it("shows the loading state, then the error with a retry", async () => {
    let fail = true;
    const { call, user } = open(() =>
      fail ? Promise.reject(new Error("down")) : Promise.resolve(FIN),
    );
    expect(screen.getByRole("status")).toBeTruthy();
    expect(await screen.findByText("Les écrans n’ont pas pu être lus.")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Paiement de l’acompte" }),
    ).toBeTruthy();
    expect(call.mock.calls.filter(([operation]) => operation === "mockups.screens")).toHaveLength(
      2,
    );
  });

  it("says when the person may not read the mockups", async () => {
    open(() => Promise.reject({ key: "mockups.error.teamOnly" }));
    expect(
      await screen.findByText("Vous n’avez pas accès aux maquettes de ce projet."),
    ).toBeTruthy();
  });
});

const LEA_TOKEN = {
  id: "t1",
  name: "Claude Code · poste de Léa",
  prefix: "kk_1",
  revokedAt: null,
};

/** `design.brief` of S-06, as the Agent tab reads it. */
const BRIEF = {
  system: { state: "validated", validated: { name: "Marie Diallo", at: "2027-02-03T10:00:00Z" } },
  data: { from: "D-02", fields: ["Montant", "Moyen de paiement"] },
};

describe("the Agent tab of a screen to draw (board FinMaquettesADessiner, KO-804)", () => {
  it("says what the agent reads, and launches the drawing on the chosen local agent", async () => {
    let drawings: unknown[] = [];
    const start = vi.fn(() => {
      drawings = [
        {
          id: "d1",
          screen: "S-06",
          drawer: "agent",
          token: { id: "t1", name: LEA_TOKEN.name, agent: "Claude Code" },
          startedBy: { name: "Awa Diop" },
          steps: [{ label: "A lu la charte validée", state: "done", at: new Date().toISOString() }],
          state: "running",
          startedAt: new Date().toISOString(),
          endedAt: null,
          lastActivityAt: new Date().toISOString(),
          silent: false,
        },
      ];
      return drawings[0];
    });
    const { view, user } = open(
      async () => FIN,
      {},
      {
        "design.brief": () => BRIEF,
        "agents.listTokens": () => [LEA_TOKEN],
        "mockups.drawings": () => ({ drawings }),
        "mockups.startDrawing": start,
      },
    );
    expect(await screen.findByText("validée par Marie le 3 févr.")).toBeTruthy();
    expect(screen.getByText("les champs de la fiche de l’écran")).toBeTruthy();
    const select = await screen.findByLabelText("Agent local");
    expect(select.textContent).toContain(LEA_TOKEN.name);
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: "Lancer le dessin" }));
    expect(start).toHaveBeenCalledWith({ projectId: "p1", screenId: "S-06", tokenId: "t1" });
    expect(await screen.findByRole("heading", { name: "Claude Code dessine" })).toBeTruthy();
    expect(screen.getByText(/Sur le poste de Awa, depuis/)).toBeTruthy();
    expect(screen.getByText("A lu la charte validée")).toBeTruthy();
    expect(screen.getByText("koklo design push S-06")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Lancer le dessin" })).toBeNull();
  });

  it("names the fields of the Data deliverable, typed, where the brief reads them from Data (KO-1311)", async () => {
    const { view } = open(
      async () => FIN,
      {},
      {
        "design.brief": () => ({
          ...BRIEF,
          data: {
            from: "data",
            fields: ["Acompte.montant", "Moyen de paiement"],
            typed: [{ table: "acomptes", field: "montant_cents", type: "integer" }],
            missing: ["Moyen de paiement"],
          },
        }),
        "agents.listTokens": () => [LEA_TOKEN],
        "mockups.drawings": () => ({ drawings: [] }),
      },
    );
    expect(await screen.findByText("les champs du livrable Données")).toBeTruthy();
    expect(screen.getByText("acomptes.montant_cents · integer")).toBeTruthy();
    expect(screen.getByText("absents des Données : Moyen de paiement")).toBeTruthy();
    expect(screen.queryByText("les champs de la fiche de l’écran")).toBeNull();
    await a11y(view.container);
  });

  it("says how to plug an agent in when the person has no token", async () => {
    const { user } = open(
      async () => FIN,
      {},
      {
        "design.brief": () => BRIEF,
        "agents.listTokens": () => [],
        "mockups.drawings": () => ({ drawings: [] }),
      },
    );
    expect(await screen.findByText("Aucun agent branché")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Lancer le dessin" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ouvrir les Réglages" }));
    expect(shell.openApp).toHaveBeenCalledWith("settings", "/agents");
  });

  it("has Koklo draw the screen: Koklo dessine while it draws, then the screen drawn (KO-805)", async () => {
    let finish: (value: unknown) => void = () => undefined;
    const draw = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { user } = open(
      async () => FIN,
      {},
      {
        "design.brief": () => BRIEF,
        "agents.listTokens": () => [LEA_TOKEN],
        "mockups.drawings": () => ({ drawings: [] }),
        "mockups.draw": draw,
        "mockups.mockup": () => ({ screen: "S-06", mockup: null }),
      },
    );
    await user.click(await screen.findByRole("button", { name: "Dessiner avec Koklo" }));
    expect(draw).toHaveBeenCalledWith({ projectId: "p1", screenId: "S-06" });
    expect(await screen.findByRole("heading", { name: "Koklo dessine" })).toBeTruthy();
    expect(screen.getByText("Koklo lit la fiche de l’écran…")).toBeTruthy();
    expect(
      screen.getByText("Rien à faire : l’écran s’affiche ici dès que Koklo a fini, contrôlé."),
    ).toBeTruthy();
    expect(screen.queryByText("koklo design push S-06")).toBeNull();
    expect(screen.queryByRole("button", { name: "Lancer le dessin" })).toBeNull();
    finish({ screen: "S-06", revision: 1 });
    expect(await screen.findByRole("button", { name: "Dessiner avec Koklo" })).toBeTruthy();
  });

  it("says why Koklo could not draw and opens the Settings when there is no AI key (KO-805)", async () => {
    const { user } = open(
      async () => FIN,
      {},
      {
        "design.brief": () => BRIEF,
        "agents.listTokens": () => [LEA_TOKEN],
        "mockups.drawings": () => ({ drawings: [] }),
        "mockups.draw": () => Promise.reject({ key: "kit.error.agentUnavailable" }),
      },
    );
    await user.click(await screen.findByRole("button", { name: "Dessiner avec Koklo" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      "Koklo ne peut pas dessiner : aucune clé d’IA n’est configurée pour l’organisation.",
    );
    await user.click(
      within(alert).getByRole("button", { name: "Ajouter une clé dans les Réglages" }),
    );
    expect(shell.openApp).toHaveBeenCalledWith("settings");
    // The screen stayed as it was: the brief and the buttons are still there.
    expect(screen.getByRole("button", { name: "Lancer le dessin" })).toBeTruthy();
  });

  it.each([
    ["kit.error.agentRefused", "le fournisseur d’IA a refusé l’appel", true],
    ["kit.error.agentTooLong", "le dessin était trop long pour une seule réponse", false],
  ])("says %s in Koklo's words", async (key, words, settings) => {
    const { user } = open(
      async () => FIN,
      {},
      {
        "design.brief": () => BRIEF,
        "agents.listTokens": () => [LEA_TOKEN],
        "mockups.drawings": () => ({ drawings: [] }),
        "mockups.draw": () => Promise.reject({ key }),
      },
    );
    await user.click(await screen.findByRole("button", { name: "Dessiner avec Koklo" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(words);
    expect(within(alert).queryAllByRole("button")).toHaveLength(settings ? 1 : 0);
  });

  it("follows Koklo's drawing session with its steps, the chip saying Koklo dessine (KO-805)", async () => {
    const at = new Date().toISOString();
    const drawing = {
      id: "d2",
      screen: "S-06",
      drawer: "koklo",
      token: null,
      startedBy: { name: "Awa Diop" },
      steps: [
        { label: "A lu la charte validée", state: "done", at },
        { label: "Dessine sur téléphone et ordinateur", state: "current", at },
        { label: "Contrôle le dessin", state: "next", at },
      ],
      state: "running",
      startedAt: at,
      endedAt: null,
      lastActivityAt: at,
      silent: false,
    };
    const drawingFin: ScreensRead = {
      ...FIN,
      journeys: journeysOf({
        screens: FIN_SCREENS,
        journeys: FIN_JOURNEYS,
        mockups: [],
        drawing: new Set(["S-06"]),
      }),
    };
    open(
      async () => drawingFin,
      {},
      {
        "design.brief": () => BRIEF,
        "mockups.drawings": () => ({ drawings: [drawing] }),
        "mockups.mockup": () => ({ screen: "S-06", mockup: null }),
      },
    );
    expect(await screen.findByRole("heading", { name: "Koklo dessine" })).toBeTruthy();
    expect(screen.getByText(/Demandé par Awa, depuis/)).toBeTruthy();
    expect(screen.getByText("Dessine sur téléphone et ordinateur")).toBeTruthy();
    expect(screen.getAllByText("Koklo dessine").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("koklo design push S-06")).toBeNull();
  });

  it("offers to relaunch or abandon a silent agent", async () => {
    const old = new Date(Date.now() - 42 * 60_000).toISOString();
    let drawings: unknown[] = [
      {
        id: "d1",
        screen: "S-06",
        drawer: "agent",
        token: { id: "t1", name: LEA_TOKEN.name, agent: "Claude Code" },
        startedBy: { name: "Léa Martin" },
        steps: [{ label: "Dessine sur téléphone", state: "current", at: old }],
        state: "running",
        startedAt: old,
        endedAt: null,
        lastActivityAt: old,
        silent: true,
      },
    ];
    const abandon = vi.fn(() => {
      drawings = [];
      return { ok: true };
    });
    const { user } = open(
      async () => FIN,
      {},
      {
        "design.brief": () => BRIEF,
        "agents.listTokens": () => [LEA_TOKEN],
        "mockups.drawings": () => ({ drawings }),
        "mockups.abandonDrawing": abandon,
      },
    );
    expect(await screen.findByRole("heading", { name: "L’agent ne répond plus" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Relancer" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Abandonner" }));
    expect(abandon).toHaveBeenCalledWith({ projectId: "p1", drawingId: "d1" });
    expect(await screen.findByRole("button", { name: "Lancer le dessin" })).toBeTruthy();
  });
});
