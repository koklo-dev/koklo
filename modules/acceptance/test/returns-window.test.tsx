// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRead } from "../src/operations/overview.ts";
import type { ReturnItemRead, ReturnRead, ReturnsRead } from "../src/operations/returns-list.ts";
import type { TrialRead } from "../src/operations/trial.ts";
import AcceptanceScreen, { pageOf } from "../src/ui/app/acceptance-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), hasApp: () => true, layer: null };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => cleanup());

const OPEN: OverviewRead = {
  version: { number: "0.1.0", state: "acceptance" },
  tickets: { total: 14, done: 14 },
  built: true,
  proposal: null,
  campaign: {
    key: "R-1",
    number: 1,
    state: "open",
    startsOn: "2027-02-25",
    endsOn: "2027-03-03",
    environment: { name: "Recette", url: "https://recette.portail.fr" },
    repository: "atelier-lumiere/portail",
    commit: "a3f9c21d0e4b",
  },
  groups: [
    {
      id: "acompte",
      title: "Paiement de l’acompte",
      passed: 15,
      failed: 0,
      total: 16,
      playedBy: ["ci"],
    },
    { id: "rappels", title: "Rappels", passed: 9, failed: 1, total: 11, playedBy: ["ci"] },
  ],
  totals: { passed: 90, failed: 1, toPlay: 5, total: 96 },
  trials: { toDo: 5, played: 7, total: 12 },
  decide: [],
  allPlayed: false,
  client: "Marie",
  run: null,
  returns: { open: 2, blocking: 1 },
  report: "not_ready",
  canManage: true,
};

const CAMPAIGN = { key: "R-1", version: "0.1.0", state: "open" as const, commit: "a3f9c21d0e4b" };

const item = (extra: Partial<ReturnItemRead>): ReturnItemRead => ({
  id: "00000000-0000-4000-8000-000000000001",
  title: "Le rappel part à 17 h au lieu de 18 h",
  words: "",
  class: "blocking",
  origin: "trial",
  foundBy: "Marie",
  trial: "E-07",
  scenario: null,
  group: { id: "rappels", title: "Rappels" },
  followUp: {
    kind: "ticket",
    key: "TK-115",
    state: "in_progress",
    assignee: "Moussa",
    doneAt: null,
  },
  closed: false,
  at: "2027-02-27T10:00:00Z",
  ...extra,
});

/** Board FinRecetteRetours: three returns, one of each kind of follow-up. */
const RETURNS: ReturnsRead = {
  campaign: CAMPAIGN,
  returns: [
    item({}),
    item({
      id: "00000000-0000-4000-8000-000000000002",
      title: "Le bouton Annuler est trop petit sur téléphone",
      class: "minor",
      origin: "review",
      foundBy: "Léa",
      trial: null,
      followUp: {
        kind: "ticket",
        key: "TK-116",
        state: "done",
        assignee: null,
        doneAt: "2027-02-27T15:00:00Z",
      },
      closed: true,
    }),
    item({
      id: "00000000-0000-4000-8000-000000000003",
      title: "Choisir le montant de l’acompte",
      class: "to_classify",
      trial: "E-05",
      followUp: { kind: "proposed", class: "change" },
    }),
  ],
  total: 3,
  open: 2,
  canAdd: true,
  canClassify: true,
};

/** Board FinRecetteClasser: E-05, Koklo proposes a change request for v0.2.0. */
const E05: TrialRead = {
  campaign: CAMPAIGN,
  group: { id: "acompte", title: "Paiement de l’acompte" },
  trial: {
    key: "E-05",
    title: "Payer l’acompte de 10 €",
    minutes: 3,
    steps: [],
    expected: ["Le paiement est accepté et le rendez-vous confirmé."],
    state: "returned",
    playedAt: "2027-02-27T10:00:00Z",
  },
  client: "Marie",
  return: {
    words: "J’aimerais pouvoir choisir le montant de l’acompte selon la prestation.",
    at: "2027-02-27T10:00:00Z",
    by: { name: "Marie Lefèvre", initials: "ML" },
    class: "to_classify",
    closed: false,
    note: null,
    hasCapture: false,
    capture: null,
  },
  classification: {
    return: {
      ...item({
        id: "00000000-0000-4000-8000-000000000003",
        title: "Payer l’acompte de 10 €",
        class: "to_classify",
        trial: "E-05",
        followUp: { kind: "proposed", class: "change" },
      }),
      proposal: {
        class: "change",
        reason: "Choisir le montant de l’acompte n’était pas dans la version validée.",
      },
      proposed: true,
      note: null,
    },
    nextVersion: "0.2.0",
    canClassify: true,
  },
};

