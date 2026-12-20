import type { ProposalCard, ProposalOutput } from "@koklo/kit";
import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, type Mock, vi } from "vitest";
import {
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
  runFailed: "Koklo n’a pas pu proposer. Réessayez.",
  acceptFailed: "Cette proposition n’a pas pu être enregistrée.",
  proposals: "Propositions",
  cancelEdit: "Annuler la modification",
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

function setup(
  options: {
    run?: Mock<Run>;
    accept?: Mock<Accept>;
    onDismiss?: ProposalDialogProps["onDismiss"];
    onRestore?: ProposalDialogProps["onRestore"];
  } = {},
) {
  const run = options.run ?? vi.fn<Run>(() => Promise.resolve(answer()));
  const accept = options.accept ?? vi.fn<Accept>(() => Promise.resolve());
  const view = render(
    <ProposalDialog
      open
      onOpenChange={() => {}}
      labels={labels}
      run={run}
      accept={accept}
      {...(options.onDismiss ? { onDismiss: options.onDismiss } : {})}
      {...(options.onRestore ? { onRestore: options.onRestore } : {})}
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

  it("tells the module when a card is dismissed or restored, and brings the card back if that fails", async () => {
    const onDismiss = vi.fn<NonNullable<ProposalDialogProps["onDismiss"]>>(() => Promise.resolve());
    const onRestore = vi.fn<NonNullable<ProposalDialogProps["onRestore"]>>(() => Promise.resolve());
    const { user } = setup({ onDismiss, onRestore });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Ignorer" }));
    expect(onDismiss).toHaveBeenCalledWith(expect.objectContaining({ title: "Pour qui" }));
    await user.click(screen.getByRole("button", { name: "Rétablir" }));
    expect(onRestore).toHaveBeenCalledWith(expect.objectContaining({ title: "Pour qui" }));
    expect(await screen.findByText("Texte Pour qui")).toBeTruthy();
    // A dismissal that fails: the card is back, with the failure.
    onDismiss.mockRejectedValueOnce(new Error("down"));
    const again = screen.getByText("Texte Pour qui").closest("article") as HTMLElement;
    await user.click(within(again).getByRole("button", { name: "Ignorer" }));
    expect(await screen.findByText("Cette proposition n’a pas pu être enregistrée.")).toBeTruthy();
    expect(screen.getByText("Texte Pour qui")).toBeTruthy();
  });

  it("rebuilds the call of a card that was dismissed and restored, from its unchanged text", async () => {
    const stale = { operation: "doc.update", input: { baseVersion: 1 } };
    const fresh = { operation: "doc.update", input: { baseVersion: 3 } };
    const first = { ...card("1", "Pour qui"), key: "pour-qui", accept: stale };
    const run = vi
      .fn<Run>()
      .mockResolvedValueOnce(answer({ items: [first] }))
      .mockResolvedValueOnce(answer({ items: [{ ...first, accept: fresh }] }));
    const { accept, user } = setup({
      run,
      onDismiss: () => Promise.resolve(),
      onRestore: () => Promise.resolve(),
    });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const article = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(article).getByRole("button", { name: "Ignorer" }));
    await user.click(screen.getByRole("button", { name: "Rétablir" }));
    await user.click(await screen.findByRole("button", { name: "Accepter" }));
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({
        edited: { key: "pour-qui", title: "Pour qui", body: "Texte Pour qui", why: first.why },
      }),
    );
    expect(accept).toHaveBeenCalledWith(fresh);
  });

  it("hides the depth choice and go further for a single-pass module", async () => {
    const { view } = setup();
    view.rerender(
      <ProposalDialog
        open
        onOpenChange={() => {}}
        labels={labels}
        run={vi.fn<Run>(() => Promise.resolve(answer()))}
        accept={vi.fn<Accept>()}
        singlePass
      />,
    );
    expect(screen.queryByText("Complet")).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Proposer" }));
    await screen.findByText("Texte Pour qui");
    expect(screen.queryByRole("button", { name: "Aller plus loin" })).toBeNull();
  });

  it("sends a card's key back with its edit", async () => {
    const keyed = { ...card("1", "Pour qui"), key: "pour-qui" };
    const run = vi
      .fn<Run>()
      .mockResolvedValueOnce(answer({ items: [keyed] }))
      .mockResolvedValueOnce(answer({ items: [keyed] }));
    const { user } = setup({ run });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const only = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(only).getByRole("button", { name: "Modifier" }));
    await user.click(within(only).getByRole("button", { name: "Accepter" }));
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ edited: expect.objectContaining({ key: "pour-qui" }) }),
    );
  });

  it("sends the person's edit back to be rebuilt by the module, then accepts the call it returns", async () => {
    const rebuilt: ProposalCard = {
      ...card("1", "Pour qui"),
      accept: { operation: "idea.updatePage", input: { page: "Pour qui", text: "Mon texte" } },
    };
    const run = vi
      .fn<Run>()
      .mockResolvedValueOnce(answer())
      .mockResolvedValueOnce(answer({ items: [rebuilt] }));
    const { accept, user } = setup({ run });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Modifier" }));
    const body = within(first).getByLabelText("Texte");
    await user.clear(body);
    await user.type(body, "Mon texte");
    await user.click(within(first).getByRole("button", { name: "Accepter" }));
    expect(run).toHaveBeenLastCalledWith({
      request: "",
      depth: "essential",
      sources: [],
      alreadyProposed: [],
      edited: { title: "Pour qui", body: "Mon texte", why: "Raison Pour qui" },
    });
    expect(accept).toHaveBeenCalledWith(rebuilt.accept);
    expect(await screen.findByText(/Acceptée · Pour qui/)).toBeTruthy();
  });

  it("leaves the edit on Cancel and keeps the original card", async () => {
    const { accept, user } = setup();
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Modifier" }));
    await user.type(within(first).getByLabelText("Texte"), " en plus");
    await user.click(within(first).getByRole("button", { name: "Annuler la modification" }));
    expect(within(first).queryByLabelText("Texte")).toBeNull();
    await user.click(within(first).getByRole("button", { name: "Accepter" }));
    expect(accept).toHaveBeenCalledWith(card("1", "Pour qui").accept);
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
    expect((await screen.findByRole("alert")).textContent).toBe(labels.runFailed);
    expect((screen.getByLabelText("Ce que vous attendez") as HTMLTextAreaElement).value).toBe("x");
  });

  it("keeps a card pending, with a message, when its accept fails", async () => {
    const { user } = setup({ accept: vi.fn<Accept>(() => Promise.reject(new Error("no"))) });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Accepter" }));
    // Its own text, not the run's.
    expect(await within(first).findByText(labels.acceptFailed)).toBeTruthy();
    expect(screen.queryByText(labels.runFailed)).toBeNull();
  });

  it("shows the server's translated message when it gives one, for the run and for an accept", async () => {
    const errorText = (error: unknown) =>
      error instanceof Error ? `Serveur : ${error.message}` : undefined;
    const run = vi
      .fn<Run>()
      .mockRejectedValueOnce(new Error("budget atteint"))
      .mockResolvedValue(answer());
    const accept = vi.fn<Accept>(() => Promise.reject(new Error("droit refusé")));
    const user = userEvent.setup();
    render(
      <ProposalDialog
        open
        onOpenChange={() => {}}
        labels={labels}
        run={run}
        accept={accept}
        errorText={errorText}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Serveur : budget atteint");
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Accepter" }));
    expect(await within(first).findByText("Serveur : droit refusé")).toBeTruthy();
  });

  it("does not start a second call while one runs: Accept, 'Accept all' and 'Go further' wait", async () => {
    let finish: () => void = () => {};
    const accept = vi.fn<Accept>(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { user } = setup({ accept });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    const second = screen.getByText("Texte Objectifs").closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Accepter" }));
    expect(within(first).getByRole("button", { name: "Accepter" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(within(second).getByRole("button", { name: "Accepter" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByRole("button", { name: "Accepter les 2" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByRole("button", { name: "Aller plus loin" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(accept).toHaveBeenCalledTimes(1);
    finish();
    await screen.findByText(/Acceptée · Pour qui/);
    expect(within(second).getByRole("button", { name: "Accepter" }).hasAttribute("disabled")).toBe(
      false,
    );
  });

  it("moves focus to the next card after an accept or a dismiss, then to the heading", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const first = (await screen.findByText("Texte Pour qui")).closest("article") as HTMLElement;
    const second = screen.getByText("Texte Objectifs").closest("article") as HTMLElement;
    await user.click(within(first).getByRole("button", { name: "Ignorer" }));
    expect(document.activeElement).toBe(second);
    await user.click(within(second).getByRole("button", { name: "Accepter" }));
    await screen.findByText(/Acceptée · Objectifs/);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Propositions" }));
  });

  it("announces an alert once: it is not inside the polite live region", async () => {
    const { user } = setup({ run: vi.fn<Run>(() => Promise.reject(new Error("down"))) });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    const alert = await screen.findByRole("alert");
    expect(alert.closest("[aria-live]")).toBeNull();
  });

  it("keeps unique keys when Koklo repeats a question or a notice", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const repeated = answer({ questions: ["Qui ?", "Qui ?"], notices: ["Note", "Note"] });
    const { user } = setup({ run: vi.fn<Run>(() => Promise.resolve(repeated)) });
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    expect(await screen.findAllByText("Qui ?")).toHaveLength(2);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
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
