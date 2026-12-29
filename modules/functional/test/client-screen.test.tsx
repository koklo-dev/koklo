// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { matchPath } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import attention from "../src/ui/client/attention.ts";
import ClientSpecScreen from "../src/ui/client/client-spec-screen.tsx";
import ClientSpecSidebar from "../src/ui/client/client-spec-sidebar.tsx";
import { forgetClientSpecs } from "../src/ui/client/use-client-spec.ts";

let current: ModuleHost;
const openPanel = vi.fn();
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => ({ openApp: vi.fn(), openPanel, hasApp: () => false }),
}));

afterEach(() => {
  cleanup();
  forgetClientSpecs();
  openPanel.mockClear();
});

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const group = (id: string, title: string, state: string, features: number, validated = false) => ({
  id,
  title,
  description: `Ce que dit ${title}.`,
  state,
  validated: validated ? { at: "2027-02-08T10:00:00.000Z", by: "Marie Lefèvre", mine: true } : null,
  features: Array.from({ length: features }, (_, index) => ({
    title: `${title} ${index + 1}`,
    summary: `Résumé ${index + 1}`,
    criteria: Array.from({ length: index + 1 }, (__, at) => `Critère ${at + 1} de ${title}.`),
  })),
});

/** The boards' six groups, four validated, one to validate, one with a change asked (KO-508's state). */
function spec(overrides: Record<string, unknown> = {}) {
  return {
    version: "0.1.0",
    state: "with_client",
    submitted: { at: "2027-02-07T09:30:00.000Z", by: "Awa Diallo" },
    canValidate: true,
    groups: [
      group("prestations", "Prestations", "validated", 3, true),
      group("reservation", "Réservation d’un créneau", "validated", 12, true),
      group("paiement", "Paiement de l’acompte", "validated", 4, true),
      group("rappels", "Rappels", "change_requested", 3),
      group("agenda", "Agenda du salon", "to_validate", 4),
      group("connexion", "Connexion de l’équipe du salon", "validated", 2, true),
    ],
    ...overrides,
  };
}

function hostOf(read: () => unknown, calls: [string, unknown][] = []): ModuleHost {
  return {
    projectId: "p",
    call: (async (operation: string, input: unknown) => {
      calls.push([operation, input]);
      if (operation === "functional.clientSpec") {
        const value = read();
        if (value instanceof Error) throw value;
        return value;
      }
      return { version: "0.1.0", group: { id: "agenda", title: "Agenda du salon" } };
    }) as ModuleHost["call"],
    can: () => true,
    errorOf: () => undefined,
    proposalErrorText: () => undefined,
  } as unknown as ModuleHost;
}

const ROUTES = ["/functional/$group/$feature", "/functional/$group", "/functional"];

function Window({ at }: { at: string }) {
  const [path, setPath] = useState(at);
  const params = ROUTES.reduce<Record<string, string> | undefined>(
    (found, route) => found ?? matchPath(route, path),
    undefined,
  );
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <nav aria-label="Barre">
        <ClientSpecSidebar path={path} navigate={setPath} />
      </nav>
      <main>
        <ClientSpecScreen appKey="idea" path={path} params={params ?? {}} navigate={setPath} />
      </main>
    </FormatProvider>
  );
}

function open(read: () => unknown, at = "/functional", calls: [string, unknown][] = []) {
  current = hostOf(read, calls);
  render(<Window at={at} />);
  return userEvent.setup();
}

