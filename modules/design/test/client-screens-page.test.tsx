// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import ClientScreensScreen, { clientScreensLine } from "../src/ui/client/client-screens-screen.tsx";
import ClientSystemSidebar from "../src/ui/client/client-system-sidebar.tsx";
import { messagesFor } from "../src/ui/client/parts.ts";
import { forgetClientScreens } from "../src/ui/client/use-client-screens.ts";
import { forgetClientSystems } from "../src/ui/client/use-client-system.ts";

let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => ({ openApp: vi.fn(), openPanel: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  forgetClientScreens();
  forgetClientSystems();
});

const row = (id: string, title: string, purpose: string, state: string) => ({
  id,
  title,
  purpose,
  state,
});

/** `design.clientScreens` of board FinMarieEcrans (KO-710), the first screens of each journey. */
const SCREENS = {
  shared: true,
  version: "0.1.0",
  counts: { total: 14, validated: 3, toValidate: 1 },
  validatesOn: ["phone", "desktop"],
  journeys: [
    {
      id: "P-resa",
      title: "Réserver",
      screens: [
        row("S-01", "Accueil du salon", "Le salon, ses horaires et « Réserver ».", "validated"),
        row(
          "S-04",
          "Choix du créneau",
          "La semaine, les heures libres, l’employée.",
          "to_validate",
        ),
        row("S-05", "Vos coordonnées", "Nom, téléphone et e-mail, sans compte.", "not_ready"),
      ],
    },
    {
      id: "P-apres",
      title: "Après la réservation",
      screens: [
        row("S-08", "Votre rendez-vous", "Annuler ou déplacer depuis l’e-mail.", "not_ready"),
      ],
    },
    {
      id: "P-salon",
      title: "Espace du salon",
      screens: [row("S-09", "Connexion de l’équipe", "Un lien reçu par e-mail.", "not_ready")],
    },
  ],
};

/** `mockups.clientScreen` for S-04 (KO-808, board FinMarieEcran): version 3 on phone and computer, waiting for her. */
const S04 = {
  screen: {
    id: "S-04",
    title: "Choix du créneau",
    purpose: "La semaine, les heures libres, l’employée.",
    state: "to_validate",
  },
  revision: 3,
  address: "reserver.salon-lumiere.fr",
  documents: [
    {
      support: "phone",
      state: "drawn",
      html: "<html><head></head><body><main>S-04</main></body></html>",
    },
    {
      support: "desktop",
      state: "drawn",
      html: "<html><head></head><body><main>S-04</main></body></html>",
    },
  ],
  validated: null,
  canAnswer: true,
  agency: { name: "Atelier Lumière", elide: "yes" },
};

const HIDDEN = {
  shared: false,
  version: null,
  counts: { total: 0, validated: 0, toValidate: 0 },
  validatesOn: [],
  journeys: [],
};

/** "La charte" she validated (KO-703), so the section's first entry shows. */
const CHARTE = {
  state: "validated",
  sent: null,
  validated: { at: "2027-02-05T10:00:00.000Z", by: "Marie Lefèvre", mine: true },
  canValidate: false,
  canRequest: false,
  agency: { name: "Atelier Lumière", elide: "yes" },
  system: null,
  changes: [],
};

