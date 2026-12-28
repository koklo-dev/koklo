// @vitest-environment jsdom
import type { ReviewGroups } from "@koklo/kit";
import { createFormatter } from "@koklo/kit";
import type { ModuleHost } from "@koklo/shell";
import { matchPath } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reviewOf } from "../koklo.module.ts";
import { proposedWhen } from "../src/ui/app/labels.ts";
import ReviewScreen from "../src/ui/app/review-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn() };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

// Radix's radio group measures its hidden input inside a form; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
  shell.openPanel.mockClear();
});

let at_ = "/";

function Window({ at }: { at: string }) {
  const [path, setPath] = useState(at);
  const route = path.split("?")[0] ?? "/";
  const params =
    matchPath("/deliverable/$deliverable/proposal/$proposal", route) ??
    matchPath("/deliverable/$deliverable/group/$group", route) ??
    matchPath("/deliverable/$deliverable", route) ??
    {};
  at_ = path;
  return (
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <ReviewScreen appKey="review" path={path} params={params} navigate={setPath} />
    </FormatProvider>
  );
}

type State = "to_review" | "accepted" | "modified";

/** The boards' six groups: Prestations reviewed, five of Réservation's twelve, the others to review. */
const BOARD: [string, string, number, State[]][] = [
  ["prestations", "Prestations", 3, ["accepted", "accepted", "accepted"]],
  ["reservation", "Réservation d’un créneau", 12, [...Array(5).fill("accepted")]],
  ["paiement", "Paiement de l’acompte", 4, []],
  ["rappels", "Rappels", 3, []],
  ["agenda", "Agenda du salon", 4, []],
  ["connexion", "Connexion de l’équipe du salon", 2, []],
];

/** Koklo proposed this morning, in Lomé (UTC): 9 o'clock today. */
const thisMorning = () => `${new Date().toISOString().slice(0, 10)}T09:00:00Z`;

