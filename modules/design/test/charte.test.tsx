// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignOverview } from "../koklo.module.ts";
import { finCharteSystem } from "../src/demo/fin-design.ts";
import DesignScreen from "../src/ui/app/design-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn() };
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
  client: "Marie",
  logo: null,
} as DesignOverview;

function open(read: () => Promise<unknown>, path = "/system") {
  const call = vi.fn((operation: string) =>
    operation === "design.overview"
      ? Promise.resolve(OVERVIEW)
      : operation === "design.system"
        ? read()
        : Promise.reject(new Error(operation)),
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
      <DesignScreen appKey="design" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { call, navigate, view, user: userEvent.setup() };
}

const sample = (container: HTMLElement, name: string) =>
  container.querySelector<HTMLElement>(`[data-sample="${name}"]`);

describe("the validated charte (board FinDesignCharte, KO-704)", () => {
  it("shows the board's sections with the real tokens", async () => {
    const { view } = open(async () => charte());
    expect(
      await screen.findByRole("heading", { level: 1, name: "Charte de Salon Lumière" }),
    ).toBeTruthy();
    expect(
      screen.getByText("Un écran dessiné par un agent n’utilise que ce qui est ici."),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("list", { name: "Où en est la charte" }))
        .getAllByRole("listitem")
        .map((step) => step.textContent),
    ).toEqual([
      "checkProposée par Koklole 3 févr.",
      "checkRelue par Léale 3 févr.",
      "checkValidée par Mariele 3 févr.",
    ]);
    const colors = screen.getByRole("region", { name: "Couleurs" });
    expect(
      within(colors)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Prune#4A2545Boutons, titres, ce qui se touche",
      "Rose poudré#F3D9D6Fonds de sélection, puces",
      "Crème#FBF6F1Fond des pages",
      "Or#C08A3EDétails, jamais de texte",
      "Encre#1D1B1FTexte",
    ]);
    const typography = screen.getByRole("region", { name: "Typographie" });
    expect(within(typography).getByText("Choisissez un créneau")).toBeTruthy();
    expect(within(typography).getByText("Titres : Fraunces, en secours Georgia")).toBeTruthy();
    expect(within(typography).getByText("Coupe femme · 45 min · 38 €")).toBeTruthy();
    expect(within(typography).getByText("Texte : Inter, 15 px, interligne 1,5")).toBeTruthy();
    // The title is drawn in its own font, served by the app, then its fallback.
    expect(sample(view.container, "title")?.style.fontFamily).toBe(
      "Fraunces Variable, Fraunces, Georgia, serif",
    );
    expect(sample(view.container, "title")?.style.fontSize).toBe("28px");
  });

  it("draws every component live from the tokens: buttons, hours with a disabled one, days, a field…", async () => {
    const { view } = open(async () => charte());
    await screen.findByRole("heading", { level: 1, name: "Charte de Salon Lumière" });
    const components = screen.getByRole("region", { name: "Composants" });
    const primary = sample(view.container, "primary");
    expect(primary?.textContent).toBe("Bouton principal");
    expect(primary?.style.background).toBe("rgb(74, 37, 69)");
    expect(primary?.style.color).toBe("rgb(251, 246, 241)");
    expect(primary?.style.fontFamily).toBe("Inter Variable, Inter, system-ui, sans-serif");
    const secondary = sample(view.container, "secondary");
    expect(secondary?.textContent).toBe("Secondaire");
    expect(secondary?.style.color).toBe("rgb(74, 37, 69)");
    expect(sample(view.container, "hour-selected")?.textContent).toBe("10:30");
    expect(sample(view.container, "hour")?.textContent).toBe("11:15");
    const disabled = sample(view.container, "hour-disabled");
    expect([
      disabled?.textContent,
      disabled?.style.opacity,
      disabled?.style.textDecoration,
    ]).toEqual(["9:45", "0.4", "line-through"]);
    expect(sample(view.container, "day-selected")?.textContent).toBe("mar.10");
    expect(
      [...view.container.querySelectorAll('[data-sample="day"]')].map((day) => day.textContent),
    ).toEqual(["mer.11", "jeu.12"]);
    expect(sample(view.container, "field")?.textContent).toBe("Champ de saisieInès Martin");
    for (const kind of ["checkbox", "steps", "card"]) {
      expect(sample(view.container, kind)).not.toBeNull();
    }
    // The drawing takes no focus; each component is named, with its role, for assistive technologies.
    expect(components.querySelector("[inert]")).not.toBeNull();
    expect(within(components).getByText("Bouton d’heure : Un créneau libre")).toBeTruthy();
  });

  it("changes the components with a colour changed in the spec", async () => {
    const { view } = open(async () =>
      charte((system) => ({
        ...system,
        colors: system.colors.map((color) =>
          color.name === "Prune" ? { ...color, value: "#5A2D55" } : color,
        ),
      })),
    );
    await screen.findByRole("heading", { level: 1, name: "Charte de Salon Lumière" });
    expect(screen.getByText("#5A2D55")).toBeTruthy();
    expect(sample(view.container, "primary")?.style.background).toBe("rgb(90, 45, 85)");
    expect(sample(view.container, "hour-selected")?.style.background).toBe("rgb(90, 45, 85)");
    expect(sample(view.container, "day-selected")?.style.background).toBe("rgb(90, 45, 85)");
  });

  it("asks Koklo with the charte as context, and opens the inspector with Modifier", async () => {
    const { user, navigate, view } = open(async () => charte());
    await screen.findByRole("heading", { level: 1, name: "Charte de Salon Lumière" });
    await user.click(screen.getByRole("button", { name: "Demander à Koklo" }));
    expect(shell.openPanel).toHaveBeenCalledWith("koklo");
    await user.click(screen.getByRole("button", { name: "Modifier" }));
    expect(navigate).toHaveBeenCalledWith("/system/edit");
    const result = await axe.run(view.container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });

  it("shows Modifier only to who may write, and says Charte when the client has no company", async () => {
    open(async () => ({ ...charte(), canWrite: false, product: null }));
    expect(await screen.findByRole("heading", { level: 1, name: "Charte" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Modifier" })).toBeNull();
    expect(screen.getByRole("button", { name: "Demander à Koklo" })).toBeTruthy();
  });

  it("reads the charte while it loads, and says when it could not", async () => {
    let fail = true;
    const { user } = open(async () => {
      if (fail) throw new Error("down");
      return charte();
    });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Le Design n’a pas pu être lu.")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Charte de Salon Lumière" }),
    ).toBeTruthy();
  });

  it("opens Modifier la charte as a placeholder until the inspector (KO-705)", async () => {
    const { user, navigate } = open(async () => charte(), "/system/edit");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Modifier la charte" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Touchez un élément pour le régler. Enregistrer crée la version 2 de la charte.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("navigation").textContent).toContain("Modifier");
    await user.click(screen.getByRole("button", { name: "Retour à la charte" }));
    expect(navigate).toHaveBeenCalledWith("/system");
    await user.click(screen.getByRole("button", { name: "Demander à Koklo" }));
    expect(shell.openPanel).toHaveBeenCalledWith("koklo");
  });

  it("links the inspector to the proposal while the system is not validated", async () => {
    const proposed = charte((system) => ({ ...system, state: "proposed" }));
    const { user, navigate } = open(async () => proposed, "/system/edit");
    expect(await screen.findByText(/n’est pas encore validée/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Voir la proposition" }));
    expect(navigate).toHaveBeenCalledWith("/system");
  });
});
