// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignOverview } from "../koklo.module.ts";
import DesignScreen from "../src/ui/app/design-screen.tsx";
import type { ScreenRow, ScreensRead } from "../src/ui/app/screens.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn() };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => cleanup());

const MARIE = { by: "u-marie", name: "Marie Lefèvre", at: "2027-02-03T10:00:00.000Z" };
const KOKLO = { by: "koklo", name: null, at: "2027-02-01T10:00:00.000Z" };

/** `design.overview` once the list of screens is validated (KO-707), v0.1.0 followed. */
const VALIDATED: DesignOverview = {
  canWrite: true,
  empty: false,
  system: {
    state: "validated",
    proposed: KOKLO,
    accepted: KOKLO,
    sent: KOKLO,
    validated: MARIE,
    revision: 2,
    colors: [{ name: "Prune", value: "#4A2545" }],
    changeRequested: false,
  },
  supports: [{ id: "phone", priority: "first", width: 390, clientValidates: true }],
  list: { state: "validated", proposed: KOKLO, accepted: KOKLO, sent: null, validated: MARIE },
  screens: { total: 14, validated: 3, withClient: 1, toReview: 1 },
  journeys: [
    { id: "P-resa", title: "Réserver", count: 7 },
    { id: "P-apres", title: "Après la réservation", count: 2 },
    { id: "P-salon", title: "Espace du salon", count: 5 },
  ],
  version: "0.1.0",
  frozenFor: null,
  client: "Marie",
  logo: null,
};

const row = (
  id: string,
  title: string,
  journey: string,
  state: ScreenRow["state"],
  extra: Partial<ScreenRow> = {},
): ScreenRow => ({
  id,
  title,
  purpose: `À quoi sert ${title}.`,
  journey,
  features: ["F-001"],
  state,
  dismissed: null,
  plannedFor: "0.1.0",
  change: null,
  changedIn: [],
  ...extra,
});

const RESA: ScreenRow[] = [
  row("S-01", "Accueil du salon", "P-resa", "validated"),
  row("S-02", "Choix de la prestation", "P-resa", "validated", { features: ["F-001", "F-002"] }),
  row("S-03", "Choix du créneau", "P-resa", "validated"),
  row("S-04", "Vos coordonnées", "P-resa", "with_client"),
  row("S-05", "Récapitulatif", "P-resa", "to_review"),
  row("S-06", "Confirmation", "P-resa", "to_draw", { features: [] }),
  row("S-07", "Créneau pris", "P-resa", "proposed"),
];

const VERSIONS = [
  { number: "0.1.0", signed: false, current: true, frozen: false },
  { number: "0.2.0", signed: false, current: false, frozen: false },
];

/** `design.screens` for v0.1.0 (board FinDesignEcrans). */
const ECRANS: ScreensRead = {
  canWrite: true,
  screens: [
    ...RESA,
    row("S-13", "Rappel de rendez-vous", "P-apres", "to_draw"),
    row("S-14", "E-mails envoyés", "P-apres", "to_draw"),
  ],
  versions: VERSIONS,
  version: "0.1.0",
  journeys: [
    {
      id: "P-resa",
      title: "Réserver",
      description: "De l’accueil à la confirmation.",
      count: 7,
      validated: 3,
      started: true,
    },
    {
      id: "P-apres",
      title: "Après la réservation",
      description: "Les rappels.",
      count: 2,
      validated: 0,
      started: false,
    },
    {
      id: "P-salon",
      title: "Espace du salon",
      description: "",
      count: 0,
      validated: 0,
      started: false,
    },
  ],
};

/** `design.screens` for v0.2.0 once v0.1.0 is signed (board FinDesignV2). */
const V2: ScreensRead = {
  ...ECRANS,
  versions: [
    { number: "0.1.0", signed: true, current: false, frozen: true },
    { number: "0.2.0", signed: false, current: true, frozen: false },
  ],
  version: "0.2.0",
  screens: [
    row("S-14", "E-mails envoyés", "P-apres", "validated", { change: "modified" }),
    row("S-15", "Vos points de fidélité", "P-apres", "to_draw", {
      plannedFor: "0.2.0",
      change: "new",
      features: ["F-029"],
    }),
  ],
  journeys: ECRANS.journeys.map((journey) =>
    journey.id === "P-apres"
      ? { ...journey, count: 2, validated: 1, started: true }
      : { ...journey, count: 0, validated: 0, started: false },
  ),
};