/** The Functional module's two operations over the proposals, as the Review calls them by their names. */
function functional(states: State[][], options: { refuse?: string; conflict?: boolean } = {}) {
  let number = 0;
  const items = BOARD.flatMap(([group, title, size], index) =>
    Array.from({ length: size }, (_, at) => {
      number += 1;
      return {
        id: `F-${String(number).padStart(3, "0")}`,
        group,
        groupTitle: title,
        title: `Proposition ${number}`,
        summary: number === 9 ? "Un lien suffit, sans se connecter." : "",
        kind: "new" as const,
        state: (states[index]?.[at] ?? "to_review") as State,
        plannedFor: "0.1.0" as string | null,
        version: 1,
      };
    }),
  );
  const counts = (list: typeof items) => {
    const toReview = list.filter((item) => item.state === "to_review").length;
    return { toReview, reviewed: list.length - toReview, total: list.length };
  };
  const reviewGroups = (input: { group?: string; query?: string; page?: number }): ReviewGroups => {
    const asked =
      input.group === undefined && !input.query
        ? []
        : items.filter(
            (item) =>
              (input.group === undefined || item.group === input.group) &&
              (!input.query || `${item.title} ${item.summary}`.includes(input.query)),
          );
    const page = Math.min(input.page ?? 1, Math.max(1, Math.ceil(asked.length / 10)));
    return {
      version: "0.1.0",
      proposedAt: items.length > 0 ? thisMorning() : null,
      ...counts(items),
      accepted: items.filter((item) => item.state === "accepted").length,
      modified: items.filter((item) => item.state === "modified").length,
      canAccept: true,
      groups: BOARD.flatMap(([id, title]) => {
        const own = items.filter((item) => item.group === id);
        return own.length === 0
          ? []
          : [{ id, title, description: `Ce que ${title} couvre.`, ...counts(own) }];
      }),
      items: asked.slice((page - 1) * 10, page * 10).map(({ groupTitle: _, ...item }) => item),
      itemTotal: asked.length,
      page,
    };
  };
  const acceptGroup = (input: { group: string }) => {
    if (options.refuse) throw Object.assign(new Error("refused"), { said: options.refuse });
    const waiting = items.filter(
      (item) => item.group === input.group && item.state === "to_review",
    );
    for (const item of waiting) item.state = "accepted";
    return { group: input.group, accepted: waiting.length };
  };
  const refused = () => {
    if (options.refuse) throw Object.assign(new Error("refused"), { said: options.refuse });
    if (options.conflict)
      throw Object.assign(new Error("conflict"), { key: "kit.error.editedMeanwhile" });
  };
  const find = (id: string) => {
    const item = items.find((found) => found.id === id);
    if (!item) throw Object.assign(new Error("gone"), { key: "kit.error.notFound" });
    return item;
  };
  /** F-016 has its criteria and Koklo's reason; the others are proposals made before reasons. */
  const reviewProposal = (input: { proposal: string }) => {
    const item = find(input.proposal);
    return {
      version: "0.1.0",
      canWrite: true,
      proposal: {
        id: item.id,
        title: item.title,
        summary: item.summary,
        criteria:
          item.id === "F-016"
            ? [
                { id: "C1", text: "Le montant de l’acompte s’affiche avant le paiement." },
                { id: "C2", text: "La cliente reçoit un reçu par e-mail." },
              ]
            : [],
        nextCriterion: item.id === "F-016" ? 3 : 1,
        plannedFor: item.plannedFor,
        kind: "new",
        state: item.state,
        reason:
          item.id === "F-016" ? "L’idée dit : « Un rendez-vous sur cinq n’est pas honoré. »" : null,
        baseVersion: item.version,
      },
      group: { id: item.group, title: item.groupTitle },
      siblings: items
        .filter((other) => other.group === item.group)
        .map((other) => ({ id: other.id, state: other.state })),
      versions: [
        { number: "0.1.0", current: true },
        { number: "0.2.0", current: false },
      ],
    };
  };
  const acceptProposed = (input: {
    proposal: string;
    plannedFor?: string | null;
    title?: string;
  }) => {
    refused();
    const item = find(input.proposal);
    const changed = input.title !== undefined && input.title !== item.title;
    item.state = changed ? "modified" : "accepted";
    if (input.title) item.title = input.title;
    if (input.plannedFor !== undefined) item.plannedFor = input.plannedFor;
    item.version += 1;
    return {
      id: item.id,
      title: item.title,
      plannedFor: item.plannedFor,
      reviewed: item.state,
      version: item.version,
    };
  };
  const dismissProposed = (input: { proposal: string }) => {
    refused();
    const item = find(input.proposal);
    items.splice(items.indexOf(item), 1);
    return { id: item.id, title: item.title, group: item.group };
  };
  return {
    items,
    counts,
    reviewGroups,
    acceptGroup,
    reviewProposal,
    acceptProposed,
    dismissProposed,
  };
}

function open(
  at: string,
  spec = functional([]),
  options: { fail?: () => boolean; noProposalPage?: boolean } = {},
) {
  const listeners = new Set<() => void>();
  const call = vi.fn(async (operation: string, input: Record<string, unknown>) => {
    if (operation === "review.overview") {
      const all = spec.counts(spec.items);
      return {
        version: { number: "0.1.0", state: "framing" },
        ...reviewOf({
          dismissed: new Set(),
          counts: new Map([
            [
              "functional",
              {
                ...all,
                proposedAt: null,
                groups: "functional.reviewGroups",
                acceptGroup: "functional.acceptGroup",
                ...(options.noProposalPage
                  ? { proposal: null, acceptProposal: null, dismissProposal: null }
                  : {
                      proposal: "functional.reviewProposal",
                      acceptProposal: "functional.acceptProposed",
                      dismissProposal: "functional.dismissProposed",
                    }),
              },
            ],
          ]),
        }),
      };
    }
    if (operation === "functional.reviewGroups") {
      if (options.fail?.()) throw new Error("down");
      return spec.reviewGroups(input);
    }
    if (operation === "functional.acceptGroup") return spec.acceptGroup(input as never);
    if (operation === "functional.reviewProposal") {
      if (options.fail?.()) throw new Error("down");
      return spec.reviewProposal(input as never);
    }
    if (operation === "functional.acceptProposed") return spec.acceptProposed(input as never);
    if (operation === "functional.dismissProposed") return spec.dismissProposed(input as never);
    throw new Error(`not wired: ${operation}`);
  });
  current = {
    projectId: "p1",
    call,
    can: () => true,
    proposalErrorText: (error: unknown) => (error as { said?: string }).said,
    errorOf: (error: unknown) => {
      const key = (error as { key?: string }).key;
      return key ? { key, params: {} } : undefined;
    },
    changed: () => {
      for (const listener of listeners) listener();
    },
    onChanged: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  } as unknown as ModuleHost;
  const view = render(<Window at={at} />);
  return { call, view, user: userEvent.setup(), spec };
}

