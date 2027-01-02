// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRead } from "../src/operations/overview.ts";
import type { ScreenCheckRead } from "../src/operations/screen.ts";
import TicketsScreen, { pageOf } from "../src/ui/app/tickets-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), hasApp: vi.fn(() => true), layer: null };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => cleanup());

const OVERVIEW: OverviewRead = {
  version: { number: "0.1.0", state: "construction" },
  brokenDown: true,
  proposed: null,
  tickets: { total: 14, done: 9 },
  sprints: [{ number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24", total: 7, done: 2 }],
  agents: { working: 2 },
  canManage: true,
};

const PNG = "data:image/png;base64,iVBORw0KGgo=";

/** TK-112 of board FinTicketsComparer: `Continuer` 6 px lower on the desktop, the phone not pushed yet. */
function checkOf(extra: { passed?: boolean; fixRequested?: boolean; canManage?: boolean } = {}) {
  const passed = extra.passed ?? false;
  return {
    key: "TK-112",
    title: "Choisir son créneau",
    sprint: 2,
    screen: {
      id: "S-04",
      title: "Choix du créneau",
      limit: 4,
      validated: {
        by: "Marie Lefèvre",
        at: "2027-02-08T10:00:00.000Z",
        supports: ["desktop", "phone"],
      },
    },
    pullRequest: { number: 44 },
    check: passed
      ? { state: "passed", detail: "S-04 · écart maximal 1 px, seuil 4 px" }
      : { state: "failed", detail: "S-04 · le bouton « Continuer » est 6 px trop bas, seuil 4 px" },
    supports: [
      {
        support: "desktop",
        mockup: { html: "<main data-k='cta'>Continuer</main>", width: 1280 },
        built: {
          width: 1280,
          height: 800,
          passed,
          drift: passed ? 1 : 6,
          headSha: null,
          pushedAt: "2027-02-19T11:00:00.000Z",
          stale: passed,
          drifts: passed
            ? []
            : [
                {
                  key: "cta",
                  pixels: 6,
                  kind: "down",
                  box: { x: 1000, y: 600, width: 107, height: 40 },
                },
              ],
          missing: [],
          capture: PNG,
          banner: passed
            ? null
            : {
                title: "Le bouton « Continuer » est 6 px plus bas que sur l’écran validé",
                lead: "Le seuil est de 4 px. Un écart voulu passe par Maquettes, puis par la validation de Marie.",
              },
          fixRequested: extra.fixRequested ?? false,
        },
      },
      { support: "phone", mockup: { html: "<main></main>", width: 390 }, built: null },
    ],
    canManage: extra.canManage ?? true,
  } as ScreenCheckRead;
}

function open(
  options: {
    path?: string;
    check?: () => Promise<ScreenCheckRead>;
    fix?: () => Promise<unknown>;
  } = {},
) {
  const listeners = new Set<() => void>();
  const read = vi.fn((operation: string) => {
    if (operation === "tickets.overview") return Promise.resolve(OVERVIEW);
    if (operation === "tickets.screenCheck") return (options.check ?? (async () => checkOf()))();
    if (operation === "tickets.requestFix") {
      return (options.fix ?? (async () => ({ key: "TK-112", elements: 1, requested: true })))();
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
    errorOf: () => undefined,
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
        path={options.path ?? "/ticket/TK-112/compare"}
        params={{}}
        navigate={navigate}
      />
    </FormatProvider>,
  );
  return { view, read, navigate, user: userEvent.setup() };
}

/** The page once read: the validated screen's label stands above the mockup. */
const ready = () => screen.findByText("Écran validé par Marie le 8 févr.");

describe("the comparison with the validated screen (KO-908, board FinTicketsComparer)", () => {
  it("reads its address", () => {
    expect(pageOf("/ticket/tk-112/compare", OVERVIEW)).toEqual({ ticket: "TK-112", compare: true });
    expect(pageOf("/ticket/TK-112", OVERVIEW)).toEqual({ ticket: "TK-112" });
  });

  it("lays the capture beside the mockup, marks the drift and asks the fix of the agent", async () => {
    const { view, read, navigate, user } = open();
    await ready();
    expect(screen.getByText("TK-112 · S-04 Choix du créneau · pull request #44")).toBeTruthy();
    expect(screen.getByText("Écran validé par Marie le 8 févr.")).toBeTruthy();
    expect(screen.getByText("Écran construit · pull request #44")).toBeTruthy();
    const trail = screen.getByRole("navigation", { name: "Chemin dans la fenêtre" });
    expect(within(trail).getByText("Comparer")).toBeTruthy();
    await user.click(within(trail).getByRole("button", { name: "TK-112" }));
    expect(navigate).toHaveBeenLastCalledWith("/ticket/TK-112");
    expect(view.container.querySelector("[data-side='built']")?.getAttribute("data-passed")).toBe(
      "false",
    );
    expect(view.container.querySelector("[data-drift='cta']")?.textContent).toBe("6 px");
    expect(
      screen.getByRole("img", { name: "Capture de l’écran construit, Ordinateur" }),
    ).toBeTruthy();
    expect(
      screen.getByText("Le bouton « Continuer » est 6 px plus bas que sur l’écran validé"),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Demander la correction à l’agent" }));
    expect(read).toHaveBeenCalledWith("tickets.requestFix", { projectId: "p1", ticket: "TK-112" });
    const asked = await screen.findByRole("button", { name: "Correction demandée" });
    expect((asked as HTMLButtonElement).disabled).toBe(true);
    const { violations } = await axe.run(view.container, {
      iframes: false,
      rules: { region: { enabled: false } },
    });
    expect(violations.map((violation) => violation.id)).toEqual([]);
  });

  it("overlays the capture with a slider, and says a support not pushed yet", async () => {
    const { user } = open();
    await ready();
    await user.click(screen.getByRole("radio", { name: "Superposé" }));
    const slider = screen.getByRole("slider", { name: "Part de l’écran construit" });
    expect((slider as HTMLInputElement).value).toBe("50");
    await user.click(screen.getByRole("radio", { name: "Téléphone" }));
    expect(screen.getByText("Pas encore d’écran construit sur ce support.")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "Côte à côte" }));
    expect(screen.getByText("Pas encore d’écran construit sur ce support.")).toBeTruthy();
  });

  it("says a screen that passes, a mockup changed since, a fix already asked, or one that failed", async () => {
    const { unmount } = open({ check: async () => checkOf({ passed: true }) }).view;
    await ready();
    expect(
      screen.getByText("L’écran construit ne s’écarte pas de plus de 4 px : écart maximal 1 px."),
    ).toBeTruthy();
    expect(
      screen.getByText("La maquette a changé depuis cet écran construit : poussez-le à nouveau."),
    ).toBeTruthy();
    unmount();
    open({ check: async () => checkOf({ fixRequested: true }) });
    await ready();
    expect(
      (screen.getByRole("button", { name: "Correction demandée" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    cleanup();
    const { user } = open({ fix: () => Promise.reject(new Error("down")) });
    await ready();
    await user.click(screen.getByRole("button", { name: "Demander la correction à l’agent" }));
    expect(
      await screen.findByText("La demande de correction n’a pas pu être envoyée."),
    ).toBeTruthy();
    cleanup();
    open({ check: async () => checkOf({ canManage: false }) });
    await ready();
    expect(screen.queryByRole("button", { name: "Demander la correction à l’agent" })).toBeNull();
  });

  it("says when it cannot be read and reads it again, and a ticket without screen", async () => {
    let fails = true;
    const { user } = open({
      check: async () => {
        if (fails) throw new Error("down");
        return {
          ...checkOf(),
          screen: null,
          supports: [],
          check: { state: "pending", detail: "Pas encore d’écran construit." },
        } as ScreenCheckRead;
      },
    });
    expect(await screen.findByText("Impossible de lire la comparaison.")).toBeTruthy();
    fails = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("Pas encore d’écran construit.")).toBeTruthy();
    expect(screen.getAllByText("TK-112").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("heading", { level: 1, name: "Comparer avec l’écran validé" }),
    ).toBeTruthy();
  });
});
