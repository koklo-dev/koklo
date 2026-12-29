// @vitest-environment jsdom
import { type ModuleHost, matchPath } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import FunctionalScreen from "../src/ui/app/functional-screen.tsx";
import { PROJECT, world } from "./world.ts";

let current: ModuleHost;
const openApp = vi.fn();
const openPanel = vi.fn();
/** Whether the desktop holds the Review app (the `review` module on, KO-504). */
let reviewApp = false;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => ({ openApp, openPanel, hasApp: (key: string) => reviewApp && key === "review" }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  reviewApp = false;
});

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView ??= () => {};

function Window({ at }: { at: string }) {
  const [path, setPath] = useState(at);
  const params = matchPath("/group/$group", path) ?? matchPath("/feature/$feature", path) ?? {};
  return (
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <FunctionalScreen appKey="functional" path={path} params={params} navigate={setPath} />
    </FormatProvider>
  );
}

function open(w: ReturnType<typeof world>, at = "/") {
  current = w.host;
  const view = render(<Window at={at} />);
  return { user: userEvent.setup(), view };
}

const proposals = (w: ReturnType<typeof world>) =>
  w.calls.filter(([id]) => id === "functional.propose").map(([, input]) => input);

const RUN = "2b0b5c55-8f4e-4c0a-9d61-0b6d2a1f7c33";

const run = (values: Record<string, unknown>) => ({
  updatedAt: new Date(),
  id: RUN,
  projectId: PROJECT,
  userId: "awa",
  mode: "essential",
  status: "writing",
  ideaVersion: 1,
  groups: ["Prestations", "Réservation", "Rappels"].map((title, index) => ({
    title,
    description: `${title}.`,
    groupId: null,
    features: index === 0 ? 3 : 0,
    criteria: 0,
    written: index === 0,
  })),
  questions: null,
  errorKey: null,
  conversationId: null,
  ...values,
});

async function proposed() {
  const w = world();
  await w.run("createGroup", { title: "Rappels" });
  await w.ctx.spec.write({
    op: "create",
    kind: "functional.feature",
    data: {
      id: "F-001",
      group: "rappels",
      title: "Recevoir un rappel",
      summary: "",
      description: "",
      criteria: [{ id: "C1", text: "La veille." }],
      proposedBy: "koklo",
      toReview: true,
    },
  });
  return w;
}

