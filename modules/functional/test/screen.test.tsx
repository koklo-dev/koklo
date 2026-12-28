// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { matchPath } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import FunctionalScreen from "../src/ui/app/functional-screen.tsx";
import { world } from "./world.ts";

// The host is the app's: the window reads it with `useModuleHost`, which the test answers with its own.
let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  // The shell's conflict list reads the shell's catalog, which only <Shell> provides: a stand-in with the two choices.
  ConflictList: (props: {
    labels: { keepOurs: string; keepTheirs: string };
    onResolve(id: string, choice: "ours" | "theirs"): void;
  }) => (
    <>
      <button type="button" onClick={() => props.onResolve("", "ours")}>
        {props.labels.keepOurs}
      </button>
      <button type="button" onClick={() => props.onResolve("", "theirs")}>
        {props.labels.keepTheirs}
      </button>
    </>
  ),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

/** The window as the shell hosts it: the path is state, the params come from the module's routes. */
function Window({ at = "/" }: { at?: string }) {
  const [path, setPath] = useState(at);
  const params = matchPath("/group/$group", path) ?? matchPath("/feature/$feature", path) ?? {};
  return (
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <FunctionalScreen appKey="functional" path={path} params={params} navigate={setPath} />
    </FormatProvider>
  );
}

function open(w: ReturnType<typeof world>, at?: string) {
  current = w.host;
  const view = render(<Window {...(at ? { at } : {})} />);
  return { user: userEvent.setup(), view };
}

async function seeded(options: Parameters<typeof world>[0] = {}) {
  const w = world({
    ...options,
    permissions: ["functional.read", "functional.write", "team.members"],
  });
  await w.run("createGroup", { title: "Paiement de l’acompte", description: "L’acompte de 10 €." });
  await w.run("createGroup", { title: "Rappels" });
  await w.run("createFeature", {
    group: "paiement-de-l-acompte",
    title: "Payer un acompte",
    summary: "Elle paie 10 € en réservant.",
    criteria: ["Le montant s’affiche.", "Un reçu part.", "Le créneau est libéré."],
  });
  return w;
}

const groups = () => screen.getByRole("list", { name: "Groupes fonctionnels" });

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("an empty Functional spec (board FinCadrageVide)", () => {
  it("offers to write by hand, and creating a group puts it in the left bar with 0", async () => {
    const { user, view } = open(world());
    expect(screen.getByText("Chargement du Fonctionnel…")).toBeDefined();
    await screen.findByRole("heading", { name: "Ce que fera le site" });
    await screen.findByText(/Koklo lit l’idée publiée \(version 1\)/);
    expect(
      screen.getByRole("button", { name: /Proposer avec Koklo/ }).hasAttribute("disabled"),
    ).toBe(true);
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: "Écrire moi-même" }));
    await user.type(screen.getByLabelText("Titre"), "Prestations");
    await user.click(screen.getByRole("button", { name: "Créer" }));
    await waitFor(() =>
      expect(within(groups()).getByRole("button").textContent).toBe("Prestations0"),
    );
    expect(await screen.findByRole("textbox", { name: "Nom du groupe" })).toBeDefined();
  });

  it("keeps the dialog and what was typed when the group is not created", async () => {
    const w = world({ published: null });
    w.failing.add("functional.createGroup");
    const { user } = open(w);
    await user.click(await screen.findByRole("button", { name: "Écrire moi-même" }));
    expect(screen.queryByText(/Koklo lit l’idée/)).toBeNull();
    await user.type(screen.getByLabelText("Titre"), "Prestations");
    await user.click(screen.getByRole("button", { name: "Créer" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Cela n’a pas été enregistré.");
    expect((screen.getByLabelText("Titre") as HTMLInputElement).value).toBe("Prestations");
  });

  it("says it could not load, and loads on retry", async () => {
    const w = world();
    w.failing.add("functional.list");
    const { user } = open(w);
    await screen.findByText("Le Fonctionnel n’a pas pu être chargé.");
    w.failing.clear();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await screen.findByRole("heading", { name: "Ce que fera le site" });
  });
});

describe("the groups table and a group (KO-403)", () => {
  it("counts features and criteria, and adds a feature", async () => {
    const { user, view } = open(await seeded());
    await screen.findByText("2 groupes · 1 fonctionnalité · 3 critères");
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: /^Paiement de l’acompte\s*L’acompte/ }));
    await screen.findByRole("textbox", { name: "Nom du groupe" });
    await user.click(screen.getByRole("button", { name: "Ajouter une fonctionnalité" }));
    await user.type(screen.getByLabelText("Titre"), "Être remboursée");
    await user.click(screen.getByRole("button", { name: "Créer" }));
    await screen.findByDisplayValue("Être remboursée");
    expect(screen.getByText("F-002")).toBeDefined();
  });

  it("leaves a feature planned for v0.2.0 out of v0.1.0", async () => {
    const w = await seeded();
    await w.run("updateFeature", { feature: "F-001", baseVersion: 1, plannedFor: "0.2.0" });
    const { user } = open(w, "/group/paiement-de-l-acompte");
    await screen.findByText("Aucune fonctionnalité pour cette version.");
    expect(within(groups()).getAllByRole("button")[0]?.textContent).toBe("Paiement de l’acompte0");
    await user.click(screen.getByRole("radio", { name: "v0.2.0" }));
    expect(screen.getByText("Payer un acompte")).toBeDefined();
    await user.click(screen.getByRole("radio", { name: "Toutes" }));
    expect(screen.getByText("Payer un acompte")).toBeDefined();
  });

  it("deletes a group after a confirmation", async () => {
    const w = await seeded();
    const { user } = open(w, "/group/paiement-de-l-acompte");
    await user.click(await screen.findByRole("button", { name: "Supprimer le groupe" }));
    expect(
      screen.getByText("Sa fonctionnalité et ses critères sont supprimés avec lui."),
    ).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Supprimer" }));
    await screen.findByText("1 groupe · 0 fonctionnalité · 0 critère");
  });
});

