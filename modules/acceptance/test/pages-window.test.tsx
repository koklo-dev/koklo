// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRead } from "../src/operations/overview.ts";
import type { FeatureRead, GroupRead } from "../src/operations/pages.ts";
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

const group = (id: string, title: string, passed: number, failed: number, total: number) => ({
  id,
  title,
  passed,
  failed,
  total,
  playedBy: ["ci" as const, "client" as const],
});

/** Board FinRecette: R-1 on a3f9c21, 90 checks passed out of 96, 5 trials of Marie to play, 1 blocking defect. */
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
    environment: { name: "l’environnement de recette", url: "https://recette.portail.fr" },
    repository: "atelier-lumiere/portail",
    commit: "a3f9c21d0e4b",
  },
  groups: [
    group("prestations", "Prestations", 9, 0, 9),
    group("reservation", "Réservation d’un créneau", 39, 0, 40),
    group("rappels", "Rappels", 9, 1, 11),
  ],
  totals: { passed: 90, failed: 1, toPlay: 5, total: 96 },
  trials: { toDo: 5, played: 7, total: 12 },
  decide: [],
  allPlayed: false,
  client: "Marie",
  run: { commit: "a3f9c21d0e4b", at: "2027-02-25T09:00:00Z", total: 120, passed: 119 },
  returns: { open: 2, blocking: 1 },
  report: "not_ready",
  canManage: true,
};

/** Board FinRecettePret: every check passed, no blocking defect. */
const READY: OverviewRead = {
  ...OPEN,
  groups: OPEN.groups.map((row) => ({ ...row, passed: row.total, failed: 0 })),
  totals: { passed: 96, failed: 0, toPlay: 0, total: 96 },
  trials: { toDo: 0, played: 0, total: 0 },
  decide: [],
  allPlayed: true,
  returns: { open: 0, blocking: 0 },
  report: "ready",
};

/** Board FinRecetteParcours: Rappels, three features and two trials of Marie. */
const RAPPELS: GroupRead = {
  campaign: { key: "R-1", version: "0.1.0", state: "open", commit: "a3f9c21d0e4b" },
  group: {
    id: "rappels",
    title: "Rappels",
    description: "Ce qui évite les rendez-vous oubliés.",
    passed: 9,
    total: 11,
  },
  features: [
    {
      id: "F-020",
      title: "Recevoir un rappel par SMS",
      scenarios: 4,
      passed: 4,
      failed: 0,
      toPlay: 0,
      playedBy: ["ci"],
    },
    {
      id: "F-021",
      title: "Recevoir un rappel par e-mail",
      scenarios: 2,
      passed: 1,
      failed: 1,
      toPlay: 0,
      playedBy: ["ci", "team"],
    },
    {
      id: "F-022",
      title: "Ne plus recevoir de rappels",
      scenarios: 3,
      passed: 0,
      failed: 0,
      toPlay: 3,
      playedBy: ["team"],
    },
  ],
  trials: [
    { key: "E-07", title: "Recevoir le rappel la veille", state: "returned", ticket: "TK-115" },
    { key: "E-08", title: "Ne plus recevoir de rappels", state: "to_do", ticket: null },
  ],
  client: "Marie",
};

/** Board FinRecetteScenarios: F-016's scenarios, one played by the team. */
const F016: FeatureRead = {
  campaign: { key: "R-1", version: "0.1.0", state: "open", commit: "a3f9c21d0e4b" },
  group: { id: "acompte", title: "Paiement de l’acompte" },
  feature: { id: "F-016", title: "Payer un acompte" },
  scenarios: [
    {
      id: "TS-016-1",
      text: "Le montant de l’acompte s’affiche avant le paiement.",
      playedBy: "ci",
      result: "passed",
      note: null,
      returned: false,
    },
    {
      id: "TS-016-2",
      text: "Le paiement passe par Stripe.",
      playedBy: "ci",
      result: "failed",
      note: null,
      returned: true,
    },
    {
      id: "TS-016-6",
      text: "Le parcours marche aussi au clavier.",
      playedBy: "team",
      result: "to_play",
      note: null,
      returned: false,
    },
  ],
  played: { at: "2027-02-25T09:00:00Z", commit: "a3f9c21d0e4b" },
  canRecord: true,
};

