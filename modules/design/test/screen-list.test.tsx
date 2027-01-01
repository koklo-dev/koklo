// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignOverview } from "../koklo.module.ts";
import DesignScreen, { placeOf } from "../src/ui/app/design-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn(), hasApp: vi.fn(() => false) };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

// Radix measures its radio items (the sheet's priority, KO-706); jsdom has no ResizeObserver.
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
  shell.openPanel.mockClear();
});

const MARIE = { by: "u-marie", name: "Marie Lefèvre", at: "2027-02-03T10:00:00.000Z" };
const KOKLO = { by: "koklo", name: null, at: "2027-02-01T10:00:00.000Z" };

/** `design.overview` as board FinDesign shows it. */
const FIN_DESIGN: DesignOverview = {
  canWrite: true,
  empty: false,
  system: {
    state: "validated",
    proposed: KOKLO,
    accepted: KOKLO,
    sent: KOKLO,
    validated: MARIE,
    revision: 2,
    colors: [
      { name: "Prune", value: "#4A2545" },
      { name: "Rose poudré", value: "#F3D9D6" },
      { name: "Crème", value: "#FBF6F1" },
      { name: "Or", value: "#C08A3E" },
      { name: "Encre", value: "#1D1B1F" },
    ],
    changeRequested: false,
  },
  supports: [
    { id: "phone", priority: "first", width: 390, clientValidates: true },
    { id: "desktop", priority: "then", width: 1440, clientValidates: true },
    { id: "tablet", priority: "excluded", width: 768, clientValidates: false },
  ],
  list: {
    state: "validated",
    proposed: KOKLO,
    accepted: KOKLO,
    sent: null,
    validated: { ...MARIE, at: "2027-02-04T10:00:00.000Z" },
  },
  screens: { total: 14, validated: 3, withClient: 1, toReview: 1 },
  journeys: [
    { id: "P-resa", title: "Réserver", count: 7 },
    { id: "P-apres", title: "Après la réservation", count: 2 },
    { id: "P-salon", title: "Espace du salon", count: 5 },
  ],
  version: "0.1.0",
  frozenFor: null,
  frozenAt: null,
  canFreeze: false,
  client: "Marie",
  logo: null,
  drawn: null,
};

const EMPTY: DesignOverview = {
  ...FIN_DESIGN,
  empty: true,
  system: null,
  supports: [],
  list: null,
  screens: { total: 0, validated: 0, withClient: 0, toReview: 0 },
  journeys: [],
  client: null,
};