describe("a feature's sheet (board FinCadrageFonctionnalite)", () => {
  it("adds a fourth criterion as C4, saved as typed, and the group counts it", async () => {
    const w = await seeded();
    const { user, view } = open(w, "/feature/F-001");
    await screen.findByDisplayValue("Payer un acompte");
    await a11y(view.container);
    expect(screen.getByText("Ajoutée en v0.1.0")).toBeDefined();
    expect(screen.getByText("Arrivent avec le Design")).toBeDefined();
    expect(screen.getByText("Arrivent avec la Qualité")).toBeDefined();
    expect(screen.getByText("Modifiable tant que v0.1.0 n’est pas signée.")).toBeDefined();
    await user.type(screen.getByRole("textbox", { name: "Ajouter un critère" }), "Un SMS.{Enter}");
    expect(screen.getByRole("textbox", { name: "Critère C4" })).toBeDefined();
    expect(screen.getByRole("status").textContent).toContain("Enregistr");
    await screen.findByText("Enregistré", {}, { timeout: 3000 });
    const spec = await w.run("list");
    expect(spec.groups[0].criteriaCount).toBe(4);
  });

  it("edits, reorders and removes criteria", async () => {
    const w = await seeded();
    const { user } = open(w, "/feature/F-001");
    await user.type(await screen.findByRole("textbox", { name: "Critère C1" }), " Toujours.");
    await user.click(screen.getByRole("button", { name: "Monter le critère C2" }));
    await user.click(screen.getByRole("button", { name: "Supprimer le critère C3" }));
    await waitFor(
      async () => {
        const out = await w.run("get", { feature: "F-001" });
        expect(out.feature.criteria).toEqual([
          { id: "C2", text: "Un reçu part." },
          { id: "C1", text: "Le montant s’affiche. Toujours." },
        ]);
      },
      { timeout: 3000 },
    );
  });

  it("says a save that failed, and saves on retry", async () => {
    const w = await seeded();
    const { user } = open(w, "/feature/F-001");
    const title = await screen.findByDisplayValue("Payer un acompte");
    w.failing.add("functional.updateFeature");
    await user.type(title, " en ligne");
    await screen.findByText("Pas enregistré.", {}, { timeout: 3000 });
    w.failing.clear();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await screen.findByText("Enregistré");
    expect((await w.run("get", { feature: "F-001" })).feature.title).toBe(
      "Payer un acompte en ligne",
    );
  });

  it("asks which version to keep when someone saved first", async () => {
    const w = await seeded();
    const { user } = open(w, "/feature/F-001");
    const title = await screen.findByDisplayValue("Payer un acompte");
    await w.run("updateFeature", { feature: "F-001", baseVersion: 1, title: "La leur" });
    await user.type(title, " !");
    await screen.findByRole("region", { name: "Deux versions" }, { timeout: 3000 });
    await user.click(screen.getByRole("button", { name: "Garder la sienne" }));
    await screen.findByDisplayValue("La leur");
  });

  it("changes Prévu pour, moves the feature, then deletes it", async () => {
    const w = await seeded();
    const { user } = open(w, "/feature/F-001");
    await user.selectOptions(await screen.findByLabelText("Prévu pour"), "0.2.0");
    await screen.findByText("Modifiable tant que v0.2.0 n’est pas signée.");
    await user.selectOptions(screen.getByLabelText("Groupe"), "rappels");
    await waitFor(async () =>
      expect((await w.run("get", { feature: "F-001" })).feature.group).toBe("rappels"),
    );
    await user.click(screen.getByRole("button", { name: "Supprimer la fonctionnalité" }));
    await user.click(screen.getByRole("button", { name: "Supprimer" }));
    await waitFor(async () => expect((await w.run("list")).features).toEqual([]));
    await screen.findByRole("textbox", { name: "Nom du groupe" });
  });

  it("shows where it comes from when known", async () => {
    const w = await seeded();
    const stored = w.store.get("functional.feature/F-001")!;
    stored.data = { ...stored.data, source: { page: "besoin", version: 1 } };
    open(w, "/feature/F-001");
    await screen.findByText("Idée › Le besoin · version 1");
  });

  it("is read without any edit control by someone who cannot write", async () => {
    const w = await seeded();
    const reader = world({ permissions: ["functional.read", "team.members"] });
    for (const [key, value] of w.store) reader.store.set(key, value);
    const { view } = open(reader, "/feature/F-001");
    await screen.findByRole("heading", { name: "Payer un acompte" });
    await a11y(view.container);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    // Only the way back and the left bar.
    const names = screen
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names).toEqual(["Paiement de l’acompte1", "Rappels0", "Retour au groupe"]);
    cleanup();
    open(reader, "/group/paiement-de-l-acompte");
    await screen.findByRole("heading", { name: "Paiement de l’acompte" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ajouter|Supprimer/ })).toBeNull();
    cleanup();
    open(world({ permissions: ["functional.read", "team.members"] }));
    await screen.findByText("Rien n’est encore écrit.");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
