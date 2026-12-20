import type { ProposalCard, ProposalOutput } from "@koklo/kit";
import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, type Mock, vi } from "vitest";
import {
  editedAccept,
  ProposalDialog,
  type ProposalDialogLabels,
  type ProposalDialogProps,
} from "./proposal-dialog.tsx";

const labels: ProposalDialogLabels = {
  title: "Proposer avec Koklo",
  subtitle: "Koklo propose, vous décidez",
  close: "Fermer",
  depth: "Profondeur",
  essential: "L’essentiel",
  complete: "Complet",
  request: "Ce que vous attendez",
  sources: "Sources (facultatif)",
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
  questions: "Ce que Koklo aimerait savoir",
  leftOut: "Ce que Koklo a laissé de côté",
  overLimit: "Au-delà de la limite de cette profondeur",
  failed: "Koklo n’a pas pu proposer. Réessayez.",
  nothing: "Rien à proposer.",
};

const card = (id: string, title: string): ProposalCard => ({
  id,
  title,
  body: `Texte ${title}`,
  why: `Raison ${title}`,
  accept: { operation: "idea.updatePage", input: { page: title, text: `Texte ${title}` } },
});

const answer = (overrides: Partial<ProposalOutput> = {}): ProposalOutput => ({
  status: "proposal",
  message: null,
  depth: "essential",
  items: [card("1", "Pour qui"), card("2", "Objectifs")],
  questions: ["Qui paie ?"],
  leftOut: [
    { title: "Concurrence", reason: "over-limit" },
    { title: "Périmètre", reason: "Trop tôt" },
  ],
  notices: ["Une source a été laissée de côté."],
  ...overrides,
});

type Run = ProposalDialogProps["run"];
type Accept = ProposalDialogProps["accept"];

function setup(options: { run?: Mock<Run>; accept?: Mock<Accept> } = {}) {
  const run = options.run ?? vi.fn<Run>(() => Promise.resolve(answer()));
  const accept = options.accept ?? vi.fn<Accept>(() => Promise.resolve());
  const view = render(
    <ProposalDialog
      open
      onOpenChange={() => {}}
      labels={labels}
      run={run}
      accept={accept}
      sources={[{ id: "besoin", label: "Page Besoin", text: "Réserver un créneau" }]}
    />,
  );
  return { run, accept, user: userEvent.setup(), view };
}

describe("ProposalDialog", () => {
  it("runs with the default depth and the chosen sources, then shows cards, questions and what was left aside", async () => {
    const { run, user } = setup();
    await user.type(screen.getByLabelText("Ce que vous attendez"), "les pages");
    await user.click(screen.getByRole("checkbox", { name: "Page Besoin" }));
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    expect(run).toHaveBeenCalledWith({
      request: "les pages",
      depth: "essential",
      sources: ["Réserver un créneau"],
      alreadyProposed: [],
    });
    expect(await screen.findByText("Texte Pour qui")).toBeTruthy();
    expect(screen.getByText("Une source a été laissée de côté.")).toBeTruthy();
    expect(screen.getByText("Qui paie ?")).toBeTruthy();
    // The reason `over-limit` is a message; another reason is shown as the model gave it.
    expect(screen.getByText(/Au-delà de la limite de cette profondeur/)).toBeTruthy();
    expect(screen.getByText(/Trop tôt/)).toBeTruthy();
    expect(screen.queryByText("over-limit")).toBeNull();
  });

  it("asks for the complete depth when chosen", async () => {
    const { run, user } = setup();
    await user.click(screen.getByRole("radio", { name: "Complet" }));
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ depth: "complete" }));
  });

  it("accepts one card with its own accept call, and keeps the others", async () => {
    const { accept, user } = setup();
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Accepter" }));
    expect(accept).toHaveBeenCalledWith({
      operation: "idea.updatePage",
      input: { page: "Pour qui", text: "Texte Pour qui" },
    });
    expect(await screen.findByText(/Acceptée · Pour qui/)).toBeTruthy();
    expect(screen.getByText("Texte Objectifs")).toBeTruthy();
  });

  it("accepts all the pending cards with 'Accepter les N'", async () => {
    const { accept, user } = setup();
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    await user.click(await screen.findByRole("button", { name: "Accepter les 2" }));
    expect(accept).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Accepter les 2" })).toBeNull();
  });

  it("dismisses a card, and restores it", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Ignorer" }));
    expect(screen.queryByText("Texte Pour qui")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Rétablir" }));
    expect(screen.getByText("Texte Pour qui")).toBeTruthy();
  });

  it("sends the person's edit in the accept call", async () => {
    const { accept, user } = setup();
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Modifier" }));
    const body = within(first).getByLabelText("Texte");
    await user.clear(body);
    await user.type(body, "Mon texte");
    await user.click(within(first).getByRole("button", { name: "Accepter" }));
    expect(accept).toHaveBeenCalledWith({
      operation: "idea.updatePage",
      input: { page: "Pour qui", text: "Mon texte" },
    });
  });

  it("goes further with the titles already proposed, adding to the cards", async () => {
    const run = vi
      .fn<Run>()
      .mockResolvedValueOnce(answer())
      .mockResolvedValueOnce(
        answer({ items: [card("1", "Concurrence")], questions: [], leftOut: [], notices: [] }),
      );
    const { user } = setup({ run });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    await screen.findByText("Texte Pour qui");
    await user.click(screen.getByRole("button", { name: "Aller plus loin" }));
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ alreadyProposed: ["Pour qui", "Objectifs"] }),
    );
    expect(await screen.findByText("Texte Concurrence")).toBeTruthy();
    expect(screen.getByText("Texte Pour qui")).toBeTruthy();
  });

  it("shows the refusal of a pasted AI key and no card", async () => {
    const refused = answer({
      status: "refused",
      message: "Ajoutez la clé dans les Réglages.",
      items: [],
      notices: [],
    });
    const { user } = setup({ run: vi.fn<Run>(() => Promise.resolve(refused)) });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Réglages");
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("says so when the run fails, and keeps what was typed", async () => {
    const { user } = setup({ run: vi.fn<Run>(() => Promise.reject(new Error("down"))) });
    await user.type(screen.getByLabelText("Ce que vous attendez"), "x");
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    expect((await screen.findByRole("alert")).textContent).toBe(labels.failed);
    expect((screen.getByLabelText("Ce que vous attendez") as HTMLTextAreaElement).value).toBe("x");
  });

  it("keeps a card pending, with a message, when its accept fails", async () => {
    const { user } = setup({ accept: vi.fn<Accept>(() => Promise.reject(new Error("no"))) });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Accepter" }));
    expect(await within(first).findByText(labels.failed)).toBeTruthy();
  });

  it("has no accessibility violation with a proposal on screen", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    await screen.findByText("Texte Pour qui");
    const result = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});

describe("editedAccept", () => {
  it("replaces the original title and text wherever the module put them", () => {
    const original: ProposalCard = {
      ...card("1", "Pour qui"),
      accept: { operation: "x.y", input: { a: "Pour qui", nested: { b: ["Texte Pour qui", 3] } } },
    };
    expect(editedAccept(original, { title: "T", body: "B" }).input).toEqual({
      a: "T",
      nested: { b: ["B", 3] },
    });
  });
});
