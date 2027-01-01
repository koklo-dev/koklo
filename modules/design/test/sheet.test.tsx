// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Brief, DesignOverview } from "../koklo.module.ts";
import DesignScreen from "../src/ui/app/design-screen.tsx";
import { sentenceList } from "../src/ui/app/sheet.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn(), hasApp: vi.fn(() => false) };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => cleanup());

const MARIE = { by: "u-marie", name: "Marie Lefèvre", at: "2027-02-03T10:00:00.000Z" };
const KOKLO = { by: "koklo", name: null, at: "2027-02-01T10:00:00.000Z" };

const OVERVIEW: DesignOverview = {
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
  journeys: [{ id: "P-resa", title: "Réserver", count: 7 }],
  version: "0.1.0",
  frozenFor: null,
  frozenAt: null,
  canFreeze: false,
  client: "Marie",
  logo: null,
  drawn: null,
};

/** S-04's sheet as board FinDesignFiche shows it. */
const S04: Brief = {
  canWrite: true,
  screen: {
    id: "S-04",
    title: "Choix du créneau",
    purpose: "La semaine, les heures libres, l’employée.",
    journey: { id: "P-resa", title: "Réserver" },
    state: "with_client",
    plannedFor: "0.1.0",
    at: null,
    baseVersion: 3,
    locked: false,
  },
  mockup: { state: "not_drawn", supports: ["phone", "desktop"], revision: null, documents: [] },
  components: [
    { name: "Barre d’étapes", role: "Où en est la réservation", inSystem: true },
    { name: "Puce de jour", role: "Le jour du rendez-vous", inSystem: true },
    { name: "Bouton d’heure", role: "Un créneau libre", inSystem: true },
    { name: "Liste déroulante", role: null, inSystem: false },
    { name: "Bouton principal", role: "L’action de l’écran", inSystem: true },
  ],
  system: {
    revision: 2,
    state: "validated",
    colors: [
      { name: "Prune", value: "#4A2545", usage: "Boutons" },
      { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
      { name: "Encre", value: "#1D1B1F", usage: "Texte" },
    ],
    validated: { name: "Marie Lefèvre", at: "2027-02-03T10:00:00.000Z" },
  },
  texts: [
    "Choisissez un créneau",
    "Étape 2 sur 4",
    "Coupe femme · 45 min · 38 €",
    "Avec : la première libre",
    "Aucun créneau libre cette semaine",
    "Voir la semaine suivante",
    "Ce créneau vient d’être pris",
    "Choisissez-en un autre",
    "Continuer",
  ],
  states: ["Chargement", "Aucun créneau libre cette semaine", "Créneau pris entre-temps"],
  data: {
    from: "screen",
    fields: ["Créneau.début", "Créneau.libre", "Employée.prénom", "Prestation.durée"],
    typed: [],
    missing: [],
  },
  operations: [],
  features: [
    { id: "F-004", title: "Voir les créneaux libres", criteria: 3 },
    { id: "F-005", title: "Choisir un créneau", criteria: 3 },
    { id: "F-006", title: "Choisir une employée", criteria: 2 },
  ],
  criteria: 8,
  notes: [
    { support: "phone", text: "trois heures par ligne, bouton collé en bas." },
    { support: "desktop", text: "le résumé à gauche, la semaine à droite." },
  ],
  supports: [],
  instructions: null,
  command: "koklo design pull S-04",
  driftLimit: 4,
};

class Refused extends Error {
  constructor(readonly key: string) {
    super(key);
  }
}

function open(
  path: string,
  answer: {
    brief?: (input: Record<string, unknown>) => Promise<Brief>;
    update?: (input: Record<string, unknown>) => Promise<unknown>;
  } = {},
) {
  const call = vi.fn((operation: string, input: unknown) => {
    const given = input as Record<string, unknown>;
    if (operation === "design.overview") return Promise.resolve(OVERVIEW);
    if (operation === "design.brief") return (answer.brief ?? (async () => S04))(given);
    if (operation === "design.updateScreen") {
      return (answer.update ?? (async () => ({ changed: true })))(given);
    }
    return Promise.reject(new Error());
  });
  const changed = vi.fn();
  current = {
    projectId: "p1",
    call,
    can: () => true,
    errorOf: (error: unknown) =>
      error instanceof Refused ? { key: error.key, params: {} } : undefined,
    proposalErrorText: () => undefined,
    changed,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const screenId = (path.split("?")[0] ?? "").split("/")[2] ?? "";
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <DesignScreen appKey="design" path={path} params={{ screen: screenId }} navigate={vi.fn()} />
    </FormatProvider>,
  );
  return { call, changed, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, {
    iframes: false,
    rules: { "color-contrast": { enabled: false } },
  });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .map((row) => {
      const cell = within(row).getByRole("cell").cloneNode(true) as HTMLElement;
      for (const hidden of cell.querySelectorAll(".ko-visually-hidden, .ko-icon")) hidden.remove();
      return [within(row).getByRole("rowheader").textContent, cell.textContent];
    });

describe("a screen's sheet (board FinDesignFiche, KO-709)", () => {
  it("shows S-04's line, state, title, the mockup not drawn yet and what the coding agent receives", async () => {
    const { call, view } = open("/screen/S-04");
    const table = await screen.findByRole("table", {
      name: "Ce que l’agent de code reçoit pour S-04",
    });
    expect(call).toHaveBeenCalledWith("design.brief", { projectId: "p1", screenId: "S-04" });
    expect(screen.getByText("Réserver · prévu pour v0.1.0")).toBeTruthy();
    expect(screen.getByText("Chez Marie")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Choix du créneau" })).toBeTruthy();
    expect(screen.getByText("La semaine, les heures libres, l’employée.")).toBeTruthy();
    const mockup = screen.getByRole("figure", { name: "Maquette de S-04 sur téléphone" });
    expect(within(mockup).getByText("Pas encore dessiné")).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 2, name: "Ce que l’agent de code reçoit" }),
    ).toBeTruthy();
    expect(rowsOf(table)).toEqual([
      ["Maquette", "Pas encore dessinée, téléphone et ordinateur"],
      [
        "Composants de la charte",
        "Barre d’étapes, puce de jour, bouton d’heure, liste déroulante, bouton principal",
      ],
      ["Textes exacts", "9 textes, dont « Choisissez un créneau » et « Continuer »"],
      ["États à coder", "Chargement, aucun créneau libre cette semaine, créneau pris entre-temps"],
      ["Données affichées", "Créneau.début, Créneau.libre, Employée.prénom, Prestation.durée"],
      ["Fonctionnalités", "F-004, F-005, F-006 · 8 critères"],
      [
        "Selon le support",
        "Téléphone : trois heures par ligne, bouton collé en bas. Ordinateur : le résumé à gauche, la semaine à droite.",
      ],
    ]);
    expect(screen.getByText("koklo design pull S-04")).toBeTruthy();
    expect(screen.getByText("ou par le serveur MCP, avec les droits de la personne")).toBeTruthy();
    expect(
      screen.getByText("À la pull request, un écart de plus de 4 px avec cet écran bloque."),
    ).toBeTruthy();
    // `Ouvrir dans Maquettes` shows where the desktop holds the Mockups app (KO-801): not here.
    expect(shell.hasApp).toHaveBeenCalledWith("mockups");
    expect(screen.queryByRole("button", { name: "Ouvrir dans Maquettes" })).toBeNull();
    await a11y(view.container);
  });

  it("shows the phone mockup once drawn, and its version, supports and state (KO-810)", async () => {
    const drawn: Brief = {
      ...S04,
      mockup: {
        state: "drawn",
        supports: ["phone", "desktop"],
        revision: 2,
        documents: [
          { support: "phone", html: '<p data-k="title">Choisissez un créneau</p>' },
          { support: "desktop", html: "<p>Choisissez un créneau</p>" },
        ],
      },
    };
    const { view } = open("/screen/S-04", { brief: async () => drawn });
    const table = await screen.findByRole("table", {
      name: "Ce que l’agent de code reçoit pour S-04",
    });
    expect(rowsOf(table)[0]).toEqual([
      "Maquette",
      "Version 2, téléphone et ordinateur, chez Marie",
    ]);
    const mockup = screen.getByRole("figure", { name: "Maquette de S-04 sur téléphone" });
    expect(mockup.dataset.mockup).toBe("drawn");
    expect(within(mockup).queryByText("Pas encore dessiné")).toBeNull();
    // The shared renderer: a frame without any sandbox permission, once the fonts are read.
    const frame = await within(mockup).findByTitle("Maquette de S-04 sur téléphone");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("srcdoc")).toContain("Choisissez un créneau");
    await a11y(view.container);
  });

  it("opens the screen in the Mockups app with Ouvrir dans Maquettes (KO-801)", async () => {
    shell.hasApp.mockReturnValue(true);
    const { view, user } = open("/screen/S-04");
    const button = await screen.findByRole("button", { name: "Ouvrir dans Maquettes" });
    await user.click(button);
    expect(shell.openApp).toHaveBeenCalledWith("mockups", "/screen/S-04");
    await a11y(view.container);
    shell.hasApp.mockReturnValue(false);
  });

  it("lets the team edit the states in place through design.updateScreen, at the version read", async () => {
    const { call, changed, user } = open("/screen/S-04");
    await user.click(await screen.findByRole("button", { name: /^Modifier « États à coder » :/ }));
    const area = screen.getByRole("textbox", { name: "États à coder" });
    expect((area as HTMLTextAreaElement).value).toBe(S04.states.join("\n"));
    await user.clear(area);
    await user.type(area, "Chargement{Enter}{Enter}Erreur réseau ");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(call).toHaveBeenCalledWith("design.updateScreen", {
      projectId: "p1",
      screenId: "S-04",
      baseVersion: 3,
      states: ["Chargement", "Erreur réseau"],
    });
    expect(changed).toHaveBeenCalled();
    expect(screen.queryByRole("textbox", { name: "États à coder" })).toBeNull();
  });

  it("edits the per-support notes, one field per support kept, and Annuler writes nothing", async () => {
    const { call, user } = open("/screen/S-04?at=0.2.0", {
      brief: async () => ({ ...S04, screen: { ...S04.screen, at: "0.2.0", baseVersion: 0 } }),
    });
    expect(await screen.findByText("Réserver · prévu pour v0.1.0 · tel qu’en v0.2.0")).toBeTruthy();
    expect(call).toHaveBeenCalledWith("design.brief", {
      projectId: "p1",
      screenId: "S-04",
      versionId: "0.2.0",
    });
    await user.click(screen.getByRole("button", { name: /^Modifier « Selon le support » :/ }));
    const phone = screen.getByRole("textbox", { name: "Téléphone" });
    await user.clear(phone);
    await user.type(phone, "deux heures par ligne.");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(call).toHaveBeenCalledWith("design.updateScreen", {
      projectId: "p1",
      screenId: "S-04",
      baseVersion: 0,
      versionId: "0.2.0",
      notes: {
        phone: "deux heures par ligne.",
        desktop: "le résumé à gauche, la semaine à droite.",
      },
    });
    await user.click(screen.getByRole("button", { name: /^Modifier « Textes exacts » :/ }));
    await user.click(screen.getByRole("button", { name: "Annuler" }));
    expect(
      call.mock.calls.filter(([operation]) => operation === "design.updateScreen"),
    ).toHaveLength(1);
  });

  it("says when the screen changed meanwhile, and reads the sheet again", async () => {
    const { call, user } = open("/screen/S-04", {
      update: async () => Promise.reject(new Refused("kit.error.conflict")),
    });
    await user.click(
      await screen.findByRole("button", { name: /^Modifier « Données affichées » :/ }),
    );
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(
      await screen.findByText(
        "L’écran a été modifié entre-temps : la fiche est relue, reprenez votre changement.",
      ),
    ).toBeTruthy();
    expect(call.mock.calls.filter(([operation]) => operation === "design.brief")).toHaveLength(2);
  });

  it("gives a reader, or a locked version, the sheet without editing", async () => {
    open("/screen/S-04", { brief: async () => ({ ...S04, canWrite: false }) });
    await screen.findByRole("table", { name: "Ce que l’agent de code reçoit pour S-04" });
    expect(screen.queryByRole("button", { name: /^Modifier/ })).toBeNull();
    cleanup();
    open("/screen/S-04", {
      brief: async () => ({ ...S04, screen: { ...S04.screen, locked: true } }),
    });
    await screen.findByRole("table", { name: "Ce que l’agent de code reçoit pour S-04" });
    expect(screen.queryByRole("button", { name: /^Modifier/ })).toBeNull();
  });

  it("types the data shown from the Data deliverable, flags what it does not hold, and names the operations called (KO-1311)", async () => {
    const field = (name: string, table: string, tableTitle: string, of: string, type: string) => ({
      name,
      table,
      tableTitle,
      field: of,
      type,
      required: true,
      note: null,
      reference: null,
      personal: false,
    });
    const view = open("/screen/S-04", {
      brief: async () => ({
        ...S04,
        data: {
          from: "data",
          fields: S04.data.fields,
          typed: [
            field("Créneau.début", "creneaux", "Créneaux", "debut", "timestamp"),
            field("Employée.prénom", "employees", "Employées", "prenom", "text"),
          ],
          missing: ["Créneau.libre", "Prestation.durée"],
        },
        operations: [
          {
            id: "cre.list",
            title: "Lister les créneaux libres",
            call: "GET /creneaux",
            who: "Cliente",
            access: "read",
            features: ["F-004"],
          },
          {
            id: "rdv.create",
            title: "Réserver un créneau",
            call: "POST /rendez-vous",
            who: "Cliente",
            access: "write",
            features: ["F-005", "F-006"],
          },
        ],
      }),
    }).view;
    const table = await screen.findByRole("table", {
      name: "Ce que l’agent de code reçoit pour S-04",
    });
    const rows = rowsOf(table);
    expect(rows.find((row) => row[0] === "Données affichées")).toEqual([
      "Données affichées",
      "Créneau.début creneaux.debut · timestampCréneau.libre absent des DonnéesEmployée.prénom employees.prenom · textPrestation.durée absent des Données",
    ]);
    expect(rows.find((row) => row[0] === "Opérations appelées")).toEqual([
      "Opérations appelées",
      "cre.list · GET /creneaux Lister les créneaux libresrdv.create · POST /rendez-vous Réserver un créneau",
    ]);
    await a11y(view.container);
  });

  it("says what is not said yet, and names the features alone when they cannot be counted", async () => {
    open("/screen/S-09", {
      brief: async () => ({
        ...S04,
        screen: { ...S04.screen, id: "S-09", journey: null, plannedFor: null, state: "to_draw" },
        mockup: { state: "not_drawn", supports: [], revision: null, documents: [] },
        components: [],
        texts: ["Recevoir le lien"],
        states: [],
        data: { from: "screen", fields: [], typed: [], missing: [] },
        features: [{ id: "F-027", title: null, criteria: null }],
        criteria: null,
        notes: [],
        system: null,
        command: "koklo design pull S-09",
      }),
    });
    const table = await screen.findByRole("table", {
      name: "Ce que l’agent de code reçoit pour S-09",
    });
    expect(screen.getByText("Plus tard")).toBeTruthy();
    expect(screen.getByText("À dessiner")).toBeTruthy();
    expect(rowsOf(table)).toEqual([
      ["Maquette", "Pas encore dessinée"],
      ["Composants de la charte", "Pas encore dit"],
      ["Textes exacts", "1 texte : « Recevoir le lien »"],
      ["États à coder", "Pas encore dit"],
      ["Données affichées", "Pas encore dit"],
      ["Fonctionnalités", "F-027"],
      ["Selon le support", "Pas encore dit"],
    ]);
  });

  it("covers loading, a failure with Réessayer, and a screen that does not exist", async () => {
    let fail = true;
    const { user } = open("/screen/S-04", {
      brief: async () => (fail ? Promise.reject(new Error("down")) : S04),
    });
    expect(screen.getByText("Lecture du Design…")).toBeTruthy();
    expect(await screen.findByText("Le Design n’a pas pu être lu.")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Choix du créneau" })).toBeTruthy();
    cleanup();
    open("/screen/S-42", {
      brief: async () => Promise.reject(new Refused("design.error.noScreen")),
    });
    expect(await screen.findByText("Cet écran n’existe pas, ou plus.")).toBeTruthy();
  });

  it("says a list the French way, keeping acronyms", () => {
    expect(sentenceList(["Chargement", "Erreur", "SMS envoyé"])).toBe(
      "Chargement, erreur, SMS envoyé",
    );
  });
});