const rows = (name: string) =>
  within(screen.getByRole("table", { name }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);

const sidebarGroups = () =>
  within(screen.getByRole("list", { name: "Fonctionnel" }))
    .getAllByRole("button")
    .map((entry) => entry.textContent);

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

const BOARD_STATES = BOARD.map(([, , , states]) => states);

describe("the Functional page of the Review (board FinRelectureFonctionnel)", () => {
  it("says what is reviewed and when Koklo proposed, with the bar and the groups", async () => {
    const { call, view } = open("/deliverable/functional", functional(BOARD_STATES));
    await screen.findByRole("table", { name: "Groupes à relire" });
    expect(call).toHaveBeenCalledWith("functional.reviewGroups", {
      projectId: "p1",
      version: "0.1.0",
    });
    expect(screen.getByRole("heading", { name: "Fonctionnel" })).toBeDefined();
    expect(screen.getByText("8 relues sur 28 · proposées par Koklo ce matin")).toBeDefined();
    const bar = screen.getByRole("progressbar", { name: "Avancement de la relecture" });
    expect([bar.getAttribute("aria-valuenow"), bar.getAttribute("aria-valuemax")]).toEqual([
      "8",
      "28",
    ]);
    expect(rows("Groupes à relire")).toEqual([
      expect.stringMatching(/^PrestationsCe que Prestations couvre\.3 sur 3Relu/),
      expect.stringMatching(/^Réservation d’un créneau.*5 sur 12En cours/),
      expect.stringMatching(/^Paiement de l’acompte.*0 sur 4À relire/),
      expect.stringMatching(/^Rappels.*0 sur 3À relire/),
      expect.stringMatching(/^Agenda du salon.*0 sur 4À relire/),
      expect.stringMatching(/^Connexion de l’équipe du salon.*0 sur 2À relire/),
    ]);
    expect(screen.getByText("1–6 sur 6")).toBeDefined();
    // The sidebar lists the groups under Fonctionnel, with their count to review or "relu".
    expect(sidebarGroups()).toEqual([
      "Prestationsrelu",
      "Réservation d’un créneau7",
      "Paiement de l’acompte4",
      "Rappels3",
      "Agenda du salon4",
      "Connexion de l’équipe du salon2",
    ]);
    expect(screen.queryByText(/sont relues/)).toBeNull();
    await a11y(view.container);
  });

  it("opens a group from its row or from the sidebar", async () => {
    const { user } = open("/deliverable/functional", functional(BOARD_STATES));
    await screen.findByRole("table", { name: "Groupes à relire" });
    const table = within(screen.getByRole("table", { name: "Groupes à relire" }));
    await user.click(table.getByRole("button", { name: /^Rappels/ }));
    expect(at_).toBe("/deliverable/functional/group/rappels");
    await screen.findByRole("heading", { name: "Rappels" });
    const entry = () =>
      within(screen.getByRole("list", { name: "Fonctionnel" })).getByRole("button", {
        name: /^Agenda du salon/,
      });
    await user.click(entry());
    expect(at_).toBe("/deliverable/functional/group/agenda");
    await screen.findByRole("heading", { name: "Agenda du salon" });
    expect(entry().getAttribute("aria-current")).toBe("page");
  });

  it("finds proposals only, and says when none is found", async () => {
    const { call, user } = open("/deliverable/functional", functional(BOARD_STATES));
    await screen.findByRole("table", { name: "Groupes à relire" });
    await user.type(screen.getByRole("searchbox", { name: "Rechercher" }), "Un lien");
    await screen.findByText("1 proposition trouvée pour « Un lien »");
    expect(at_).toBe("/deliverable/functional?q=Un+lien");
    expect(call).toHaveBeenLastCalledWith("functional.reviewGroups", {
      projectId: "p1",
      version: "0.1.0",
      query: "Un lien",
    });
    expect(rows("Propositions du groupe")).toEqual([
      expect.stringMatching(/^F-009Proposition 9 · Un lien suffit/),
    ]);
    await user.type(screen.getByRole("searchbox", { name: "Rechercher" }), "zzz");
    await screen.findByText("Aucune proposition pour « Un lienzzz »");
    await user.click(screen.getByRole("button", { name: "Demander à Koklo" }));
    expect(shell.openPanel).toHaveBeenCalledWith("koklo");
    await user.click(
      screen.getAllByRole("button", { name: "Effacer la recherche" })[0] as HTMLElement,
    );
    await screen.findByRole("table", { name: "Groupes à relire" });
    expect(at_).toBe("/deliverable/functional");
  });

  it("says Koklo proposed nothing yet when there is no proposal", async () => {
    const empty = functional([]);
    empty.items.splice(0);
    open("/deliverable/functional", empty);
    await screen.findByRole("heading", { name: "Koklo n’a rien proposé pour l’instant" });
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("says the groups could not be read, and tries again", async () => {
    let fail = true;
    const { user } = open("/deliverable/functional", functional(BOARD_STATES), {
      fail: () => fail,
    });
    await screen.findByText("La relecture n’a pas pu être chargée.");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await screen.findByRole("table", { name: "Groupes à relire" });
  });
});

describe("a group of the Review (board FinRelectureGroupe)", () => {
  it("lists its proposals ten a page, and accepts the ones left in one click", async () => {
    const { call, user, view } = open(
      "/deliverable/functional/group/reservation",
      functional(BOARD_STATES),
    );
    await screen.findByRole("heading", { name: "Réservation d’un créneau" });
    expect(
      screen.getByText("Ce que Réservation d’un créneau couvre. · 5 relues sur 12"),
    ).toBeDefined();
    expect(rows("Propositions du groupe")).toHaveLength(10);
    expect(rows("Propositions du groupe")[0]).toMatch(/^F-004Proposition 4NouvelleAcceptée/);
    expect(rows("Propositions du groupe")[5]).toMatch(
      /^F-009Proposition 9 · Un lien.*NouvelleÀ relire/,
    );
    expect(screen.getByText("1–10 sur 12")).toBeDefined();
    await a11y(view.container);

    // Page 2, in the address.
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(at_).toBe("/deliverable/functional/group/reservation?page=2");
    await screen.findByText("11–12 sur 12");
    expect(rows("Propositions du groupe")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Accepter les 7" }));
    expect(call).toHaveBeenCalledWith("functional.acceptGroup", {
      projectId: "p1",
      group: "reservation",
      version: "0.1.0",
    });
    // The counts move everywhere at once: the lead, the table, the sidebar.
    await screen.findByText("Ce que Réservation d’un créneau couvre. · 12 relues sur 12");
    expect(screen.queryByRole("button", { name: /^Accepter/ })).toBeNull();
    expect(rows("Propositions du groupe").every((row) => row?.includes("Acceptée"))).toBe(true);
    expect(sidebarGroups()[1]).toBe("Réservation d’un créneaurelu");
    expect(screen.getByRole("status").textContent).toBe("7 propositions acceptées.");
    const functionalEntry = within(screen.getByRole("list", { name: "Livrables" })).getAllByRole(
      "button",
    )[0];
    expect(functionalEntry?.textContent).toMatch(/Fonctionnel13$/);
  });

  it("says why accepting was refused (the Functional spec frozen)", async () => {
    const said = "Le Fonctionnel est figé pour v0.1.0 : rouvrez-le pour le modifier.";
    const { user } = open(
      "/deliverable/functional/group/rappels",
      functional(BOARD_STATES, { refuse: said }),
    );
    await user.click(await screen.findByRole("button", { name: "Accepter les 3" }));
    expect((await screen.findByRole("alert")).textContent).toBe(said);
    expect(screen.getByText("Ce que Rappels couvre. · 0 relue sur 3")).toBeDefined();
  });

  it("opens a proposal's page, or the Functional spec for a module without one", async () => {
    const first = open("/deliverable/functional/group/reservation", functional(BOARD_STATES));
    await screen.findByRole("table", { name: "Propositions du groupe" });
    await first.user.click(screen.getByRole("button", { name: "F-009" }));
    expect(at_).toBe("/deliverable/functional/proposal/F-009");
    expect(shell.openApp).not.toHaveBeenCalled();
    cleanup();
    const { user } = open("/deliverable/functional/group/reservation", functional(BOARD_STATES), {
      noProposalPage: true,
    });
    await screen.findByRole("table", { name: "Propositions du groupe" });
    await user.click(screen.getByRole("button", { name: "F-009" }));
    expect(shell.openApp).toHaveBeenCalledWith("functional", "/feature/F-009");
    await user.click(screen.getByRole("button", { name: "Retour à Fonctionnel" }));
    expect(at_).toBe("/deliverable/functional");
  });
});

describe("everything reviewed (board FinRelectureFin)", () => {
  it("says how the proposals were reviewed, and opens the Functional spec", async () => {
    const states = BOARD.map(([, , size], index) =>
      Array.from({ length: size }, (_, at) => (index === 1 && at === 2 ? "modified" : "accepted")),
    ) as State[][];
    const { user } = open("/deliverable/functional", functional(states));
    await screen.findByText("Tout est relu · 28 relues sur 28 · proposées par Koklo ce matin");
    expect(
      screen.getByText(
        "Les 28 propositions sont relues : 27 acceptées telles quelles, 1 modifiée.",
      ),
    ).toBeDefined();
    expect(screen.getByText("Le Fonctionnel peut maintenant être figé pour v0.1.0.")).toBeDefined();
    expect(sidebarGroups().every((entry) => entry.endsWith("relu"))).toBe(true);
    await user.click(screen.getByRole("button", { name: "Ouvrir le Fonctionnel" }));
    expect(shell.openApp).toHaveBeenCalledWith("functional");
  });
});

describe("one proposal (boards FinRelectureProposition, FinRelectureSombre)", () => {
  const PAYMENT = "/deliverable/functional/proposal/F-016";

  it("shows the proposal whole, where it stands in its group, and why Koklo proposes it", async () => {
    const { call, view } = open(PAYMENT, functional(BOARD_STATES));
    await screen.findByRole("heading", { level: 1, name: "Proposition 16" });
    expect(call).toHaveBeenCalledWith("functional.reviewProposal", {
      projectId: "p1",
      proposal: "F-016",
      version: "0.1.0",
    });
    expect(screen.getByText("1 sur 4 dans Paiement de l’acompte")).toBeDefined();
    expect(screen.getByText("Nouvelle · à relire")).toBeDefined();
    const toolbar = within(screen.getByRole("toolbar", { name: "Décider de cette proposition" }));
    expect(
      toolbar
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.lastChild?.textContent),
    ).toEqual([
      "Retour à Paiement de l’acompte",
      "Écarter",
      "Modifier",
      "Accepter",
      "Proposition précédente",
      "Proposition suivante",
    ]);
    expect(toolbar.getByRole("button", { name: "Proposition précédente" })).toHaveProperty(
      "disabled",
      true,
    );
    const planned = screen.getByRole("radiogroup", { name: "Prévu pour" });
    expect(
      within(planned)
        .getAllByRole("radio")
        .map((radio) => radio.textContent),
    ).toEqual(["v0.1.0", "v0.2.0", "Plus tard"]);
    expect(
      within(planned).getByRole("radio", { name: "v0.1.0" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(screen.getByText("Acceptée, elle entre dans la version choisie.")).toBeDefined();
    const criteria = within(screen.getByRole("region", { name: "Critères d’acceptation" }));
    expect(criteria.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "C1Le montant de l’acompte s’affiche avant le paiement.",
      "C2La cliente reçoit un reçu par e-mail.",
    ]);
    const why = within(screen.getByRole("region", { name: "Pourquoi Koklo la propose" }));
    expect(
      why.getByText("L’idée dit : « Un rendez-vous sur cinq n’est pas honoré. »"),
    ).toBeDefined();
    // The trail and the sidebar show the group.
    expect(screen.getAllByText("F-016")).toHaveLength(2);
    const entry = within(screen.getByRole("list", { name: "Fonctionnel" })).getByRole("button", {
      name: /^Paiement de l’acompte/,
    });
    expect(entry.getAttribute("aria-current")).toBe("page");
    await a11y(view.container);
  });

  it("shows no reason for a proposal made before Koklo gave its reasons", async () => {
    open("/deliverable/functional/proposal/F-017", functional(BOARD_STATES));
    await screen.findByRole("heading", { level: 1, name: "Proposition 17" });
    expect(screen.getByText("2 sur 4 dans Paiement de l’acompte")).toBeDefined();
    expect(screen.queryByText("Pourquoi Koklo la propose")).toBeNull();
  });

  it("accepts in the version chosen, then opens the next proposal still to review", async () => {
    const spec = functional(BOARD_STATES);
    const { call, user } = open(PAYMENT, spec);
    await screen.findByRole("heading", { level: 1, name: "Proposition 16" });
    await user.click(screen.getByRole("radio", { name: "v0.2.0" }));
    await user.click(screen.getByRole("button", { name: "Accepter" }));
    expect(call).toHaveBeenCalledWith("functional.acceptProposed", {
      projectId: "p1",
      proposal: "F-016",
      baseVersion: 1,
      plannedFor: "0.2.0",
    });
    await waitFor(() => expect(at_).toBe("/deliverable/functional/proposal/F-017"));
    await screen.findByRole("heading", { level: 1, name: "Proposition 17" });
    expect(spec.items.find((item) => item.id === "F-016")).toMatchObject({
      state: "accepted",
      plannedFor: "0.2.0",
    });
    expect(
      screen.getAllByRole("status").some((status) => status.textContent === "F-016 acceptée."),
    ).toBe(true);
  });

  it("goes back to the group after the last one to review, which then says Relu", async () => {
    const states = BOARD_STATES.map((list, index) =>
      index === 2 ? ["accepted", "accepted", "accepted"] : list,
    ) as State[][];
    const { user } = open("/deliverable/functional/proposal/F-019", functional(states));
    await screen.findByRole("heading", { level: 1, name: "Proposition 19" });
    expect(screen.getByRole("button", { name: "Proposition suivante" })).toHaveProperty(
      "disabled",
      true,
    );
    await user.click(screen.getByRole("button", { name: "Accepter" }));
    await waitFor(() => expect(at_).toBe("/deliverable/functional/group/paiement"));
    await screen.findByText("Ce que Paiement de l’acompte couvre. · 4 relues sur 4");
    expect(
      screen
        .getAllByRole("status")
        .some((status) =>
          status.textContent?.includes(
            "C’était la dernière proposition à relire de « Paiement de l’acompte ».",
          ),
        ),
    ).toBe(true);
  });

  it("moves up and down the group with the arrows and the keys j and k", async () => {
    const { user } = open(PAYMENT, functional(BOARD_STATES));
    await screen.findByRole("heading", { level: 1, name: "Proposition 16" });
    await user.keyboard("j");
    await screen.findByRole("heading", { level: 1, name: "Proposition 17" });
    await user.click(screen.getByRole("button", { name: "Proposition suivante" }));
    await screen.findByRole("heading", { level: 1, name: "Proposition 18" });
    await user.keyboard("k");
    await screen.findByRole("heading", { level: 1, name: "Proposition 17" });
    expect(at_).toBe("/deliverable/functional/proposal/F-017");
  });

  it("modifies the proposal in its form; saving accepts it as modified", async () => {
    const spec = functional(BOARD_STATES);
    const { call, user } = open(PAYMENT, spec);
    await screen.findByRole("heading", { level: 1, name: "Proposition 16" });
    await user.click(screen.getByRole("button", { name: "Modifier" }));
    const title = screen.getByRole("textbox", { name: "Titre" });
    await user.clear(title);
    await user.type(title, "Payer un acompte");
    // Typing j in a field is a word, not a move.
    expect(at_).toBe(PAYMENT);
    await user.clear(screen.getByRole("textbox", { name: "Critère C2" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer et accepter" }));
    expect(screen.getByRole("alert").textContent).toBe(
      "Le titre et chaque critère ont besoin d’un texte.",
    );
    await user.click(screen.getByRole("button", { name: "Retirer C2" }));
    await user.type(
      screen.getByRole("textbox", { name: "Nouveau critère" }),
      "Remboursée avant 24 h.{Enter}",
    );
    await user.click(screen.getByRole("button", { name: "Enregistrer et accepter" }));
    expect(call).toHaveBeenCalledWith("functional.acceptProposed", {
      projectId: "p1",
      proposal: "F-016",
      baseVersion: 1,
      title: "Payer un acompte",
      summary: "",
      criteria: [
        { id: "C1", text: "Le montant de l’acompte s’affiche avant le paiement." },
        { text: "Remboursée avant 24 h." },
      ],
    });
    await waitFor(() => expect(at_).toBe("/deliverable/functional/proposal/F-017"));
    expect(spec.items.find((item) => item.id === "F-016")?.state).toBe("modified");
  });

  it("asks before setting aside, then removes the proposal", async () => {
    const spec = functional(BOARD_STATES);
    const { call, user } = open(PAYMENT, spec);
    await screen.findByRole("heading", { level: 1, name: "Proposition 16" });
    await user.click(screen.getByRole("button", { name: "Écarter" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Écarter F-016 « Proposition 16 » ?")).toBeDefined();
    await user.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(call).not.toHaveBeenCalledWith("functional.dismissProposed", expect.anything());
    await user.click(screen.getByRole("button", { name: "Écarter" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Écarter" }),
    );
    expect(call).toHaveBeenCalledWith("functional.dismissProposed", {
      projectId: "p1",
      proposal: "F-016",
      baseVersion: 1,
    });
    await waitFor(() => expect(at_).toBe("/deliverable/functional/proposal/F-017"));
    expect(spec.items.some((item) => item.id === "F-016")).toBe(false);
  });

  it("says someone changed it meanwhile, and reloads it", async () => {
    const { call, user } = open(PAYMENT, functional(BOARD_STATES, { conflict: true }));
    await screen.findByRole("heading", { level: 1, name: "Proposition 16" });
    await user.click(screen.getByRole("button", { name: "Accepter" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Quelqu’un a changé cette proposition entre-temps.");
    expect(at_).toBe(PAYMENT);
    const reads = call.mock.calls.filter(
      ([operation]) => operation === "functional.reviewProposal",
    ).length;
    await user.click(within(alert).getByRole("button", { name: "Recharger" }));
    await waitFor(() =>
      expect(
        call.mock.calls.filter(([operation]) => operation === "functional.reviewProposal").length,
      ).toBe(reads + 1),
    );
  });

  it("says why accepting was refused (the Functional spec frozen)", async () => {
    const said = "Le Fonctionnel est figé pour v0.1.0 : rouvrez-le pour le modifier.";
    const { user } = open(PAYMENT, functional(BOARD_STATES, { refuse: said }));
    await screen.findByRole("heading", { level: 1, name: "Proposition 16" });
    await user.click(screen.getByRole("button", { name: "Accepter" }));
    expect((await screen.findByRole("alert")).textContent).toBe(said);
  });

  it("says Acceptée once reviewed, with nothing left to decide", async () => {
    open("/deliverable/functional/proposal/F-001", functional(BOARD_STATES));
    await screen.findByRole("heading", { level: 1, name: "Proposition 1" });
    expect(screen.getByText("Acceptée")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Accepter" })).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("says it could not be read, and tries again; or that it is gone", async () => {
    let fail = true;
    const { user } = open(PAYMENT, functional(BOARD_STATES), { fail: () => fail });
    await screen.findByText("La relecture n’a pas pu être chargée.");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await screen.findByRole("heading", { level: 1, name: "Proposition 16" });
    cleanup();
    open("/deliverable/functional/proposal/F-999", functional(BOARD_STATES));
    await screen.findByText("Cette proposition n’existe plus : elle a peut-être été écartée.");
  });
});

describe("when Koklo proposed, in the reader's day", () => {
  const format = createFormatter("fr-FR", "Europe/Paris");
  const now = new Date("2027-02-07T15:00:00Z");
  it("says this morning, this afternoon, this evening, yesterday, or the date", () => {
    expect(proposedWhen("2027-02-07T07:30:00Z", format, now).when).toBe("morning");
    expect(proposedWhen("2027-02-07T12:30:00Z", format, now).when).toBe("afternoon");
    expect(proposedWhen("2027-02-07T18:30:00Z", format, now).when).toBe("evening");
    expect(proposedWhen("2027-02-06T18:30:00Z", format, now).when).toBe("yesterday");
    expect(proposedWhen("2027-02-01T09:00:00Z", format, now)).toEqual({
      when: "other",
      date: "1 févr.",
    });
    // 23:30 UTC is already the next morning in Paris.
    expect(proposedWhen("2027-02-06T23:30:00Z", format, now).when).toBe("morning");
  });
});