/** What the router gives for `/journey/$journey` and `/screen/$screen`. */
function paramsOf(path: string): Record<string, string> {
  const [, page, id] = (path.split("?")[0] ?? "").split("/");
  return page === "journey" && id ? { journey: id } : page === "screen" && id ? { screen: id } : {};
}

function open(path: string, screens: (input: { versionId?: string }) => Promise<ScreensRead>) {
  const call = vi.fn((operation: string, input: unknown) =>
    operation === "design.overview"
      ? Promise.resolve(VALIDATED)
      : operation === "design.screens"
        ? screens(input as { versionId?: string })
        : Promise.reject(new Error()),
  );
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    call,
    can: () => true,
    errorOf: () => undefined,
    proposalErrorText: () => undefined,
    changed: vi.fn(),
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <DesignScreen appKey="design" path={path} params={paramsOf(path)} navigate={navigate} />
    </FormatProvider>,
  );
  return { call, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

const cells = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((line) =>
      within(line)
        .getAllByRole("cell")
        .map((cell) => cell.textContent ?? "")
        .filter((text) => text !== "" && text !== "chevron_right"),
    );

describe("the Écrans page by journey (board FinDesignEcrans, KO-708)", () => {
  it("lists the version's journeys with their counts and states, Prévu pour the versions then Toutes", async () => {
    const { call, view } = open("/screens", async () => ECRANS);
    const table = await screen.findByRole("table", { name: "Parcours et leurs écrans" });
    expect(screen.getByRole("heading", { level: 1, name: "Écrans" })).toBeTruthy();
    expect(
      screen.getByText("Rangés par parcours. Chaque écran est relié à ses fonctionnalités."),
    ).toBeTruthy();
    expect(call).toHaveBeenCalledWith("design.screens", { projectId: "p1", versionId: "0.1.0" });
    const filter = screen.getByRole("radiogroup", { name: "Prévu pour" });
    expect(
      within(filter)
        .getAllByRole("radio")
        .map((item) => item.textContent),
    ).toEqual(["v0.1.0", "v0.2.0", "Toutes"]);
    // A journey with no screen in the version is left out.
    expect(cells(table)).toEqual([
      ["RéserverDe l’accueil à la confirmation.", "7 écrans", "3 sur 7", "En cours"],
      ["Après la réservationLes rappels.", "2 écrans", "0 sur 2", "À dessiner"],
    ]);
    expect(within(table).getByText("En cours").style.color).toBe("var(--ko-amber-text)");
    expect(screen.getByText("1–2 sur 2")).toBeTruthy();
    await a11y(view.container);
  });

  it("opens a journey, and keeps the version picked in the address", async () => {
    const { navigate, user } = open("/screens?for=0.2.0", async () => ({
      ...V2,
      versions: VERSIONS,
    }));
    const table = await screen.findByRole("table", { name: "Parcours et leurs écrans" });
    await user.click(within(table).getByText("Après la réservation"));
    expect(navigate).toHaveBeenCalledWith("/journey/P-apres?for=0.2.0");
    await user.click(screen.getByRole("radio", { name: "Toutes" }));
    expect(navigate).toHaveBeenCalledWith("/screens?for=all");
  });

  it("reads every screen for Toutes, and says when a version has none", async () => {
    const { call } = open("/screens?for=all", async () => ({ ...ECRANS, version: "0.1.0" }));
    await screen.findByRole("table", { name: "Parcours et leurs écrans" });
    expect(call).toHaveBeenCalledWith("design.screens", { projectId: "p1" });
    cleanup();
    open("/screens?for=0.2.0", async () => ({
      ...ECRANS,
      screens: [],
      journeys: ECRANS.journeys.map((journey) => ({ ...journey, count: 0 })),
    }));
    expect(await screen.findByText("Aucun écran n’est prévu pour v0.2.0.")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Pagination des parcours" })).toBeNull();
  });

  it("shows it is reading, then says when the screens could not be read and reads them again", async () => {
    let fail = true;
    const { call, user } = open("/screens", () =>
      fail ? Promise.reject(new Error("down")) : Promise.resolve(ECRANS),
    );
    const alert = await screen.findByRole("alert");
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("table", { name: "Parcours et leurs écrans" })).toBeTruthy();
    expect(call.mock.calls.filter(([operation]) => operation === "design.screens")).toHaveLength(2);
  });

  it("puts the version's journeys in the sidebar", async () => {
    open("/screens?for=0.2.0", async () => V2);
    await screen.findByRole("table", { name: "Parcours et leurs écrans" });
    const lines = screen.getAllByRole("button").map((button) => button.textContent);
    expect(lines).toEqual(expect.arrayContaining(["webÉcrans2", "Après la réservation2"]));
    expect(lines).not.toContain("Réserver7");
  });
});

describe("a journey's screens (boards FinDesignParcours and FinDesignV2, KO-708)", () => {
  it("lists the screens with N°, features, version and the board's state words", async () => {
    const { view } = open("/journey/P-resa", async () => ECRANS);
    const table = await screen.findByRole("table", { name: "Écrans du parcours Réserver" });
    expect(screen.getByRole("heading", { level: 1, name: "Réserver" })).toBeTruthy();
    expect(screen.getByText("De l’accueil à la confirmation. · 7 écrans")).toBeTruthy();
    expect(cells(table)).toEqual([
      [
        "S-01",
        "Accueil du salon · À quoi sert Accueil du salon.",
        "F-001",
        "v0.1.0",
        "Validé par Marie",
      ],
      [
        "S-02",
        "Choix de la prestation · À quoi sert Choix de la prestation.",
        "F-001, F-002",
        "v0.1.0",
        "Validé par Marie",
      ],
      [
        "S-03",
        "Choix du créneau · À quoi sert Choix du créneau.",
        "F-001",
        "v0.1.0",
        "Validé par Marie",
      ],
      ["S-04", "Vos coordonnées · À quoi sert Vos coordonnées.", "F-001", "v0.1.0", "Chez Marie"],
      ["S-05", "Récapitulatif · À quoi sert Récapitulatif.", "F-001", "v0.1.0", "À relire"],
      ["S-06", "Confirmation · À quoi sert Confirmation.", "Aucune", "v0.1.0", "À dessiner"],
      ["S-07", "Créneau pris · À quoi sert Créneau pris.", "F-001", "v0.1.0", "Proposé"],
    ]);
    const color = (word: string) => within(table).getAllByText(word)[0]?.style.color;
    expect(color("Validé par Marie")).toBe("var(--ko-green-text)");
    expect(color("Chez Marie")).toBe("var(--ko-blue-text)");
    expect(color("À relire")).toBe("var(--ko-amber-text)");
    await a11y(view.container);
  });

  it("says modifié or nouvel écran in a later version", async () => {
    open("/journey/P-apres?for=0.2.0", async () => V2);
    const table = await screen.findByRole("table", {
      name: "Écrans du parcours Après la réservation",
    });
    expect(cells(table)).toEqual([
      [
        "S-14",
        "E-mails envoyés · À quoi sert E-mails envoyés.",
        "F-001",
        "v0.2.0 · modifié",
        "Validé par Marie",
      ],
      [
        "S-15",
        "Vos points de fidélité · À quoi sert Vos points de fidélité.",
        "F-029",
        "v0.2.0 · nouvel écran",
        "À dessiner",
      ],
    ]);
  });

  it("goes back to the Écrans page and opens a screen's sheet, the version kept", async () => {
    const { navigate, user } = open("/journey/P-apres?for=0.2.0", async () => V2);
    const table = await screen.findByRole("table", {
      name: "Écrans du parcours Après la réservation",
    });
    await user.click(within(table).getByRole("button", { name: "S-15" }));
    expect(navigate).toHaveBeenCalledWith("/screen/S-15?for=0.2.0");
    await user.click(screen.getByRole("button", { name: "Retour aux écrans" }));
    expect(navigate).toHaveBeenCalledWith("/screens?for=0.2.0");
  });

  it("says when the journey has no screen in the version, or does not exist", async () => {
    open("/journey/P-resa?for=0.2.0", async () => V2);
    expect(
      await screen.findByText("Aucun écran de ce parcours n’est prévu pour v0.2.0."),
    ).toBeTruthy();
    cleanup();
    open("/journey/P-nope", async () => ECRANS);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Ce parcours n’existe pas, ou plus." }),
    ).toBeTruthy();
  });
});

describe("a screen's sheet until KO-709", () => {
  it("names the screen and says its sheet comes soon", async () => {
    const { view } = open("/screen/S-04", async () => ECRANS);
    expect(
      await screen.findByRole("heading", { level: 1, name: "S-04 · Vos coordonnées" }),
    ).toBeTruthy();
    expect(
      screen.getByText("La fiche de l’écran, ce que l’agent de code reçoit, arrive bientôt."),
    ).toBeTruthy();
    await a11y(view.container);
  });
});
