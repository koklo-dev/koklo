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

function open(read: () => Promise<ScreensRead>, params: Record<string, string> = {}) {
  const call = vi.fn((operation: string) =>
    operation === "mockups.screens" ? read() : Promise.reject(new Error()),
  );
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
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("says when the person may not read the mockups", async () => {
    open(() => Promise.reject({ key: "mockups.error.teamOnly" }));
    expect(
      await screen.findByText("Vous n’avez pas accès aux maquettes de ce projet."),
    ).toBeTruthy();
  });
});