function open(path: string, answers: Record<string, (input: unknown) => Promise<unknown>> = {}) {
  const read = vi.fn((operation: string, input: unknown) => {
    if (operation === "acceptance.overview") return Promise.resolve(OPEN);
    const answer = answers[operation];
    return answer ? answer(input) : Promise.reject(new Error(operation));
  });
  const call = vi.fn(async (operation: string, input: unknown) => {
    const answer = answers[operation];
    return answer ? answer(input) : {};
  });
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    version: "0.1.0",
    call,
    read,
    can: () => true,
    errorOf: (error: unknown) =>
      error && typeof error === "object" && "key" in error
        ? { key: String((error as { key: string }).key), params: {} }
        : undefined,
    proposalErrorText: (error: unknown) =>
      error && typeof error === "object" && "text" in error
        ? String((error as { text: string }).text)
        : undefined,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <AcceptanceScreen appKey="acceptance" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { read, call, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("the returns (KO-1007, board FinRecetteRetours)", () => {
  it("routes the returns, a return and a trial opened from them", () => {
    expect(pageOf("/returns", OPEN)).toBe("returns");
    expect(pageOf("/return/00000000-0000-4000-8000-00000000000A", OPEN)).toEqual({
      return: "00000000-0000-4000-8000-00000000000a",
    });
    expect(pageOf("/trial/e-05?from=returns", OPEN)).toEqual({ trial: "E-05", fromReturns: true });
    expect(pageOf("/return/nope", OPEN)).toBe("campaign");
  });

  it("lists each return with its type, who found it and what follows, and opens it", async () => {
    const { navigate, user, view } = open("/returns", {
      "acceptance.returns": async () => RETURNS,
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Retours" })).toBeTruthy();
    const table = within(screen.getByRole("table", { name: "Retours de la campagne R-1" }));
    expect(table.getByText("Anomalie bloquante")).toBeTruthy();
    expect(table.getByText("Marie · essai E-07")).toBeTruthy();
    expect(table.getByText("TK-115 · Moussa · en cours")).toBeTruthy();
    expect(table.getByText("Léa · relecture des écrans")).toBeTruthy();
    expect(table.getByText("TK-116 corrigé le 27 févr.")).toBeTruthy();
    expect(table.getByText("Koklo propose : demande de changement")).toBeTruthy();
    expect(screen.getByText("1–3 sur 3")).toBeTruthy();
    const sidebar = within(screen.getByRole("list", { name: "Pour finir" }));
    expect(sidebar.getByRole("button", { name: /Retours/ }).getAttribute("aria-current")).toBe(
      "page",
    );
    await a11y(view.container);
    await user.click(table.getByText("Choisir le montant de l’acompte"));
    expect(navigate).toHaveBeenLastCalledWith("/trial/E-05?from=returns");
    await user.click(table.getByText("Le bouton Annuler est trop petit sur téléphone"));
    expect(navigate).toHaveBeenLastCalledWith("/return/00000000-0000-4000-8000-000000000002");
    await user.type(screen.getByRole("searchbox", { name: "Rechercher dans les retours" }), "zzz");
    expect(screen.getByText("Aucun retour pour « zzz »")).toBeTruthy();
  });

  it("says when there is no return, and when the list could not be read", async () => {
    open("/returns", {
      "acceptance.returns": async () => ({ ...RETURNS, returns: [], total: 0, open: 0 }),
    });
    expect(await screen.findByText("Aucun retour pour l’instant.")).toBeTruthy();
    cleanup();
    open("/returns", { "acceptance.returns": () => Promise.reject(new Error("down")) });
    expect(await screen.findByText("Les retours n’ont pas pu être lus.")).toBeTruthy();
  });

  it("adds a return found while reviewing, and keeps what was typed when refused", async () => {
    let refuse = true;
    const { call, user } = open("/returns", {
      "acceptance.returns": async () => RETURNS,
      "acceptance.addReturn": async () => {
        if (refuse) {
          refuse = false;
          throw { text: "Refusé." };
        }
        return { id: "x", title: "x" };
      },
    });
    await user.click(await screen.findByRole("button", { name: "Ajouter un retour" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Ce qui ne va pas"), "Texte trop petit");
    await user.type(dialog.getByLabelText("Ce que vous avez vu"), "Sur téléphone");
    await user.selectOptions(dialog.getByLabelText("Groupe"), "rappels");
    await user.click(dialog.getByRole("button", { name: "Ajouter" }));
    expect(await dialog.findByText("Refusé.")).toBeTruthy();
    expect((dialog.getByLabelText("Ce qui ne va pas") as HTMLInputElement).value).toBe(
      "Texte trop petit",
    );
    await user.click(dialog.getByRole("button", { name: "Ajouter" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(call).toHaveBeenCalledWith("acceptance.addReturn", {
      projectId: "p1",
      versionId: "0.1.0",
      title: "Texte trop petit",
      words: "Sur téléphone",
      group: "rappels",
    });
  });
});

describe("classifying a return (KO-1007, board FinRecetteClasser)", () => {
  it("shows Koklo's proposal preselected and puts the change in v0.2.0", async () => {
    const { call, navigate, user, view } = open("/trial/E-05?from=returns", {
      "acceptance.trial": async () => E05,
    });
    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Koklo propose : demande de changement",
      }),
    ).toBeTruthy();
    expect(
      screen.getByText("Choisir le montant de l’acompte n’était pas dans la version validée."),
    ).toBeTruthy();
    const change = screen.getByRole("radio", { name: "Demande de changement" });
    expect(change.getAttribute("aria-checked")).toBe("true");
    expect(
      screen.getByRole("navigation", { name: "Chemin dans la fenêtre" }).textContent,
    ).toContain("Retours");
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: "Un mot pour Marie (facultatif)" }));
    await user.type(
      screen.getByRole("textbox", { name: "Un mot pour Marie (facultatif)" }),
      "Pour la suite.",
    );
    await user.click(screen.getByRole("button", { name: "Mettre dans v0.2.0" }));
    expect(call).toHaveBeenCalledWith("acceptance.classify", {
      projectId: "p1",
      return: "00000000-0000-4000-8000-000000000003",
      class: "change",
      note: "Pour la suite.",
    });
    await user.click(screen.getByRole("radio", { name: "Anomalie bloquante" }));
    expect(screen.getByRole("button", { name: "Créer le ticket" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retour aux retours" }));
    expect(navigate).toHaveBeenLastCalledWith("/returns");
  });

  it("asks Koklo once when nobody did, reads À classer without a proposal, says Plus tard without a next version", async () => {
    const classification = E05.classification as NonNullable<TrialRead["classification"]>;
    const { call, user } = open("/trial/E-05", {
      "acceptance.trial": async () => ({
        ...E05,
        classification: {
          ...classification,
          return: { ...classification.return, proposal: null, proposed: false },
          nextVersion: null,
        },
      }),
      "acceptance.classify": () => Promise.reject({ text: "Refusé." }),
    });
    expect(
      await screen.findByRole("heading", { level: 2, name: "Koklo lit le retour…" }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("acceptance.proposeClass", {
        projectId: "p1",
        return: "00000000-0000-4000-8000-000000000003",
      }),
    );
    expect(await screen.findByRole("heading", { level: 2, name: "À classer" })).toBeTruthy();
    expect(
      call.mock.calls.filter(([operation]) => operation === "acceptance.proposeClass"),
    ).toHaveLength(1);
    const button = screen.getByRole("button", { name: "Créer le ticket" });
    expect(button.hasAttribute("disabled")).toBe(true);
    await user.click(screen.getByRole("radio", { name: "Demande de changement" }));
    await user.click(screen.getByRole("button", { name: "Mettre dans Plus tard" }));
    expect(await screen.findByText("Refusé.")).toBeTruthy();
  });

  it("changes a defect's kind while its ticket is to do", async () => {
    const classification = E05.classification as NonNullable<TrialRead["classification"]>;
    const { user } = open("/trial/E-05", {
      "acceptance.trial": async () => ({
        ...E05,
        classification: {
          ...classification,
          return: {
            ...classification.return,
            class: "minor",
            followUp: {
              kind: "ticket",
              key: "TK-117",
              state: "to_do",
              assignee: null,
              doneAt: null,
            },
            note: "On corrige.",
          },
        },
      }),
    });
    expect(await screen.findByText("Anomalie mineure · TK-117, à faire")).toBeTruthy();
    expect(screen.getByText("On corrige.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Changer le type" }));
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Annuler" }));
    expect(screen.getByRole("button", { name: "Changer le type" })).toBeTruthy();
  });
});

describe("a return found while reviewing (KO-1007)", () => {
  const RETURN: ReturnRead = {
    campaign: CAMPAIGN,
    ...(E05.classification as NonNullable<TrialRead["classification"]>),
    return: {
      ...(E05.classification as NonNullable<TrialRead["classification"]>).return,
      id: "00000000-0000-4000-8000-000000000002",
      title: "Le bouton Annuler est trop petit sur téléphone",
      words: "On le touche mal au pouce.",
      origin: "review",
      foundBy: "Léa",
      trial: null,
      class: "change",
      followUp: { kind: "planned", version: null },
    },
  };

  it("shows its words and its class, and says when it is not in the campaign", async () => {
    const { navigate, user } = open("/return/00000000-0000-4000-8000-000000000002", {
      "acceptance.return": async () => RETURN,
    });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Le bouton Annuler est trop petit sur téléphone",
      }),
    ).toBeTruthy();
    expect(screen.getByText("Léa · relecture des écrans · Rappels")).toBeTruthy();
    expect(screen.getByText("On le touche mal au pouce.")).toBeTruthy();
    expect(screen.getByText("Demande de changement · dans Plus tard")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retour aux retours" }));
    expect(navigate).toHaveBeenLastCalledWith("/returns");
    cleanup();
    open("/return/00000000-0000-4000-8000-000000000009", {
      "acceptance.return": () => Promise.reject({ key: "acceptance.error.noReturn" }),
    });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Ce retour n’est pas dans la campagne.",
      }),
    ).toBeTruthy();
    cleanup();
    open("/return/00000000-0000-4000-8000-000000000009", {
      "acceptance.return": () => Promise.reject(new Error("down")),
    });
    expect(await screen.findByText("Le retour n’a pas pu être lu.")).toBeTruthy();
  });
});