describe("Ce que fera votre site (board FinMarieValider)", () => {
  it("says how many groups, how many validated, who sent them when, and what is left", async () => {
    open(() => spec());
    await screen.findByRole("heading", { level: 1, name: "Ce que fera votre site" });
    expect(screen.getByText("6 groupes · 4 validés · envoyés par Awa le 7 févr.")).toBeDefined();
    expect(screen.getByText("Il reste un groupe à valider : Agenda du salon")).toBeDefined();
    const table = screen.getByRole("table", { name: "Les groupes" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/Prestations.*3 fonctionnalités.*Validé/),
      expect.stringMatching(/Réservation d’un créneau.*12 fonctionnalités.*Validé/),
      expect.stringMatching(/Paiement de l’acompte.*4 fonctionnalités.*Validé/),
      expect.stringMatching(/Rappels.*3 fonctionnalités.*Changement demandé/),
      expect.stringMatching(/Agenda du salon.*4 fonctionnalités.*À valider/),
      expect.stringMatching(/Connexion.*2 fonctionnalités.*Validé/),
    ]);
    expect(screen.getByText("1–6 sur 6")).toBeDefined();
    // The sidebar lists the groups with their state in a word.
    const sidebar = screen.getByRole("list", { name: "Ce que fera votre site" });
    expect(
      within(sidebar).getByRole("button", { name: /Agenda du salon.*à valider/ }),
    ).toBeDefined();
    expect(within(sidebar).getByRole("button", { name: /Rappels.*changement/ })).toBeDefined();
    expect((await axe.run(document.body)).violations).toEqual([]);
  });

  it("opens the group left with Continuer, and finds a group by a feature's words", async () => {
    const user = open(() => spec());
    await user.click(await screen.findByRole("button", { name: "Continuer" }));
    await screen.findByRole("heading", { level: 1, name: "Agenda du salon" });
    await user.click(screen.getByRole("button", { name: /^Retour à Ce que fera votre site/ }));
    await user.type(await screen.findByRole("searchbox"), "réservation d");
    const table = screen.getByRole("table", { name: "Les groupes" });
    expect(within(table).getAllByRole("row")).toHaveLength(2);
  });

  it("pages the groups by ten", async () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      group(`g${index}`, `Groupe ${index + 1}`, "to_validate", 1),
    );
    const user = open(() => spec({ groups: many }));
    await screen.findByText("1–10 sur 12");
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    await screen.findByText("11–12 sur 12");
  });

  it("says when every group is validated (signing comes in sprint 6)", async () => {
    const all = spec().groups.map((item) => ({ ...item, state: "validated" }));
    open(() => spec({ groups: all }));
    await screen.findByText("Vous avez validé les 6 groupes de la version.");
    expect(screen.queryByRole("button", { name: "Continuer" })).toBeNull();
  });

  it("shows loading, then the failure with a retry, then the list", async () => {
    let fail = true;
    const user = open(() => (fail ? new Error("down") : spec()));
    expect(screen.getByText("Chargement de ce que fera votre site…")).toBeDefined();
    await screen.findByText("Ce que fera votre site n’a pas pu être chargé.");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await screen.findByRole("heading", { level: 1, name: "Ce que fera votre site" });
  });

  it("says nothing waits while no version was handed to her", async () => {
    open(() => spec({ version: null, submitted: null, groups: [], canValidate: false }));
    await screen.findByText(/Rien à valider pour l’instant/);
    expect(screen.queryByRole("list", { name: "Ce que fera votre site" })).toBeNull();
  });
});