function open(
  path: string,
  answers: Record<string, () => Promise<unknown>> = {},
  overview: OverviewRead = OPEN,
) {
  const read = vi.fn((operation: string) => {
    if (operation === "acceptance.overview") return Promise.resolve(overview);
    const answer = answers[operation];
    return answer ? answer() : Promise.reject(new Error(operation));
  });
  const call = vi.fn(async () => ({}));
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
    proposalErrorText: () => undefined,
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

describe("the campaign's overview (KO-1004, board FinRecette)", () => {
  it("says what is left, the checks and the journeys, and opens a group", async () => {
    const { navigate, view, user } = open("/campaign");
    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "5 essais de Marie à faire, 1 anomalie bloquante ouverte",
      }),
    ).toBeTruthy();
    expect(
      screen.getByText("Le procès-verbal part chez Marie dès que les deux sont réglés."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voir les retours" })).toBeTruthy();
    const line = "90 vérifications passées sur 96 · 1 échoue · 5 à jouer";
    expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: line }).getAttribute("aria-valuenow")).toBe(
      "90",
    );
    const table = screen.getByRole("table", { name: "Les parcours de la campagne R-1" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Prestations9 sur 9Automatique et MariePasséchevron_right",
      "Réservation d’un créneau39 sur 40Automatique et MarieEn courschevron_right",
      "Rappels9 sur 11Automatique et MarieÉchecchevron_right",
    ]);
    expect(screen.getByText("1–3 sur 3")).toBeTruthy();
    await user.click(within(table).getByRole("button", { name: /Rappels/ }));
    expect(navigate).toHaveBeenCalledWith("/group/rappels");
    await user.click(screen.getByRole("button", { name: /Réservation d’un créneau39 sur 40/ }));
    expect(navigate).toHaveBeenCalledWith("/group/reservation");
    await a11y(view.container);
  });

  it("says everything is played and offers to send the report once nothing blocks (FinRecettePret)", async () => {
    const { navigate, user } = open("/campaign", {}, READY);
    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Tout est joué, aucune anomalie bloquante",
      }),
    ).toBeTruthy();
    // The button opens the report, where it is sent (KO-1009).
    await user.click(screen.getByRole("button", { name: "Envoyer le procès-verbal à Marie" }));
    expect(navigate).toHaveBeenCalledWith("/report");
    expect(screen.getByText("96 vérifications passées sur 96")).toBeTruthy();
    expect(screen.queryByText(/La CI n’a encore rien rejoué/)).toBeNull();
  });

  it("says what is left when only checks are, and that the CI replayed nothing yet", async () => {
    open(
      "/campaign",
      {},
      {
        ...OPEN,
        client: null,
        canManage: false,
        trials: { toDo: 0, played: 0, total: 0 },
        decide: [],
        returns: { open: 0, blocking: 0 },
        run: null,
        totals: { passed: 1, failed: 0, toPlay: 1, total: 2 },
      },
    );
    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "1 vérification à jouer ou à corriger",
      }),
    ).toBeTruthy();
    expect(
      screen.getByText("Le procès-verbal part chez la cliente dès que c’est réglé."),
    ).toBeTruthy();
    expect(
      screen.getByText("La CI n’a encore rien rejoué sur l’environnement de recette."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Voir les retours" })).toBeNull();
  });

  it("picks a group's or a feature's page from the address once a campaign is open", () => {
    expect(pageOf("/group/rappels", OPEN)).toEqual({ group: "rappels" });
    expect(pageOf("/group/r%C3%A9servation", OPEN)).toEqual({ group: "réservation" });
    expect(pageOf("/feature/f-016", OPEN)).toEqual({ feature: "F-016" });
    expect(pageOf("/feature/F-016", { ...OPEN, campaign: null })).toBe("proposal");
    expect(pageOf("/trial/e-07", OPEN)).toEqual({ trial: "E-07" });
  });
});

