// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRead } from "../src/operations/overview.ts";
import type { ReportRead } from "../src/operations/report.ts";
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

/** Board FinRecettePVPasPret: 7 trials of 12, TK-115 in progress. */
const NOT_READY: ReportRead = {
  campaign: CAMPAIGN,
  content: {
    project: "Portail de réservation",
    version: "0.1.0",
    startsOn: "2027-02-25",
    endsOn: "2027-03-03",
    environment: "Recette",
    checks: { passed: 90, total: 96 },
    trials: { played: 7, total: 12 },
    returns: { toFix: 1, fixed: 1, changes: 1, changesIn: null },
    fixed: ["Le rappel part la veille à 18 h"],
    minor: [],
    notes: { lines: [], later: null },
    signer: { name: "Marie Lefèvre", company: "Salon Lumière" },
    commit: "a3f9c21d0e4b",
    production: null,
  },
  conditions: [
    { id: "trials", met: false, played: 7, total: 12 },
    { id: "blocking", met: false, ticket: "TK-115", state: "in_progress", count: 1, toClassify: 0 },
    { id: "checks", met: true, passed: 84, total: 84 },
    { id: "notes", met: true, by: "koklo" },
  ],
  ready: false,
  sent: null,
  signature: null,
  newerCommit: null,
  checkPublished: true,
  canManage: true,
};

