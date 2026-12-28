// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { matchPath } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import FunctionalScreen from "../src/ui/app/functional-screen.tsx";
import { world } from "./world.ts";

/** KO-407: the Functional window of a version the spec is frozen for, or set aside from. */
let current: ModuleHost;
const openApp = vi.fn();
const subtitle = vi.fn();
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => ({ openApp, openPanel: vi.fn() }),
  useWindowSubtitle: (text: string | undefined) => subtitle(text),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

function Window({ at = "/" }: { at?: string }) {
  const [path, setPath] = useState(at);
  const params = matchPath("/group/$group", path) ?? matchPath("/feature/$feature", path) ?? {};
  return (
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <FunctionalScreen appKey="functional" path={path} params={params} navigate={setPath} />
    </FormatProvider>
  );
}

type State = "open" | "frozen" | "dismissed";

/**
 * The module's operations over memory, and a stand-in for the framing's (tested over Postgres in `apps/api`), which
 * changes what the versions say of the Functional spec.
 */
async function framed(options: { state?: State; canManage?: boolean; features?: number } = {}) {
  const versions = [
    {
      number: "0.1.0",
      current: true,
      signed: false,
      deliverables: {} as Record<string, "frozen" | "dismissed">,
    },
    { number: "0.2.0", current: false, signed: false, deliverables: {} },
  ];
  const w = world({ versions });
  if (options.features !== 0) {
    await w.run("createGroup", { title: "Rappels" });
    for (let index = 0; index < (options.features ?? 2); index += 1) {
      await w.run("createFeature", {
        group: "rappels",
        title: `Rappel ${index + 1}`,
        criteria: ["Un."],
      });
    }
  }
  const set = (state: State) => {
    versions[0]!.deliverables = state === "open" ? {} : { functional: state };
  };
  set(options.state ?? "open");
  let reason: string | null = "le site reste simple.";
  const framing: [string, unknown][] = [];
  let refusal: string | undefined;
  const changed = vi.fn();
  const base = w.host.call.bind(w.host);
  current = {
    ...w.host,
    changed,
    proposalErrorText: (error: unknown) => (error as { said?: string }).said,
    call: (async (id: string, input: { reason?: string }) => {
      if (!id.startsWith("framing.")) return base(id, input);
      framing.push([id, input]);
      if (id === "framing.overview") {
        const state = versions[0]!.deliverables.functional;
        return {
          deliverables: [
            {
              id: "functional",
              ...(state
                ? { changed: { by: "Awa Diallo", at: "2027-02-04T10:00:00Z", reason } }
                : {}),
            },
          ],
          canManage: options.canManage !== false,
          client: "Marie",
          functional: state === "frozen" ? { features: 28, criteria: 72 } : null,
        };
      }
      if (refusal) throw Object.assign(new Error("refused"), { said: refusal });
      if (id === "framing.dismiss") reason = input.reason ?? null;
      set(id === "framing.freeze" ? "frozen" : id === "framing.dismiss" ? "dismissed" : "open");
      return {};
    }) as ModuleHost["call"],
  };
  const refuse = (text: string) => {
    refusal = text;
  };
  return { w, framing, changed, refuse, user: userEvent.setup() };
}

const changes = (framing: [string, unknown][]) =>
  framing.map(([id]) => id).filter((id) => id !== "framing.overview");