describe("a group's checks (KO-1004, board FinRecetteParcours)", () => {
  it("shows its features and Marie's trials, searches them and opens a feature", async () => {
    const { navigate, read, view, user } = open("/group/rappels", {
      "acceptance.group": async () => RAPPELS,
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Rappels" })).toBeTruthy();
    expect(read).toHaveBeenCalledWith("acceptance.group", {
      projectId: "p1",
      versionId: "0.1.0",
      group: "rappels",
    });
    expect(
      screen.getByText("9 sur 11 passent · Ce qui évite les rendez-vous oubliés."),
    ).toBeTruthy();
    const table = screen.getByRole("table", { name: "Les vérifications de Rappels" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Recevoir un rappel par SMS · 4 scénariosAutomatiquev0.1.04 sur 4 passentchevron_right",
      "Recevoir un rappel par e-mail · 2 scénariosAutomatique et l’équipev0.1.01 sur 2 passentchevron_right",
      "Ne plus recevoir de rappels · 3 scénariosÉquipev0.1.0À jouerchevron_right",
      "Essai de Marie : Recevoir le rappel la veilleMariev0.1.0Échoue · TK-115chevron_right",
      "Essai de Marie : Ne plus recevoir de rappelsMariev0.1.0À jouerchevron_right",
    ]);
    expect(screen.getByText("1–5 sur 5")).toBeTruthy();
    const sidebar = within(screen.getByRole("list", { name: "Vue d’ensemble" }));
    expect(sidebar.getByRole("button", { name: /Rappels/ }).getAttribute("aria-current")).toBe(
      "page",
    );
    await user.click(within(table).getByRole("button", { name: /Recevoir un rappel par SMS/ }));
    expect(navigate).toHaveBeenCalledWith("/feature/F-020");
    await user.click(within(table).getByRole("button", { name: /Essai de Marie : Recevoir/ }));
    expect(navigate).toHaveBeenLastCalledWith("/trial/E-07");
    await user.type(screen.getByRole("searchbox", { name: "Rechercher dans Rappels" }), "plus");
    expect(screen.getByText("2 vérifications pour « plus »")).toBeTruthy();
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: "Retour à la campagne" }));
    expect(navigate).toHaveBeenLastCalledWith("/campaign");
  });

  it("says a group is not in the campaign, and a failure with Réessayer", async () => {
    const { user, navigate } = open("/group/nowhere", {
      "acceptance.group": () => Promise.reject({ key: "acceptance.error.noGroup" }),
    });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Ce groupe n’est pas dans la campagne.",
      }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retour à la campagne" }));
    expect(navigate).toHaveBeenCalledWith("/campaign");
    cleanup();
    let answer: () => Promise<GroupRead> = () => Promise.reject(new Error("down"));
    const failed = open("/group/rappels", { "acceptance.group": () => answer() });
    expect(await screen.findByText("Le groupe n’a pas pu être lu.")).toBeTruthy();
    answer = async () => ({ ...RAPPELS, group: { ...RAPPELS.group, description: "" } });
    await failed.user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("9 sur 11 passent")).toBeTruthy();
  });
});