function open(
  read: () => Promise<DesignOverview>,
  path = "/",
  params: Record<string, string> = {},
  answers: Record<string, (input: unknown) => Promise<unknown>> = {},
) {
  const call = vi.fn((operation: string, input: unknown) =>
    operation === "design.overview"
      ? read()
      : (answers[operation]?.(input) ?? Promise.reject(new Error())),
  );
  const navigate = vi.fn();
  const changed = vi.fn();
  current = {
    projectId: "p1",
    call,
    can: () => true,
    errorOf: (error: unknown) =>
      error && typeof error === "object" && "key" in error
        ? { key: String((error as { key: string }).key), params: {} }
        : undefined,
    proposalErrorText: (error: unknown) =>
      error && typeof error === "object" && "text" in error
        ? String((error as { text: string }).text)
        : undefined,
    changed,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <DesignScreen appKey="design" path={path} params={params} navigate={navigate} />
    </FormatProvider>,
  );
  return { call, navigate, changed, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

const LEA = { by: "u-lea", name: "Léa Martin", at: "2027-02-04T10:30:00.000Z" };

/** `design.overview` while the list of screens is Koklo's, to review (board FinDesignListe). */
const LISTE: DesignOverview = {
  ...FIN_DESIGN,
  list: { state: "proposed", proposed: KOKLO, accepted: null, sent: null, validated: null },
  screens: { total: 14, validated: 0, withClient: 0, toReview: 0 },
};

const row = (
  id: string,
  number: string | null,
  title: string,
  journey: [string, string] | null,
  features: string[],
  purpose: string,
) => ({
  id,
  number,
  title,
  purpose,
  journey: journey ? { id: journey[0], title: journey[1] } : null,
  features,
  state: "proposed",
  dismissed: null as null | { by: string; name: string | null; at: string; reason: string },
});

const RESA: [string, string] = ["P-resa", "Réserver"];
const APRES: [string, string] = ["P-apres", "Après la réservation"];

/** `design.screenList` of board FinDesignListe, cut to the rows the board shows. */
function listRead(overrides: Record<string, unknown> = {}) {
  return {
    canWrite: true,
    systemReady: true,
    list: { state: "proposed", proposed: KOKLO, accepted: null, validated: null },
    rows: [
      row(
        "S-01",
        "S-01",
        "Accueil du salon",
        RESA,
        ["F-001"],
        "Le salon, ses horaires et « Réserver ».",
      ),
      row(
        "S-07",
        "S-07",
        "Confirmation",
        RESA,
        ["F-008", "F-012"],
        "Le rendez-vous, et l’ajout à l’agenda.",
      ),
      {
        ...row("S-08", null, "Compte cliente", RESA, [], "Ses rendez-vous."),
        dismissed: { ...LEA, reason: "pas de compte en v0.1.0." },
      },
      row(
        "S-09",
        "S-08",
        "Votre rendez-vous",
        APRES,
        ["F-009", "F-010", "F-015"],
        "Annuler ou déplacer depuis l’e-mail.",
      ),
    ],
    journeys: [
      { id: "P-resa", title: "Réserver", count: 2 },
      { id: "P-apres", title: "Après la réservation", count: 1 },
    ],
    version: "0.1.0",
    features: Array.from({ length: 28 }, (_, i) => ({
      id: `F-${String(i + 1).padStart(3, "0")}`,
      title: `Fonctionnalité ${i + 1}`,
    })),
    uncovered: [{ id: "F-013", title: "Réserver pour une autre personne" }],
    ...overrides,
  };
}

describe("the list of screens Koklo proposed (board FinDesignListe, KO-707)", () => {
  it("shows the title, the sentence with the version's features, the steps and the table", async () => {
    const { view } = open(
      async () => LISTE,
      "/screens",
      {},
      {
        "design.screenList": async () => listRead(),
      },
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Liste des écrans proposée" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Koklo propose les écrans à partir des 28 fonctionnalités. On liste d’abord, on dessine ensuite, un écran à la fois.",
      ),
    ).toBeTruthy();
    const steps = within(screen.getByRole("list", { name: "Où en est la liste" })).getAllByRole(
      "listitem",
    );
    expect(steps.map((step) => step.textContent)).toEqual([
      "checkProposée par Koklo4 écrans en 2 parcours",
      "2Relue par l’équipe1 écarté, à valider maintenant",
      "3Validée par Mariepuis les écrans un par un",
    ]);
    const table = screen.getByRole("table", { name: "Écrans proposés" });
    const rows = within(table)
      .getAllByRole("row")
      .map((line) => line.textContent);
    expect(rows[0]).toBe("N°ÉcranParcoursFonctionnalitésÉcarter ou rétablir");
    expect(rows[1]).toBe(
      "S-01Accueil du salon · Le salon, ses horaires et « Réserver ».RéserverF-001Écarter",
    );
    expect(rows[3]).toBe(
      "–Compte cliente · Écarté par Léa : pas de compte en v0.1.0.RéserveraucuneRétablir",
    );
    expect(rows[4]).toMatch(/^S-08Votre rendez-vous/);
    expect(
      screen.getByText("Une fonctionnalité de v0.1.0 n’est couverte par aucun écran :"),
    ).toBeTruthy();
    expect(screen.getByText("Réserver pour une autre personne", { exact: false })).toBeTruthy();
    // The trail: `Cadrage › Design › Liste des écrans proposée`.
    const trail = screen.getByRole("navigation", { name: "Chemin dans la fenêtre" });
    expect(trail.textContent).toContain("Liste des écrans proposée");
    await a11y(view.container);
  });

  it("sets a screen aside with why, restores one, and validates the list", async () => {
    const dismiss = vi.fn(async () => ({ id: "S-01", title: "Accueil du salon" }));
    const restore = vi.fn(async () => ({ id: "S-08", title: "Compte cliente" }));
    const validate = vi.fn(async () => ({ screens: 14, renamed: [], uncovered: [] }));
    const { user, changed, navigate } = open(
      async () => LISTE,
      "/screens",
      {},
      {
        "design.screenList": async () => listRead(),
        "design.dismissScreen": dismiss,
        "design.restoreScreen": restore,
        "design.validateScreenList": validate,
      },
    );
    await user.click(await screen.findByRole("button", { name: "Écarter « Accueil du salon »" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Pourquoi ?"), "pas utile");
    await user.click(within(dialog).getByRole("button", { name: "Écarter" }));
    await waitFor(() =>
      expect(dismiss).toHaveBeenCalledWith({
        projectId: "p1",
        screenId: "S-01",
        reason: "pas utile",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Rétablir « Compte cliente »" }));
    await waitFor(() =>
      expect(restore).toHaveBeenCalledWith({ projectId: "p1", screenId: "S-08" }),
    );
    await user.click(screen.getByRole("button", { name: "Valider la liste" }));
    await waitFor(() => expect(validate).toHaveBeenCalledWith({ projectId: "p1" }));
    expect(navigate).toHaveBeenCalledWith("/screens");
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it("adds a screen: title, purpose, journey and features", async () => {
    const add = vi.fn(async () => ({ id: "S-16", journey: null }));
    const { user } = open(
      async () => LISTE,
      "/screens",
      {},
      {
        "design.screenList": async () => listRead(),
        "design.addScreen": add,
      },
    );
    await user.click(await screen.findByRole("button", { name: "Ajouter un écran" }));
    const dialog = await screen.findByRole("dialog", { name: /Ajouter un écran/ });
    await user.click(within(dialog).getByRole("button", { name: "Ajouter" }));
    expect(within(dialog).getByRole("alert").textContent).toBe("Donnez un titre à l’écran.");
    await user.type(within(dialog).getByLabelText("Titre"), "Réserver pour une proche");
    await user.type(within(dialog).getByLabelText("À quoi il sert"), "Pour un enfant.");
    await user.selectOptions(within(dialog).getByLabelText("Parcours"), "Nouveau parcours…");
    await user.type(within(dialog).getByLabelText("Titre du nouveau parcours"), "Pour les proches");
    await user.click(within(dialog).getByRole("checkbox", { name: /F-013/ }));
    await user.click(within(dialog).getByRole("button", { name: "Ajouter" }));
    await waitFor(() =>
      expect(add).toHaveBeenCalledWith({
        projectId: "p1",
        title: "Réserver pour une proche",
        purpose: "Pour un enfant.",
        journey: null,
        newJourney: "Pour les proches",
        features: ["F-013"],
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("asks Koklo to propose once the charte is accepted, says why it failed and offers a key", async () => {
    let fail = true;
    const propose = vi.fn(async () => {
      if (fail) throw { key: "kit.error.agentUnavailable", text: "Aucune IA n’est réglée." };
      return { screens: 15, journeys: 3, notices: [] };
    });
    const { user, view } = open(
      async () => ({
        ...FIN_DESIGN,
        list: null,
        screens: { total: 0, validated: 0, withClient: 0, toReview: 0 },
        journeys: [],
      }),
      "/screens",
      {},
      {
        "design.screenList": async () =>
          listRead({ list: null, rows: [], journeys: [], uncovered: [] }),
        "design.proposeScreens": propose,
      },
    );
    expect(
      await screen.findByText(
        /Koklo propose les écrans à partir des fonctionnalités de la version et de la charte/,
      ),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Liste des écrans" })).toBeTruthy();
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: "Demander à Koklo de proposer" }));
    expect(await screen.findByText("Aucune IA n’est réglée.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ajouter une clé" }));
    expect(shell.openApp).toHaveBeenCalledWith("settings");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Demander à Koklo de proposer" }));
    await waitFor(() => expect(propose).toHaveBeenCalledTimes(2));
  });

  it("waits for the charte before the list, and leaves the Écrans page to the screens once validated", async () => {
    const { user, navigate } = open(
      async () => ({ ...FIN_DESIGN, list: null }),
      "/screens",
      {},
      {
        "design.screenList": async () =>
          listRead({ systemReady: false, list: null, rows: [], journeys: [] }),
      },
    );
    expect(await screen.findByText(/vient une fois la charte acceptée/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ouvrir la charte" }));
    expect(navigate).toHaveBeenCalledWith("/system");
    cleanup();
    const later = open(async () => FIN_DESIGN, "/screens");
    expect(await screen.findByRole("heading", { level: 1, name: "Écrans" })).toBeTruthy();
    expect(later.call).not.toHaveBeenCalledWith("design.screenList", expect.anything());
  });

  it("lets a reader read the list without its buttons", async () => {
    open(
      async () => ({ ...LISTE, canWrite: false }),
      "/screens",
      {},
      {
        "design.screenList": async () => listRead({ canWrite: false }),
      },
    );
    expect(
      await screen.findByText("Seule l’équipe du projet relit et valide la liste des écrans."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Valider la liste" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Écarter/ })).toBeNull();
  });
});