const READY: ReportRead = {
  ...NOT_READY,
  content: {
    ...NOT_READY.content,
    checks: { passed: 96, total: 96 },
    trials: { played: 12, total: 12 },
    returns: { toFix: 1, fixed: 2, changes: 1, changesIn: null },
    minor: ["Le bouton est un peu pâle"],
  },
  conditions: [
    { id: "trials", met: true, played: 12, total: 12 },
    { id: "blocking", met: true, ticket: null, state: null, count: 0, toClassify: 0 },
    { id: "checks", met: true, passed: 84, total: 84 },
    { id: "notes", met: true, by: "team" },
  ],
  ready: true,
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

describe("the acceptance report (KO-1009, boards FinRecettePVPasPret, FinRecettePret)", () => {
  it("routes the report and shows what Marie signs, the four conditions and the commit (not ready)", async () => {
    expect(pageOf("/report", OPEN)).toBe("report");
    const { view, navigate, user } = open("/report", {
      "acceptance.report": async () => NOT_READY,
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Procès-verbal de recette" }),
    ).toBeTruthy();
    expect(screen.getByText("Ce que Marie signe")).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 2, name: "Portail de réservation · version 0.1.0" }),
    ).toBeTruthy();
    expect(
      screen.getByText("La version 0.1.0, sur la version de test, du 25 févr. au 3 mars"),
    ).toBeTruthy();
    expect(screen.getByText("90 vérifications passées sur 96 pour l’instant")).toBeTruthy();
    expect(screen.getByText("1 problème à corriger, 1 corrigé, 1 demande")).toBeTruthy();
    expect(screen.getByText("Marie Lefèvre, Salon Lumière")).toBeTruthy();
    const conditions = within(screen.getByRole("list", { name: "Conditions du procès-verbal" }));
    expect(conditions.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "scheduleEn attenteLes 12 essais de Marie sont faits7 sur 12",
      "scheduleEn attenteAucune anomalie bloquante ouverteTK-115 en cours",
      "check_circleFaitLes vérifications automatiques passent84 sur 84",
      "check_circleFaitLes notes de version sont prêtesÉcrites par Koklo",
    ]);
    expect(
      screen.getByText(/la signature est liée au commit a3f9c21 et passe au vert/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Envoyer le procès-verbal à Marie" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Voir les retours" }));
    expect(navigate).toHaveBeenCalledWith("/returns");
    const sidebar = within(screen.getByRole("list", { name: "Pour finir" }));
    expect(
      sidebar.getByRole("button", { name: /Procès-verbal/ }).getAttribute("aria-current"),
    ).toBe("page");
    await a11y(view.container);
  });

  it("sends it once ready, then says it waits for her and withdraws it", async () => {
    let sent = false;
    const { call, user } = open("/report", {
      "acceptance.report": async () =>
        sent
          ? {
              ...READY,
              campaign: { ...CAMPAIGN, state: "sent" },
              sent: { at: "2027-03-03T09:00:00Z", by: "Awa Ndiaye" },
              newerCommit: "b7e0d14aa",
            }
          : READY,
      "acceptance.sendReport": async () => {
        sent = true;
        return {};
      },
    });
    expect(
      await screen.findByText("Les 96 vérifications passent, dont les 12 essais de Marie"),
    ).toBeTruthy();
    expect(screen.getByText("1 problème à corriger, 2 corrigés, 1 demande")).toBeTruthy();
    expect(screen.getByText("Mineur, corrigé après : Le bouton est un peu pâle")).toBeTruthy();
    expect(screen.getByText("Revues par l’équipe")).toBeTruthy();
    expect(screen.getByText("Aucune")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Envoyer le procès-verbal à Marie" }));
    expect(call).toHaveBeenCalledWith("acceptance.sendReport", {
      projectId: "p1",
      versionId: "0.1.0",
    });
    expect(
      await screen.findByText("Envoyé à Marie le 3 mars : il attend sa signature."),
    ).toBeTruthy();
    expect(screen.getByText(/La CI a rejoué le commit b7e0d14 depuis l’envoi/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Reprendre le procès-verbal" }));
    expect(call).toHaveBeenCalledWith("acceptance.withdrawReport", {
      projectId: "p1",
      versionId: "0.1.0",
    });
  });

  it("says why sending failed, a failed read with Réessayer, and other values", async () => {
    const { user } = open("/report", {
      "acceptance.report": async () => ({
        ...READY,
        content: {
          ...READY.content,
          project: "",
          signer: null,
          returns: { toFix: 0, fixed: 0, changes: 0 },
        },
        conditions: [
          READY.conditions[0],
          { id: "blocking", met: false, ticket: null, state: null, count: 0, toClassify: 2 },
          READY.conditions[2],
          { id: "notes", met: false, by: null },
        ],
      }),
      "acceptance.sendReport": async () => Promise.reject({ text: "Pas prêt." }),
    });
    expect(await screen.findByRole("heading", { level: 2, name: "Version 0.1.0" })).toBeTruthy();
    expect(screen.getByText("Aucun retour")).toBeTruthy();
    expect(screen.getByText("Le client")).toBeTruthy();
    expect(screen.getByText("2 retours à classer")).toBeTruthy();
    expect(screen.getByText("Pas encore écrites")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Envoyer le procès-verbal à Marie" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Pas prêt.");
    cleanup();
    open("/report", { "acceptance.report": async () => Promise.reject(new Error("down")) });
    expect(await screen.findByText("Le procès-verbal n’a pas pu être lu.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });

  it("offers nothing to a Designer, and counts blocking defects without a ticket", async () => {
    open("/report", {
      "acceptance.report": async () => ({
        ...NOT_READY,
        canManage: false,
        ready: true,
        conditions: [
          NOT_READY.conditions[0],
          { id: "blocking", met: false, ticket: null, state: null, count: 2, toClassify: 0 },
          NOT_READY.conditions[2],
          { id: "notes", met: true, by: "rules" },
        ],
      }),
    });
    expect(await screen.findByText("2 ouvertes")).toBeTruthy();
    expect(screen.getByText("Écrites d’après la version signée")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Envoyer/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Voir les retours" })).toBeNull();
  });
});

describe("the signed report (KO-1010, board FinRecetteSigne)", () => {
  const SIGNED: ReportRead = {
    ...READY,
    campaign: { ...CAMPAIGN, state: "signed" },
    conditions: [
      READY.conditions[0] as ReportRead["conditions"][number],
      { id: "blocking", met: true, ticket: "TK-115", state: "done", count: 0, toClassify: 0 },
      READY.conditions[2] as ReportRead["conditions"][number],
      READY.conditions[3] as ReportRead["conditions"][number],
    ],
    sent: null,
    signature: {
      decision: "accepted",
      words: "",
      at: "2027-03-03T15:00:00Z",
      by: "Marie Lefèvre",
    },
  };

  it("says when and how Marie signed, and opens Delivery", async () => {
    shell.openApp.mockClear();
    const { user, view } = open("/report", { "acceptance.report": async () => SIGNED });
    expect(await screen.findByText("Signé le 3 mars")).toBeTruthy();
    expect(screen.getByText("Signé par Marie Lefèvre le 3 mars, sans réserve")).toBeTruthy();
    expect(screen.getByText("TK-115 corrigé")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reprendre le procès-verbal" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ouvrir Livraison" }));
    expect(shell.openApp).toHaveBeenCalledWith("delivery");
    await a11y(view.container);
  });

  it("names her reserves", async () => {
    open("/report", {
      "acceptance.report": async () => ({
        ...SIGNED,
        signature: {
          decision: "reserves",
          words: "Le bouton est pâle\nLe logo est flou",
          at: "2027-03-03T15:00:00Z",
          by: null,
        },
      }),
    });
    expect(
      await screen.findByText(
        "Signé par Marie Lefèvre le 3 mars, avec des réserves : Le bouton est pâle · Le logo est flou",
      ),
    ).toBeTruthy();
  });
});