describe("a feature's scenarios (KO-1004, board FinRecetteScenarios)", () => {
  it("shows the criteria as signed and records the team's result", async () => {
    const { call, navigate, view, user } = open("/feature/F-016", {
      "acceptance.feature": async () => F016,
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Payer un acompte" })).toBeTruthy();
    expect(
      screen.getByText(
        "F-016 · 3 scénarios · 2 joués automatiquement le 25 févr. sur le commit a3f9c21, 1 par l’équipe",
      ),
    ).toBeTruthy();
    const table = screen.getByRole("table", { name: "Les scénarios de F-016" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0]?.textContent).toBe(
      "TS-016-1Le montant de l’acompte s’affiche avant le paiement.Passe",
    );
    expect(rows[1]?.textContent).toContain("Un retour attend d’être classé.");
    expect(rows[1]?.textContent).toContain("Échoue");
    expect(
      screen.getByText(/Chaque scénario porte l’étiquette de son critère dans les tests/),
    ).toBeTruthy();
    const sidebar = within(screen.getByRole("list", { name: "Vue d’ensemble" }));
    expect(sidebar.queryByRole("button", { current: "page" })).toBeNull();
    await a11y(view.container);

    await user.click(screen.getByRole("button", { name: "Marquer TS-016-6 passé" }));
    expect(call).toHaveBeenCalledWith("acceptance.recordResult", {
      projectId: "p1",
      versionId: "0.1.0",
      scenario: "TS-016-6",
      result: "passed",
    });
    const last = () => within(table).getAllByRole("row").at(-1) as HTMLElement;
    expect(await within(last()).findByText("Passe")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Marquer TS-016-6 échoué" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Qu’est-ce qui échoue sur TS-016-6 ?",
    });
    await user.type(within(dialog).getByRole("textbox"), "Tab saute le bouton");
    await user.click(within(dialog).getByRole("button", { name: "Marquer échoué" }));
    expect(call).toHaveBeenLastCalledWith("acceptance.recordResult", {
      projectId: "p1",
      versionId: "0.1.0",
      scenario: "TS-016-6",
      result: "failed",
      note: "Tab saute le bouton",
    });
    expect(await screen.findByText("Joué par l’équipe · Tab saute le bouton")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Retour à Paiement de l’acompte" }));
    expect(navigate).toHaveBeenCalledWith("/group/acompte");
  });

  it("says when a result could not be saved, and the other leads", async () => {
    const { call, user } = open("/feature/F-016", {
      "acceptance.feature": async () => F016,
    });
    call.mockRejectedValueOnce(new Error("down"));
    await user.click(await screen.findByRole("button", { name: "Marquer TS-016-6 passé" }));
    expect(await screen.findByText("Le résultat n’a pas pu être enregistré.")).toBeTruthy();
    cleanup();
    const onlyCi = { ...F016, scenarios: F016.scenarios.slice(0, 2), canRecord: false };
    open("/feature/F-016", { "acceptance.feature": async () => onlyCi });
    expect(
      await screen.findByText(
        "F-016 · 2 scénarios joués automatiquement le 25 févr. sur le commit a3f9c21",
      ),
    ).toBeTruthy();
    cleanup();
    open("/feature/F-016", {
      "acceptance.feature": async () => ({ ...onlyCi, played: null }),
    });
    expect(
      await screen.findByText(/F-016 · 2 scénarios · la CI n’a encore rien rejoué/),
    ).toBeTruthy();
    cleanup();
    const team = { ...F016, scenarios: F016.scenarios.slice(2), played: null, canRecord: false };
    open("/feature/F-016", { "acceptance.feature": async () => team });
    expect(await screen.findByText("F-016 · 1 scénario joué par l’équipe")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Marquer/ })).toBeNull();
  });

  it("says a feature is not in the campaign, and a failure", async () => {
    const { user, navigate } = open("/feature/F-099", {
      "acceptance.feature": () => Promise.reject({ key: "acceptance.error.noFeature" }),
    });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Cette fonctionnalité n’est pas dans la campagne.",
      }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retour à la campagne" }));
    expect(navigate).toHaveBeenCalledWith("/campaign");
    cleanup();
    open("/feature/F-016", { "acceptance.feature": () => Promise.reject(new Error("down")) });
    expect(await screen.findByText("Les scénarios n’ont pas pu être lus.")).toBeTruthy();
  });
});

/** Board FinRecetteAnomalie: E-07, Marie's return with her words, classified as a blocking defect. */
const E07: TrialRead = {
  campaign: { key: "R-1", version: "0.1.0", state: "open", commit: "a3f9c21d0e4b" },
  group: { id: "rappels", title: "Rappels" },
  trial: {
    key: "E-07",
    title: "Recevoir le rappel la veille",
    minutes: 3,
    steps: ["Réservez pour demain : le rappel arrive la veille à 18 h."],
    expected: [
      "Le SMS arrive la veille à 18 h.",
      "Il rappelle l’heure du rendez-vous et l’adresse du salon.",
    ],
    state: "returned",
    playedAt: "2027-02-27T10:00:00Z",
  },
  client: "Marie",
  return: {
    words: "Le rappel est arrivé à 17 h, pas à 18 h.",
    at: "2027-02-27T10:00:00Z",
    by: { name: "Marie Lefèvre", initials: "ML" },
    class: "blocking",
    closed: false,
    note: null,
    hasCapture: true,
    capture: { type: "image/png", data: "iVBORw0KGgo=" },
  },
  classification: {
    return: {
      id: "00000000-0000-4000-8000-000000000007",
      title: "Recevoir le rappel la veille",
      words: "Le rappel est arrivé à 17 h, pas à 18 h.",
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
      proposal: {
        class: "blocking",
        reason:
          "Le rappel doit partir à 18 h : c’est un critère validé de la version. La mise en ligne attend la correction.",
      },
      proposed: true,
      note: null,
    },
    nextVersion: "0.2.0",
    canClassify: true,
  },
};