describe("a group (boards FinMarieValiderGroupe, FinMarieGroupeListe)", () => {
  it("lists its features with what to check, and validates it", async () => {
    let read = spec();
    const calls: [string, unknown][] = [];
    const user = open(() => read, "/functional/agenda", calls);
    await screen.findByRole("heading", { level: 1, name: "Agenda du salon" });
    const features = screen.getByRole("list", { name: "Les fonctionnalités du groupe" });
    expect(
      within(features)
        .getAllByRole("button")
        .map((item) => item.textContent),
    ).toEqual([
      "Agenda du salon 1Résumé 11 chose à vérifierchevron_right",
      "Agenda du salon 2Résumé 22 choses à vérifierchevron_right",
      "Agenda du salon 3Résumé 33 choses à vérifierchevron_right",
      "Agenda du salon 4Résumé 44 choses à vérifierchevron_right",
    ]);
    expect(screen.getByText("À valider")).toBeDefined();
    // The change request comes with KO-508: no button that would send nothing.
    expect(screen.queryByRole("button", { name: "Demander un changement" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Un mot pas clair/ }));
    expect(openPanel).toHaveBeenCalledWith("koklo");
    read = spec({
      groups: spec().groups.map((item) =>
        item.id === "agenda"
          ? {
              ...item,
              state: "validated",
              validated: { at: "2027-02-08T10:00:00.000Z", by: "Marie", mine: true },
            }
          : item,
      ),
    });
    await user.click(screen.getByRole("button", { name: "Valider ce groupe" }));
    await screen.findByText("Vous avez validé ce groupe le 8 févr.");
    expect(calls).toContainEqual(["functional.validateGroup", { projectId: "p", group: "agenda" }]);
    expect(screen.queryByRole("button", { name: "Valider ce groupe" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Un mot pas clair/ })).toBeNull();
    const sidebar = screen.getByRole("list", { name: "Ce que fera votre site" });
    expect(within(sidebar).getByRole("button", { name: /Agenda du salon.*validé/ })).toBeDefined();
  });

  it("says why a validation failed, and keeps the button", async () => {
    const calls: [string, unknown][] = [];
    current = hostOf(() => spec(), calls);
    current = {
      ...current,
      call: (async (operation: string, input: unknown) => {
        if (operation === "functional.validateGroup") throw new Error("down");
        return hostOf(() => spec()).call(operation, input);
      }) as ModuleHost["call"],
    };
    render(<Window at="/functional/agenda" />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Valider ce groupe" }));
    await screen.findByText("La validation n’a pas abouti. Réessayez.");
    expect(screen.getByRole("button", { name: "Valider ce groupe" })).toBeDefined();
  });

  it("lets a Viewer read, with no button to validate", async () => {
    open(() => spec({ canValidate: false }), "/functional/agenda");
    await screen.findByRole("heading", { level: 1, name: "Agenda du salon" });
    expect(screen.queryByRole("button", { name: "Valider ce groupe" })).toBeNull();
    expect(screen.getByRole("button", { name: /Un mot pas clair/ })).toBeDefined();
  });

  it("says a group the version does not hold is not there", async () => {
    open(() => spec(), "/functional/ailleurs");
    await screen.findByText("Ce groupe n’est pas dans la version que vous validez.");
  });
});

describe("a feature (board FinMarieFonctionnalite)", () => {
  it("says where it stands, numbers what must work from 1, and moves with the arrows and j and k", async () => {
    const user = open(() => spec(), "/functional/paiement/2");
    await screen.findByRole("heading", { level: 1, name: "Paiement de l’acompte 2" });
    expect(screen.getByText("2 sur 4 dans Paiement de l’acompte")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Ce qui doit marcher" })).toBeDefined();
    const criteria = screen.getByRole("list", { name: "Ce qui doit marcher, dans l’ordre" });
    expect(
      within(criteria)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["1Critère 1 de Paiement de l’acompte.", "2Critère 2 de Paiement de l’acompte."]);
    expect(document.body.textContent).not.toMatch(/\bF-\d|\bC\d\b/);
    await user.click(screen.getByRole("button", { name: "Fonctionnalité suivante" }));
    await screen.findByText("3 sur 4 dans Paiement de l’acompte");
    await user.keyboard("k");
    await screen.findByText("2 sur 4 dans Paiement de l’acompte");
    await user.keyboard("kk");
    await screen.findByText("1 sur 4 dans Paiement de l’acompte");
    expect(
      screen.getByRole("button", { name: "Fonctionnalité précédente" }).hasAttribute("disabled"),
    ).toBe(true);
    await user.click(screen.getByRole("button", { name: "Retour à Paiement de l’acompte" }));
    await screen.findByRole("heading", { level: 1, name: "Paiement de l’acompte" });
    expect((await axe.run(document.body)).violations).toEqual([]);
  });
});

describe("what waits for her on her desktop (KO-507)", () => {
  it("names the version and how many groups she validated, until all are", () => {
    expect(attention(spec(), "fr-FR")).toEqual([
      {
        id: "functional-validate",
        path: "/functional",
        title: "Valider la version 0.1.0",
        detail: "4 validés sur 6",
        icon: "checklist",
        action: "Valider",
      },
    ]);
    const all = spec().groups.map((item) => ({ ...item, state: "validated" }));
    expect(attention(spec({ groups: all }), "fr-FR")).toEqual([]);
    expect(attention(spec({ canValidate: false }), "fr-FR")).toEqual([]);
    expect(attention(spec({ version: null }), "fr-FR")).toEqual([]);
    expect(attention(spec(), "en-US")[0]?.title).toBe("Validate version 0.1.0");
  });
});
