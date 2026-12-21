// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import type { ProposalDialogLabels } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import IdeaScreen from "../src/ui/app/idea-screen.tsx";

// The host is the app's: the window reads it with `useModuleHost`, which the test answers with its own.
let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
}));

afterEach(cleanup);

// jsdom lacks the layout APIs the dialog's primitives reach for.
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

const labels: ProposalDialogLabels = {
  title: "Proposer avec Koklo",
  subtitle: "Koklo propose, vous décidez",
  close: "Fermer",
  depth: "Profondeur",
  essential: "L’essentiel",
  complete: "Complet",
  request: "Ce que vous attendez",
  sources: "Sources",
  run: "Proposer",
  running: "Koklo réfléchit…",
  goFurther: "Aller plus loin",
  kind: "Page proposée",
  note: "Rien ne change sans votre accord",
  dismiss: "Ignorer",
  edit: "Modifier",
  accept: "Accepter",
  why: "Pourquoi Koklo le propose",
  acceptAll: (count) => `Accepter les ${count}`,
  editTitle: "Titre",
  editBody: "Texte",
  accepted: "Acceptée",
  dismissedHeading: "Ignorées",
  restore: "Rétablir",
  questions: "Questions",
  leftOut: "Laissé de côté",
  overLimit: "Au-delà de la limite",
  runFailed: "Koklo n’a pas pu proposer.",
  acceptFailed: "Pas enregistré.",
  proposals: "Propositions",
  cancelEdit: "Annuler",
  nothing: "Rien à proposer.",
};

const page = (id: string, contentMd = "", version: number | null = null) => ({
  id,
  required: id === "besoin",
  status: contentMd ? "draft" : "empty",
  contentMd,
  dismissed: false,
  version,
});

function host(need: string) {
  const calls: [string, Record<string, unknown>][] = [];
  const call = vi.fn(async (operation: string, input: unknown) => {
    calls.push([operation, input as Record<string, unknown>]);
    if (operation === "idea.get") {
      return {
        pages: [
          page("besoin", need, 1),
          page("pour-qui"),
          page("objectifs"),
          page("perimetre"),
          page("concurrence"),
        ],
        canWrite: true,
        canPublish: true,
        published: null,
      };
    }
    if (operation === "idea.comments") {
      return { comments: [], agency: "Atelier Lumière", canComment: false, canReply: true };
    }
    if (operation === "idea.propose") {
      return {
        status: "proposal",
        message: null,
        depth: "essential",
        items: [
          {
            id: "1",
            key: "pour-qui",
            title: "Pour qui",
            body: "Les clientes du salon.",
            why: "Le besoin parle de clientes.",
            accept: {
              operation: "idea.updatePage",
              input: {
                projectId: "p1",
                page: "pour-qui",
                contentMd: "Les clientes du salon.",
                baseVersion: null,
                proposedByKoklo: true,
              },
            },
          },
        ],
        questions: [],
        leftOut: [],
        notices: [],
      };
    }
    if (operation === "idea.updatePage") return { changed: true, page: page("pour-qui") };
    return { changed: true, page: page("pour-qui") };
  });
  const value: ModuleHost = {
    projectId: "p1",
    call: call as ModuleHost["call"],
    can: () => true,
    errorOf: () => undefined,
    proposalLabels: labels,
    proposalErrorText: () => undefined,
  };
  return { value, calls };
}

function open(need: string) {
  const { value, calls } = host(need);
  current = value;
  render(<IdeaScreen appKey="idea" path="/" params={{}} navigate={() => undefined} />);
  return { calls, user: userEvent.setup() };
}

describe("Propose with Koklo in the Idea window", () => {
  it("is disabled while the need is empty, with the reason beside it", async () => {
    open("");
    const button = await screen.findByRole("button", { name: "Propose with Koklo" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByText("Describe the need first").length).toBeGreaterThan(0);
  });

  it("opens the shared dialog from the need page, runs idea.propose, and keeps a card with its own call", async () => {
    const { calls, user } = open("Un portail de réservation.");
    await user.click(await screen.findByRole("button", { name: "Propose with Koklo" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Proposer" }));
    expect(await within(dialog).findByText("Les clientes du salon.")).toBeTruthy();
    expect(within(dialog).getByText("Le besoin parle de clientes.")).toBeTruthy();
    // The screen sends the project and what the person asked; the limits are the server's.
    expect(calls.find(([operation]) => operation === "idea.propose")?.[1]).toMatchObject({
      projectId: "p1",
      depth: "essential",
    });
    await user.click(within(dialog).getByRole("button", { name: "Accepter" }));
    expect(calls.find(([operation]) => operation === "idea.updatePage")?.[1]).toEqual({
      projectId: "p1",
      page: "pour-qui",
      contentMd: "Les clientes du salon.",
      baseVersion: null,
      proposedByKoklo: true,
    });
  });

  it("sets the page aside when a card is dismissed, and brings it back when restored", async () => {
    const { calls, user } = open("Un portail de réservation.");
    await user.click(await screen.findByRole("button", { name: "Propose with Koklo" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Proposer" }));
    await user.click(await within(dialog).findByRole("button", { name: "Ignorer" }));
    expect(calls.find(([operation]) => operation === "idea.dismissPage")?.[1]).toEqual({
      projectId: "p1",
      page: "pour-qui",
    });
    await user.click(within(dialog).getByRole("button", { name: "Rétablir" }));
    expect(calls.find(([operation]) => operation === "idea.restorePage")?.[1]).toEqual({
      projectId: "p1",
      page: "pour-qui",
    });
  });
});
