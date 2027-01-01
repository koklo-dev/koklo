// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignOverview } from "../koklo.module.ts";
import { finCharteSystem } from "../src/demo/fin-design.ts";
import DesignScreen from "../src/ui/app/design-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn(), hasApp: vi.fn(() => false) };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
  shell.openPanel.mockClear();
});

const NAMES: Record<string, string> = {
  marie: "Marie Lefèvre",
  lea: "Léa Martin",
  awa: "Awa Diallo",
};

/** Board FinDesignCharte's system as `design.system` gives it: the demo's, with the names of who did each step. */
type System = ReturnType<typeof finCharteSystem>;

function charte(change: (system: System) => System = (system) => system) {
  const system = change(finCharteSystem("marie", "lea", "awa"));
  const step = (value: { by: string; at: string } | undefined) =>
    value ? { by: value.by, name: NAMES[value.by] ?? null, at: value.at } : null;
  return {
    canWrite: true,
    client: "Marie",
    product: "Salon Lumière",
    changes: [],
    system: {
      ...system,
      proposed: step(system.proposed),
      accepted: step(system.accepted),
      sent: step(system.sent),
      validated: step(system.validated),
      sample: system.sample ?? null,
      basis: system.basis ?? null,
    },
  };
}

const OVERVIEW = {
  canWrite: true,
  empty: false,
  system: null,
  supports: [],
  list: null,
  screens: { total: 14, validated: 3, withClient: 1, toReview: 1 },
  journeys: [{ id: "P-resa", title: "Réserver", count: 7 }],
  version: "0.1.0",
  frozenFor: null,
  frozenAt: null,
  canFreeze: false,
  client: "Marie",
  logo: null,
  drawn: null,
} as DesignOverview;

function open(
  read: () => Promise<unknown>,
  path = "/system/edit",
  update: (input: unknown) => Promise<unknown> = async () => ({}),
) {
  const call = vi.fn((operation: string, input: unknown) =>
    operation === "design.overview"
      ? Promise.resolve(OVERVIEW)
      : operation === "design.system"
        ? read()
        : operation === "design.updateSystem"
          ? update(input)
          : Promise.reject(new Error(operation)),
  );
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    call,
    can: () => true,
    errorOf: (error: unknown) =>
      error && typeof error === "object" && "key" in error
        ? { key: (error as { key: string }).key, params: {} }
        : undefined,
    proposalErrorText: () => undefined,
    changed: vi.fn(),
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <DesignScreen appKey="design" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { call, navigate, view, user: userEvent.setup() };
}

const pane = () => screen.getByRole("complementary", { name: "Réglages de l’élément" });