const violations = async (container: Element) =>
  (await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations.map(
    (violation) => violation.id,
  );

describe("asking Koklo (board FinCadrageProposer)", () => {
  it("announces the sizes and the idea read, and launches what was chosen with the guidance", async () => {
    const w = world();
    const { user } = open(w);
    await user.click(await screen.findByRole("button", { name: "Proposer avec Koklo" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("≈ 30 fonctionnalités en 6 groupes")).toBeTruthy();
    expect(within(dialog).getByText("≈ 80 fonctionnalités")).toBeTruthy();
    expect(within(dialog).getByText("Koklo lit l’idée publiée, version 1")).toBeTruthy();
    expect(
      (within(dialog).getByRole("radio", { name: "L’essentiel" }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(await violations(dialog)).toEqual([]);

    await user.click(within(dialog).getByRole("radio", { name: "Le cahier complet" }));
    await user.type(within(dialog).getByRole("textbox"), "Fermé le lundi.");
    await user.click(within(dialog).getByRole("button", { name: "Lancer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(proposals(w)).toEqual([
      { projectId: PROJECT, mode: "complete", instruction: "Fermé le lundi." },
    ]);
  });

  it("says Koklo needs the published idea, and leaves writing by hand", async () => {
    const w = world({ published: null });
    const { user } = open(w);
    await user.click(await screen.findByRole("button", { name: "Proposer avec Koklo" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/a besoin de l’idée publiée/)).toBeTruthy();
    expect(
      (within(dialog).getByRole("button", { name: "Lancer" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await user.click(within(dialog).getByRole("button", { name: "Ouvrir l’idée" }));
    expect(openApp).toHaveBeenCalledWith("idea");
    await user.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(await screen.findByRole("button", { name: "Écrire moi-même" })).toBeTruthy();
  });

  it("offers to add an AI key when none is usable", async () => {
    const w = world();
    const call = w.host.call;
    w.host.call = (async (id: string, input: unknown) => {
      if (id === "functional.propose") {
        throw Object.assign(new Error("no key"), {
          messageKey: "kit.error.agentUnavailable",
          said: "Koklo n’est pas configuré.",
        });
      }
      return call(id, input);
    }) as ModuleHost["call"];
    const { user } = open(w);
    await user.click(await screen.findByRole("button", { name: "Proposer avec Koklo" }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText("Koklo lit l’idée publiée, version 1");
    await user.click(within(dialog).getByRole("button", { name: "Lancer" }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("pas configuré");
    await user.click(within(dialog).getByRole("button", { name: "Ajouter une clé d’IA" }));
    expect(openApp).toHaveBeenCalledWith("settings");
  });
});

describe("Koklo writing (board FinCadrageEcriture)", () => {
  it("shows the groups as they come, and stops on Arrêter", async () => {
    const w = world();
    w.rows.push(run({}));
    const { user, view } = open(w);
    expect((await screen.findAllByText("Koklo écrit l’essentiel · 1 groupes sur 3")).length).toBe(
      2,
    );
    expect(screen.getByText("3 fonctionnalités")).toBeTruthy();
    expect(
      screen.getByText("Vous pouvez fermer la fenêtre : Koklo vous prévient quand c’est prêt."),
    ).toBeTruthy();
    expect(await violations(view.container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Arrêter" }));
    await waitFor(() => expect(w.rows[0]?.status).toBe("stopped"));
    expect(await screen.findByRole("button", { name: "Proposer avec Koklo" })).toBeTruthy();
  });

  it("reads again while it writes, then shows Koklo's message", async () => {
    const w = world();
    w.rows.push(run({}));
    open(w);
    await screen.findByRole("button", { name: "Arrêter" });
    Object.assign(w.rows[0] as object, { status: "done", conversationId: "talk" });
    act(() => void window.dispatchEvent(new Event("koklo:functional-proposal")));
    await waitFor(() => expect(openPanel).toHaveBeenCalledWith("koklo"));
    expect(w.calls).toContainEqual(["showConversation", { id: "talk" }]);
  });

  it("keeps the written groups after a failure, and tries again", async () => {
    const w = world();
    w.rows.push(run({ status: "failed", errorKey: "functional.run.errorCap" }));
    await w.run("createGroup", { title: "Prestations" });
    const { user } = open(w);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Le budget d’IA du mois est atteint.");
    expect(alert.textContent).toContain("Les groupes déjà écrits restent.");
    await user.click(within(alert).getByRole("button", { name: "Réessayer" }));
    await waitFor(() =>
      expect(proposals(w)).toEqual([{ projectId: PROJECT, mode: "resume", runId: RUN }]),
    );
  });
});

describe("what Koklo proposed", () => {
  it("is announced over the groups (board FinCadrageEssentiel)", async () => {
    const w = await proposed();
    open(w);
    expect(await screen.findByText("1 proposition de Koklo à relire")).toBeTruthy();
    expect(screen.getByText("À relire")).toBeTruthy();
    expect(screen.getByText(/proposés par Koklo/)).toBeTruthy();
  });

  it("is kept from its sheet where there is no Review app, and becomes written", async () => {
    const w = await proposed();
    const { user, view } = open(w, "/feature/F-001");
    expect(await screen.findByText("À relire · proposée par Koklo")).toBeTruthy();
    expect(await violations(view.container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Garder" }));
    expect(await screen.findByText("Écrite")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Écarter" })).toBeNull();
    expect((await w.run("list")).toReview).toBe(0);
  });

  it("is removed when set aside where there is no Review app", async () => {
    const w = await proposed();
    const { user } = open(w, "/feature/F-001");
    await user.click(await screen.findByRole("button", { name: "Écarter" }));
    await waitFor(async () => expect((await w.run("list")).total).toBe(0));
  });
});

describe("handing the review over to the Review app (KO-504)", () => {
  it("offers to open the Review on the Functional page", async () => {
    reviewApp = true;
    const w = await proposed();
    const { user, view } = open(w);
    expect(await screen.findByText("1 proposition de Koklo à relire")).toBeTruthy();
    expect(await violations(view.container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Ouvrir la Relecture" }));
    expect(openApp).toHaveBeenCalledWith("review", "/deliverable/functional");
  });

  it("offers nothing to open where there is no Review app", async () => {
    const w = await proposed();
    open(w);
    expect(await screen.findByText("1 proposition de Koklo à relire")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ouvrir la Relecture" })).toBeNull();
  });

  it("links a proposal's sheet to its page in the Review, without Garder or Écarter", async () => {
    reviewApp = true;
    const w = await proposed();
    const { user } = open(w, "/feature/F-001");
    await user.click(await screen.findByRole("button", { name: "Relire dans la Relecture" }));
    expect(openApp).toHaveBeenCalledWith("review", "/deliverable/functional/proposal/F-001");
    expect(screen.queryByRole("button", { name: "Garder" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Écarter" })).toBeNull();
  });

  it("says Relue for a group whose proposals are all reviewed, and nothing to review", async () => {
    reviewApp = true;
    const w = await proposed();
    await w.run("acceptProposed", { proposal: "F-001", baseVersion: 1 });
    open(w);
    expect(await screen.findByText("Relue")).toBeTruthy();
    expect(screen.queryByText(/à relire/)).toBeNull();
  });
});