describe("freezing the Functional spec (board FinCadrageFige)", () => {
  it("offers it once everything is reviewed, and shows the frozen banner", async () => {
    const { framing, changed, user } = await framed();
    render(<Window />);
    await screen.findByText("Tout est relu");
    await user.click(screen.getByRole("button", { name: "Figer pour v0.1.0" }));
    expect(changes(framing)).toEqual(["framing.freeze"]);
    expect(changed).toHaveBeenCalled();
    await screen.findByRole("heading", { name: "Le Fonctionnel est figé pour v0.1.0" });
    expect(
      screen.getByText(
        "Figé le 4 févr. par Awa : 28 fonctionnalités et 72 critères relus par l’équipe. C’est le seul livrable exigé pour soumettre v0.1.0 à Marie. Une modification passera par une nouvelle proposition dans Relecture.",
      ),
    ).toBeDefined();
    expect(screen.getByText("Figée")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Ajouter un groupe" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Figer/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Voir le cadrage" }));
    expect(openApp).toHaveBeenCalledWith("framing");
  });

  it("says why it is refused while features are to review", async () => {
    const { w, refuse, user } = await framed();
    for (const item of w.store.values()) {
      if (item.kind === "functional.feature") item.data.toReview = true;
    }
    refuse("2 fonctionnalités restent à relire");
    render(<Window />);
    await user.click(await screen.findByRole("button", { name: "Figer pour v0.1.0" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "2 fonctionnalités restent à relire",
    );
    expect(screen.queryByText("Tout est relu")).toBeNull();
  });

  it("offers nothing to who may not freeze, and nothing while nothing is written", async () => {
    await framed({ canManage: false });
    render(<Window />);
    await screen.findByRole("heading", { name: "Groupes fonctionnels" });
    expect(screen.queryByRole("button", { name: /^Figer/ })).toBeNull();
  });

  it("reopens after a confirmation", async () => {
    const { framing, user } = await framed({ state: "frozen" });
    render(<Window />);
    await user.click(await screen.findByRole("button", { name: "Rouvrir" }));
    expect(screen.getByText("Rouvrir le Fonctionnel pour v0.1.0 ?")).toBeDefined();
    expect(changes(framing)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Rouvrir" }));
    expect(changes(framing)).toEqual(["framing.reopen"]);
    await screen.findByRole("button", { name: "Ajouter un groupe" });
  });

  it("removes every edit control from a group and a feature", async () => {
    await framed({ state: "frozen" });
    render(<Window at="/group/rappels" />);
    await screen.findByRole("heading", { name: "Rappels" });
    expect(screen.queryByRole("textbox", { name: "Nom du groupe" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Ajouter|Supprimer/ })).toBeNull();
    cleanup();
    render(<Window at="/feature/F-001" />);
    await screen.findByRole("heading", { name: "Rappel 1" });
    expect(screen.getByText("Figée pour v0.1.0")).toBeDefined();
    expect(
      screen.getByText("Le Fonctionnel est figé pour v0.1.0 : rouvrez-le pour la modifier."),
    ).toBeDefined();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ajouter|Supprimer|Monter/ })).toBeNull();
  });

  it("is accessible", async () => {
    await framed({ state: "frozen" });
    const { container } = render(<Window />);
    await screen.findByRole("heading", { name: "Le Fonctionnel est figé pour v0.1.0" });
    expect(
      (await axe.run(container, { rules: { region: { enabled: false } } })).violations,
    ).toEqual([]);
  });
});

describe("Not for this version (board FinCadrageEcarte)", () => {
  it("asks why on the empty spec, then says who set it aside and brings it back", async () => {
    const { framing, user } = await framed({ features: 0 });
    render(<Window />);
    await user.click(await screen.findByRole("button", { name: "Pas pour cette version" }));
    const confirm = screen.getByRole("button", { name: "Écarter" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(screen.getByLabelText("Pourquoi, en quelques mots"), "un seul serveur.");
    await user.click(confirm);
    expect(framing.find(([id]) => id === "framing.dismiss")?.[1]).toMatchObject({
      deliverable: "functional",
      reason: "un seul serveur.",
    });
    await screen.findByRole("heading", { name: "Pas dans v0.1.0" });
    expect(subtitle).toHaveBeenCalledWith("Pas dans v0.1.0");
    expect(
      screen.getByText(
        "Écartée le 4 févr. par Awa : un seul serveur. Koklo ne la propose pas pour cette version, et elle ne part pas chez Marie.",
      ),
    ).toBeDefined();
    expect(screen.getByText("Elle pourra revenir dans une version suivante.")).toBeDefined();
    expect(screen.getByText(/^Elle aurait décrit :/)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Rétablir" }));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Pas dans v0.1.0" })).toBeNull(),
    );
  });
});