describe("Modifier la charte (boards FinDesignModifier, FinDesignModifierComposant, FinDesignModifierTypo, KO-705)", () => {
  it("shows the page with nothing selected, then a colour in the inspector with its contrast", async () => {
    const { user, view } = open(async () => charte());
    expect(
      await screen.findByRole("heading", { level: 1, name: "Modifier la charte" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Touchez un élément pour le régler. Enregistrer crée la version 2 de la charte.",
      ),
    ).toBeTruthy();
    expect(within(pane()).getByText("Rien de sélectionné")).toBeTruthy();
    const prune = screen.getByRole("button", { name: /^Prune/ });
    expect(prune.getAttribute("aria-pressed")).toBe("false");
    await user.click(prune);
    expect(prune.getAttribute("aria-pressed")).toBe("true");
    expect(within(pane()).getByRole("heading", { name: "Prune" })).toBeTruthy();
    expect((within(pane()).getByLabelText("Usage") as HTMLInputElement).value).toBe(
      "Boutons, titres, ce qui se touche",
    );
    expect(within(pane()).getByRole("status").textContent).toBe("Texte crème dessus : 11,9:1 · AA");
    // A value with a 3:1 contrast on its text fails AA, and says so.
    const value = within(pane()).getByLabelText("Valeur");
    await user.clear(value);
    await user.type(value, "#777777");
    expect(within(pane()).getByRole("status").textContent).toMatch(/sous le niveau AA/);
    expect(within(pane()).getByText("Utilisée dans aucun écran")).toBeTruthy();
    expect(within(pane()).getByText(/ils repassent chez Marie/)).toBeTruthy();
    const results = await axe.run(view.container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });

  it("writes nothing on Annuler", async () => {
    const update = vi.fn(async () => ({}));
    const { user, navigate } = open(async () => charte(), "/system/edit", update);
    await user.click(await screen.findByRole("button", { name: /^Prune/ }));
    const value = within(pane()).getByLabelText("Valeur");
    await user.clear(value);
    await user.type(value, "#5A2D55");
    await user.click(screen.getByRole("button", { name: "Annuler" }));
    expect(navigate).toHaveBeenCalledWith("/system");
    expect(update).not.toHaveBeenCalled();
  });

  it("saves revision 2 with the new value, the components drawn with it", async () => {
    const update = vi.fn(async (_input: unknown) => ({ system: { revision: 2 } }));
    const { user, navigate, view } = open(async () => charte(), "/system/edit", update);
    await user.click(await screen.findByRole("button", { name: /^Prune/ }));
    const value = within(pane()).getByLabelText("Valeur");
    await user.clear(value);
    await user.type(value, "#5A2D55");
    const button = view.container.querySelector<HTMLElement>('[data-sample="primary"]');
    expect(button?.style.background).toBe("rgb(90, 45, 85)");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/system"));
    const sent = update.mock.calls[0]?.[0] as {
      baseRevision: number;
      colors: { name: string; value: string }[];
    };
    expect(sent.baseRevision).toBe(1);
    expect(sent.colors.find((color) => color.name === "Prune")?.value).toBe("#5A2D55");
  });

  it("sets a component from the charte's tokens and previews its states", async () => {
    const update = vi.fn(async (_input: unknown) => ({ system: { revision: 2 } }));
    const { user, view } = open(async () => charte(), "/system/edit", update);
    await user.click(await screen.findByRole("button", { name: /^Bouton principal$/ }));
    expect(within(pane()).getByRole("heading", { name: "Bouton principal" })).toBeTruthy();
    expect(within(pane()).getByRole("button", { name: /Crème · 14 px · semi-gras/ })).toBeTruthy();
    expect((within(pane()).getByLabelText("Hauteur") as HTMLInputElement).value).toBe("40");
    await user.selectOptions(within(pane()).getByLabelText("Fond"), "Or");
    await user.click(within(pane()).getByRole("radio", { name: "Désactivé" }));
    const button = view.container.querySelector<HTMLElement>('[data-sample="primary"]');
    expect(button?.style.background).toBe("rgb(192, 138, 62)");
    expect(button?.style.opacity).toBe("0.4");
    expect(
      within(pane()).getByText(
        "Les états suivent la charte : appuyé assombrit de 8 %, désactivé à 40 %",
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ajouter un composant" }));
    expect(within(pane()).getByRole("heading", { name: "Nouveau composant" })).toBeTruthy();
    await user.click(within(pane()).getByRole("button", { name: "Retirer ce composant" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    const sent = update.mock.calls[0]?.[0] as {
      components: { name: string; look?: { fill?: string } }[];
    };
    expect(sent.components).toHaveLength(8);
    expect(sent.components[0]).toMatchObject({ name: "Bouton principal", look: { fill: "Or" } });
  });

  it("sets the titles' typeface from the free fonts, with its sizes per support", async () => {
    const { user } = open(async () => charte());
    await user.click(await screen.findByRole("button", { name: /^Choisissez un créneau/ }));
    expect(within(pane()).getByRole("heading", { name: "Titres" })).toBeTruthy();
    expect((within(pane()).getByLabelText("Police") as HTMLSelectElement).value).toBe("Fraunces");
    expect((within(pane()).getByLabelText("Taille sur ordinateur") as HTMLInputElement).value).toBe(
      "28",
    );
    expect((within(pane()).getByLabelText("Taille sur téléphone") as HTMLInputElement).value).toBe(
      "23",
    );
    expect(within(pane()).getByText("Police libre, servie par le site lui-même")).toBeTruthy();
    await user.selectOptions(within(pane()).getByLabelText("Police"), "Lora");
    expect(screen.getByText("Titres · Lora 28 px")).toBeTruthy();
  });

  it("says when someone saved a newer revision meanwhile, and starts again from it", async () => {
    let revision = 1;
    const update = vi.fn(async () => {
      revision = 2;
      throw { key: "design.error.systemChanged" };
    });
    const { user, navigate } = open(
      async () => charte((system) => ({ ...system, revision })),
      "/system/edit",
      update,
    );
    await user.click(await screen.findByRole("button", { name: /^Or/ }));
    const usage = within(pane()).getByLabelText("Usage");
    await user.clear(usage);
    await user.type(usage, "Petits détails");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByRole("button", { name: "Repartir de la version 2" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/en version 2/);
    expect(
      (screen.getByRole("button", { name: "Enregistrer" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await user.click(screen.getByRole("button", { name: "Repartir de la version 2" }));
    expect(
      screen.getByText(
        "Touchez un élément pour le régler. Enregistrer crée la version 3 de la charte.",
      ),
    ).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("leaves the page read-only to someone who may not write", async () => {
    open(async () => ({ ...charte(), canWrite: false }));
    expect(await screen.findByText("Votre rôle ne permet pas de modifier la charte.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enregistrer" })).toBeNull();
  });
});