function open(
  answers: Record<string, () => Promise<unknown>>,
  at: { path?: string; screen?: string } = {},
) {
  const call = vi.fn(
    (operation: string) => answers[operation]?.() ?? Promise.reject(new Error("not served")),
  );
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    call,
    can: () => true,
    proposalErrorText: () => undefined,
    errorOf: (error: unknown) => {
      const key = (error as { key?: string } | null)?.key;
      return key ? { key, params: {} } : undefined;
    },
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const path = at.path ?? "/design/ecrans";
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <ClientScreensScreen
        appKey="idea"
        path={path}
        params={at.screen ? { screen: at.screen } : {}}
        navigate={navigate}
      />
      <nav aria-label="Barre">
        <ClientSystemSidebar path={path} navigate={navigate} />
      </nav>
    </FormatProvider>,
  );
  return { call, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, {
    iframes: false,
    rules: { "color-contrast": { enabled: false } },
  });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("Les écrans in Marie's Votre projet (KO-710)", () => {
  it("says the board's line, then one card per journey with her state words", async () => {
    const { view } = open({
      "design.clientScreens": async () => SCREENS,
      "design.clientSystem": async () => CHARTE,
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Les écrans" })).toBeTruthy();
    expect(
      screen.getByText(
        "3 écrans validés sur 14 · 1 attend votre avis. Chaque écran se valide sur téléphone et sur ordinateur.",
      ),
    ).toBeTruthy();
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(["Réserver", "Après la réservation", "Espace du salon"]);
    const resa = within(screen.getByRole("list", { name: "Écrans du parcours Réserver" }));
    expect(resa.getByText("Accueil du salon")).toBeTruthy();
    expect(resa.getByText("Validé")).toBeTruthy();
    expect(resa.getByText("À valider")).toBeTruthy();
    expect(resa.getByText("Pas encore prêt")).toBeTruthy();
    // Ready screens open; a screen not ready does not.
    expect(resa.getByRole("button", { name: /^Accueil du salon/ })).toBeTruthy();
    expect(resa.getByRole("button", { name: /^Choix du créneau/ })).toBeTruthy();
    expect(resa.queryByRole("button", { name: /^Vos coordonnées/ })).toBeNull();
    const trail = screen.getByRole("navigation", { name: "Où vous êtes" });
    expect(trail.textContent).toContain("Votre projet");
    expect(trail.textContent).toContain("Les écrans");
    // Her sidebar: "La charte" above `Les écrans` and their count, the current page.
    const side = within(screen.getByRole("navigation", { name: "Barre" }));
    expect(side.getByText("À quoi il ressemble")).toBeTruthy();
    const entries = side.getAllByRole("button").map((button) => button.textContent);
    expect(entries).toEqual(["paletteLa chartevalidée", "design_servicesLes écrans14"]);
    expect(side.getByRole("button", { name: /^Les écrans/ }).getAttribute("aria-current")).toBe(
      "page",
    );
    await a11y(view.container);
  });

  it("opens a screen waiting for her on its mockup, phone and computer side by side (KO-808, FinMarieEcran)", async () => {
    const first = open({ "design.clientScreens": async () => SCREENS });
    await first.user.click(await screen.findByRole("button", { name: /^Choix du créneau/ }));
    expect(first.navigate).toHaveBeenCalledWith("/design/ecrans/S-04");
    cleanup();
    const { view, navigate, user, call } = open(
      { "design.clientScreens": async () => SCREENS, "mockups.clientScreen": async () => S04 },
      { path: "/design/ecrans/S-04", screen: "S-04" },
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Choix du créneau" })).toBeTruthy();
    expect(call).toHaveBeenCalledWith("mockups.clientScreen", {
      projectId: "p1",
      screenId: "S-04",
    });
    expect(screen.getByText("La semaine, les heures libres, l’employée.")).toBeTruthy();
    const supports = within(screen.getByRole("list", { name: "L’écran sur chaque support" }));
    expect(supports.getAllByRole("listitem").map((item) => item.dataset.support)).toEqual([
      "phone",
      "desktop",
    ]);
    expect(supports.getByText("Sur téléphone")).toBeTruthy();
    expect(supports.getByText("Sur ordinateur")).toBeTruthy();
    // Each support in its sandboxed frame, as the team sees it (KO-802).
    const frame = await screen.findByTitle("Choix du créneau, Sur téléphone");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(await screen.findByTitle("Choix du créneau, Sur ordinateur")).toBeTruthy();
    expect(screen.getByText("reserver.salon-lumiere.fr")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Valider l’écran" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Demander un changement" })).toBeTruthy();
    expect(
      screen.getByText("Ou touchez un endroit de l’écran pour laisser un mot à l’équipe."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retour aux écrans" }));
    expect(navigate).toHaveBeenCalledWith("/design/ecrans");
    await a11y(view.container);
  });

  it("validates it once for both supports, then says when and on what (FinMarieEcranValide)", async () => {
    let validated = false;
    const { user, call } = open(
      {
        "design.clientScreens": async () => SCREENS,
        "mockups.clientScreen": async () =>
          validated
            ? {
                ...S04,
                screen: { ...S04.screen, state: "validated" },
                canAnswer: false,
                validated: {
                  at: "2027-02-06T10:00:00.000Z",
                  supports: ["phone", "desktop"],
                  by: "Marie Lefèvre",
                  mine: true,
                },
              }
            : S04,
        "mockups.validate": async () => {
          validated = true;
          return {};
        },
      },
      { path: "/design/ecrans/S-04", screen: "S-04" },
    );
    await user.click(await screen.findByRole("button", { name: "Valider l’écran" }));
    expect(call).toHaveBeenCalledWith("mockups.validate", {
      projectId: "p1",
      screenId: "S-04",
      revision: 3,
    });
    expect(
      await screen.findByText(
        "Vous avez validé cet écran le 6 févr., sur ordinateur et téléphone.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Valider l’écran" })).toBeNull();
  });

  it("asks for a change in her words: the screen goes back to the team", async () => {
    const { user, call } = open(
      {
        "design.clientScreens": async () => SCREENS,
        "mockups.clientScreen": async () => S04,
        "mockups.requestChange": async () => ({ id: "x", at: "", state: "to_review" }),
      },
      { path: "/design/ecrans/S-04", screen: "S-04" },
    );
    await user.click(await screen.findByRole("button", { name: "Demander un changement" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      dialog.getByText(
        "Écrivez avec vos mots. L’équipe d’Atelier Lumière reçoit votre demande, ajuste l’écran et vous le renvoie.",
      ),
    ).toBeTruthy();
    await user.type(dialog.getByRole("textbox"), "Le bouton « Choisir ce créneau »");
    await user.click(dialog.getByRole("button", { name: "Envoyer à l’équipe" }));
    expect(call).toHaveBeenCalledWith("mockups.requestChange", {
      projectId: "p1",
      screenId: "S-04",
      revision: 3,
      text: "Le bouton « Choisir ce créneau »",
    });
    expect(
      (await screen.findAllByText(/Votre demande est partie : l’équipe ajuste l’écran/)).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Valider l’écran" })).toBeNull();
  });

  it("stacks the supports on a phone, Valider l’écran still under them", async () => {
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(private readonly done: ResizeObserverCallback) {}
      observe() {
        this.done(
          [{ contentRect: { width: 340 } } as unknown as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        );
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      open(
        { "design.clientScreens": async () => SCREENS, "mockups.clientScreen": async () => S04 },
        { path: "/design/ecrans/S-04", screen: "S-04" },
      );
      const list = await screen.findByRole("list", { name: "L’écran sur chaque support" });
      expect(list.style.flexDirection).toBe("column");
      const desktop = within(list).getAllByRole("listitem")[1] as HTMLElement;
      expect(Number.parseFloat(desktop.style.inlineSize)).toBeLessThanOrEqual(340);
      expect(screen.getByRole("button", { name: "Valider l’écran" })).toBeTruthy();
    } finally {
      globalThis.ResizeObserver = original;
    }
  });

  it("pins her word on the screen and shows the team's answer under it (KO-809)", async () => {
    const words = {
      screen: "S-04",
      revision: 3,
      canPin: true,
      canAnswer: false,
      threads: [
        {
          id: "c1",
          text: "Pourquoi pas « Choisir ce créneau » ?",
          at: "2027-02-05T16:00:00.000Z",
          author: "Marie Lefèvre",
          mine: true,
          number: 1,
          revision: 3,
          support: "phone",
          element: "cta",
          point: null,
          current: true,
          resolved: null,
          replies: [
            {
              id: "r1",
              text: "Bonne idée, je le change.",
              at: "2027-02-06T08:00:00.000Z",
              author: "Léa Mensah",
              mine: false,
            },
          ],
        },
      ],
    };
    const { user, call } = open(
      {
        "design.clientScreens": async () => SCREENS,
        "mockups.clientScreen": async () => S04,
        "mockups.comments": async () => words,
        "mockups.comment": async () => ({ id: "c2", number: 2, at: "2027-02-06T10:00:00.000Z" }),
      },
      { path: "/design/ecrans/S-04", screen: "S-04" },
    );
    const list = await screen.findByRole("region", { name: "Vos mots à l’équipe" });
    expect(list.textContent).toContain("Pourquoi pas « Choisir ce créneau » ?");
    expect(list.textContent).toContain("Bonne idée, je le change.");
    expect(call).toHaveBeenCalledWith("mockups.comments", { projectId: "p1", screenId: "S-04" });
    // From the keyboard: the layer over the phone, then her word; jsdom measures no element, so a point.
    const layer = await screen.findByRole("button", {
      name: "Laisser un mot à l’équipe, Sur téléphone",
    });
    layer.focus();
    await user.keyboard("{Enter}");
    await user.type(await screen.findByRole("textbox", { name: "Votre mot" }), "Plus grand");
    await user.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(call).toHaveBeenCalledWith(
      "mockups.comment",
      expect.objectContaining({
        projectId: "p1",
        screenId: "S-04",
        revision: 3,
        support: "phone",
        text: "Plus grand",
        point: expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }),
      }),
    );
  });

  it("does not open a screen that is not ready, even from its address", async () => {
    open(
      {
        "design.clientScreens": async () => SCREENS,
        "mockups.clientScreen": () =>
          Promise.reject(Object.assign(new Error("not ready"), { key: "mockups.error.notReady" })),
      },
      { path: "/design/ecrans/S-05", screen: "S-05" },
    );
    expect(await screen.findByText("Cet écran n’est pas encore prêt.")).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Vos coordonnées" })).toBeNull();
  });

  it("says when the screen cannot be read, with Réessayer", async () => {
    let fail = true;
    const { user } = open(
      {
        "design.clientScreens": async () => SCREENS,
        "mockups.clientScreen": () =>
          fail ? Promise.reject(new Error("down")) : Promise.resolve(S04),
      },
      { path: "/design/ecrans/S-04", screen: "S-04" },
    );
    expect(await screen.findByText("L’écran n’a pas pu être chargé.")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Choix du créneau" })).toBeTruthy();
  });

  it("shows nothing of it before the team validated the list", async () => {
    const { call } = open({
      "design.clientScreens": async () => HIDDEN,
      "design.clientSystem": async () => CHARTE,
    });
    expect(await screen.findByText(/La liste de vos écrans n’est pas encore prête/)).toBeTruthy();
    const side = within(screen.getByRole("navigation", { name: "Barre" }));
    await side.findByText("La charte");
    expect(side.queryByText("Les écrans")).toBeNull();
    expect(call).toHaveBeenCalledWith("design.clientScreens", { projectId: "p1" });
  });

  it("draws no section at all while neither the charte nor the screens are hers", async () => {
    open({
      "design.clientScreens": async () => HIDDEN,
      "design.clientSystem": async () => ({ ...CHARTE, state: null, validated: null }),
    });
    await screen.findByText(/La liste de vos écrans/);
    expect(
      within(screen.getByRole("navigation", { name: "Barre" })).queryByText("À quoi il ressemble"),
    ).toBeNull();
  });

  it("says while it loads, and when it fails, with Réessayer that reads again", async () => {
    let fail = true;
    const { user, call } = open({
      "design.clientScreens": () =>
        fail ? Promise.reject(new Error("down")) : Promise.resolve(SCREENS),
    });
    expect(screen.getByRole("status").textContent).toContain("Chargement des écrans…");
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Les écrans n’ont pas pu être chargés.")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Les écrans" })).toBeTruthy();
    expect(
      call.mock.calls.filter(([operation]) => operation === "design.clientScreens"),
    ).toHaveLength(2);
  });

  it("words the line for one support, none, and nothing waiting", () => {
    const m = messagesFor("fr");
    expect(
      clientScreensLine(m, {
        ...SCREENS,
        counts: { total: 14, validated: 1, toValidate: 0 },
        validatesOn: ["phone"],
      } as never),
    ).toBe("1 écran validé sur 14. Chaque écran se valide sur téléphone.");
    expect(
      clientScreensLine(m, {
        ...SCREENS,
        counts: { total: 14, validated: 0, toValidate: 2 },
        validatesOn: ["phone", "desktop", "tablet"],
      } as never),
    ).toBe(
      "0 écran validé sur 14 · 2 attendent votre avis. Chaque écran se valide sur téléphone, sur ordinateur et sur tablette.",
    );
    expect(clientScreensLine(m, { ...SCREENS, validatesOn: [] } as never)).toBe(
      "3 écrans validés sur 14 · 1 attend votre avis.",
    );
  });
});