describe("a trial of Marie as the team reads it (KO-1006, board FinRecetteAnomalie)", () => {
  it("shows her answer, her words and capture, the class and what should happen", async () => {
    const { read, navigate, user, view } = open("/trial/E-07", {
      "acceptance.trial": async () => E07,
    });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Essai de Marie : Recevoir le rappel la veille",
      }),
    ).toBeTruthy();
    expect(read).toHaveBeenCalledWith("acceptance.trial", {
      projectId: "p1",
      versionId: "0.1.0",
      trial: "E-07",
      capture: true,
    });
    expect(screen.getByText("E-07 · Rappels · joué par Marie le 27 févr.")).toBeTruthy();
    expect(screen.getByText("Marie a répondu « Ça ne marche pas » et a écrit :")).toBeTruthy();
    expect(screen.getByText("Le rappel est arrivé à 17 h, pas à 18 h.")).toBeTruthy();
    expect(screen.getByRole("img", { name: "La capture d’écran de Marie" })).toBeTruthy();
    expect(screen.getByText("Anomalie bloquante · TK-115, Moussa, en cours")).toBeTruthy();
    expect(
      screen.getByText(
        "Le rappel doit partir à 18 h : c’est un critère validé de la version. La mise en ligne attend la correction.",
      ),
    ).toBeTruthy();
    // Its ticket is started: it stays a blocking defect.
    expect(screen.queryByRole("button", { name: "Changer le type" })).toBeNull();
    expect(screen.getByText("Le SMS arrive la veille à 18 h.")).toBeTruthy();
    // The sidebar marks the trial's group once the page told the window which it is.
    await waitFor(() => {
      const sidebar = within(screen.getByRole("list", { name: "Vue d’ensemble" }));
      expect(sidebar.getByRole("button", { name: /Rappels/ }).getAttribute("aria-current")).toBe(
        "page",
      );
    });
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: "Retour à Rappels" }));
    expect(navigate).toHaveBeenLastCalledWith("/group/rappels");
  });

  it("says when she answered Ça marche, a return to classify, and a trial not played yet", async () => {
    open("/trial/E-07", {
      "acceptance.trial": async () => ({
        ...E07,
        trial: { ...E07.trial, state: "works" },
      }),
    });
    expect(await screen.findByText("Marie a répondu « Ça marche ».")).toBeTruthy();
    expect(screen.queryByText(/Anomalie bloquante/)).toBeNull();
    cleanup();
    const classification = E07.classification as NonNullable<TrialRead["classification"]>;
    open("/trial/E-07", {
      "acceptance.trial": async () => ({
        ...E07,
        return: E07.return && { ...E07.return, class: "to_classify", by: null, capture: null },
        classification: {
          ...classification,
          return: {
            ...classification.return,
            class: "to_classify",
            followUp: { kind: "none" },
            proposal: null,
          },
          canClassify: false,
        },
      }),
    });
    expect(await screen.findByText("À classer")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    cleanup();
    open("/trial/E-08", {
      "acceptance.trial": async () => ({
        ...E07,
        trial: { ...E07.trial, key: "E-08", state: "to_do", playedAt: null },
        return: null,
      }),
    });
    expect(await screen.findByText("E-08 · Rappels · pas encore joué par Marie")).toBeTruthy();
  });

  it("says a trial is not in the campaign, and a failure with Réessayer", async () => {
    const { user, navigate } = open("/trial/E-42", {
      "acceptance.trial": () => Promise.reject({ key: "acceptance.error.noTrial" }),
    });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Cet essai n’est pas dans la campagne.",
      }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retour à la campagne" }));
    expect(navigate).toHaveBeenCalledWith("/campaign");
    cleanup();
    let answer: () => Promise<TrialRead> = () => Promise.reject(new Error("down"));
    const failed = open("/trial/E-07", { "acceptance.trial": () => answer() });
    expect(await screen.findByText("L’essai n’a pas pu être lu.")).toBeTruthy();
    answer = async () => E07;
    await failed.user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("Le rappel est arrivé à 17 h, pas à 18 h.")).toBeTruthy();
  });
});
