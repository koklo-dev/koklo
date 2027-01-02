// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProgressRead } from "../src/operations/progress.ts";
import ProgressScreen, {
  featureRoute,
  groupRoute,
  placeOf,
} from "../src/ui/client/progress-screen.tsx";

let current: ModuleHost;
const shell = { openPanel: vi.fn() };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  shell.openPanel.mockClear();
});

const feature = (title: string, state: "ready" | "building" | "coming", checks = 3) => ({
  title,
  summary: `${title}, en bref.`,
  criteria: Array.from({ length: checks }, (_, index) => `${title} : point ${index + 1}.`),
  state,
});

/** Board FinMarieAvancement: 17 features ready out of 28, in six groups. */
const BUILT: ProgressRead = {
  version: "0.1.0",
  brokenDown: true,
  current: "construction",
  steps: {
    idea: "2027-02-02T10:00:00Z",
    preparation: "2027-02-06T10:00:00Z",
    validation: "2027-02-09T10:00:00Z",
    construction: "2027-02-24",
    trials: "2027-02-25",
    trialsEnd: null,
    live: "2027-03-04",
  },
  features: { ready: 17, total: 28 },
  groups: [
    {
      id: "reservation",
      title: "Réservation d’un créneau",
      description: "De la semaine affichée au rendez-vous confirmé.",
      ready: 6,
      total: 12,
      state: "building",
      features: [
        feature("Voir les créneaux libres", "building"),
        feature("Choisir un créneau", "building"),
        ...Array.from({ length: 10 }, (_, index) =>
          feature(`Fonctionnalité ${index + 3}`, index < 6 ? "ready" : "coming", 2),
        ),
      ],
    },
    {
      id: "paiement",
      title: "Paiement de l’acompte",
      description: "L’acompte de 10 €, le reçu et le remboursement.",
      ready: 0,
      total: 4,
      state: "building",
      features: [feature("Payer un acompte", "building", 5)],
    },
    {
      id: "rappels",
      title: "Rappels",
      description: "Ce qui évite les rendez-vous oubliés.",
      ready: 3,
      total: 3,
      state: "ready",
      features: [feature("Recevoir un rappel par SMS", "ready")],
    },
  ],
  canRequest: true,
};

function open(read: () => Promise<ProgressRead>, path = "/") {
  const reads = vi.fn((operation: string) =>
    operation === "tickets.progress" ? read() : Promise.reject(new Error()),
  );
  const call = vi.fn(() => Promise.resolve({ id: "r1" }));
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    read: reads,
    call,
    can: () => true,
    errorOf: () => undefined,
    proposalErrorText: () => "Une demande attend déjà sa réponse.",
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <ProgressScreen appKey="tickets" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { reads, call, navigate, view, user: userEvent.setup() };
}

describe("Marie's Avancement (KO-912)", () => {
  it("names its pages by their path", () => {
    expect(placeOf("/")).toEqual({ kind: "overview" });
    expect(placeOf(groupRoute("reservation"))).toEqual({ kind: "group", group: "reservation" });
    expect(placeOf(featureRoute("reservation", 1))).toEqual({
      kind: "feature",
      group: "reservation",
      index: 1,
    });
    expect(placeOf("/group/reservation/0")).toEqual({ kind: "group", group: "reservation" });
    expect(placeOf("/elsewhere")).toEqual({ kind: "overview" });
  });

  it("shows the next step, the features ready, the six steps and each group (board FinMarieAvancement)", async () => {
    const { navigate, view } = open(() => Promise.resolve(BUILT));
    await screen.findByRole("heading", { level: 1, name: "Avancement" });
    expect(screen.getByText("Prochaine étape : vos essais, vers le 25 févr.")).toBeTruthy();
    expect(screen.getByText(/17 fonctionnalités prêtes sur 28/)).toBeTruthy();
    const steps = within(screen.getByRole("list", { name: "Les étapes de votre projet" }));
    expect(steps.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "check_circleVotre idée, terminéele 2 févr.",
      "check_circlePréparation, terminéele 6 févr.",
      "check_circleVotre validation, terminéesignée le 9 févr.",
      "radio_button_checkedConstruction, en coursjusqu’au 24 févr.",
      "radio_button_uncheckedVos essais, à venirvers le 25 févr.",
      "radio_button_uncheckedMise en ligne, à venirdébut mars",
    ]);
    const table = within(screen.getByRole("table", { name: "Les groupes de votre site" }));
    const payment = table.getByText("Paiement de l’acompte").closest("tr") as HTMLElement;
    expect(within(payment).getByText("0 sur 4 prêtes")).toBeTruthy();
    expect(within(payment).getByText("En construction")).toBeTruthy();
    const reminders = table.getByText("Rappels").closest("tr") as HTMLElement;
    expect(within(reminders).getByText("Prêt")).toBeTruthy();
    expect(screen.getByText("1–3 sur 3")).toBeTruthy();
    await userEvent.setup().click(table.getByRole("button", { name: /Réservation d’un créneau/ }));
    expect(navigate).toHaveBeenCalledWith("/group/reservation");
    const results = await axe.run(view.container, { rules: { region: { enabled: false } } });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });

  it("reads the trials' days from her campaign once it is open (KO-1012)", async () => {
    open(() =>
      Promise.resolve({
        ...BUILT,
        current: "acceptance" as const,
        steps: { ...BUILT.steps, trials: "2027-02-25", trialsEnd: "2027-03-03" },
      }),
    );
    const steps = within(await screen.findByRole("list", { name: "Les étapes de votre projet" }));
    expect(steps.getByText("du 25 févr. au 3 mars")).toBeTruthy();
    expect(steps.getByText("début mars")).toBeTruthy();
  });

  it("says everything is ready for her trials once every feature is", async () => {
    open(() => Promise.resolve({ ...BUILT, features: { ready: 28, total: 28 } }));
    expect(await screen.findByText("Tout est prêt pour vos essais.")).toBeTruthy();
    expect(screen.queryByText(/Prochaine étape/)).toBeNull();
  });

  it("lists a group's features ten a page, with what to check and their readiness, and searches them", async () => {
    const { navigate, user } = open(() => Promise.resolve(BUILT), "/group/reservation");
    await screen.findByRole("heading", { level: 1, name: "Réservation d’un créneau" });
    expect(screen.getByText("6 sur 12 prêtes")).toBeTruthy();
    const table = within(screen.getByRole("table", { name: "Les fonctionnalités du groupe" }));
    expect(table.getAllByRole("row")).toHaveLength(11);
    const first = table.getByText("Voir les créneaux libres").closest("tr") as HTMLElement;
    expect(within(first).getByText("3 choses à vérifier")).toBeTruthy();
    expect(within(first).getByText("En construction")).toBeTruthy();
    expect(screen.getByText("1–10 sur 12")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(screen.getByText("11–12 sur 12")).toBeTruthy();
    await user.type(
      screen.getByRole("searchbox", { name: "Rechercher une fonctionnalité" }),
      "creneau",
    );
    expect(screen.getByText("1–2 sur 2")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Choisir un créneau/ }));
    expect(navigate).toHaveBeenCalledWith("/group/reservation/2");
    await user.clear(screen.getByRole("searchbox", { name: "Rechercher une fonctionnalité" }));
    await user.type(
      screen.getByRole("searchbox", { name: "Rechercher une fonctionnalité" }),
      "zzz",
    );
    expect(screen.getByText("Rien ne parle de « zzz » dans ce groupe.")).toBeTruthy();
    const sidebar = screen.getByRole("button", { name: /Paiement de l’acompte/ });
    await user.click(sidebar);
    expect(navigate).toHaveBeenCalledWith("/group/paiement");
    await user.click(screen.getByRole("button", { name: "Retour à Avancement" }));
    expect(navigate).toHaveBeenCalledWith("/");
  });

  it("reads a feature, moves to the next, asks Koklo and asks the team for a change", async () => {
    const { call, navigate, user } = open(() => Promise.resolve(BUILT), "/group/reservation/2");
    await screen.findByRole("heading", { level: 1, name: "Choisir un créneau" });
    expect(
      screen.getByText("2 sur 12 dans Réservation d’un créneau · En construction"),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("list", { name: "Ce qui doit marcher, dans l’ordre" })).getAllByRole(
        "listitem",
      ),
    ).toHaveLength(3);
    await user.keyboard("j");
    expect(navigate).toHaveBeenCalledWith("/group/reservation/3");
    await user.click(screen.getByRole("button", { name: "Un mot pas clair ?" }));
    expect(shell.openPanel).toHaveBeenCalledWith("koklo");
    await user.click(screen.getByRole("button", { name: "Demander un changement" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Demander un changement" }));
    expect(dialog.getByText("Choisir un créneau, dans Réservation d’un créneau")).toBeTruthy();
    await user.type(dialog.getByRole("textbox"), "Dix minutes, c’est court.");
    await user.click(dialog.getByRole("button", { name: "Envoyer à l’équipe" }));
    expect(call).toHaveBeenCalledWith("functional.requestChange", {
      projectId: "p1",
      group: "reservation",
      feature: 2,
      text: "Dix minutes, c’est court.",
    });
    expect(await screen.findByText(/Votre demande est partie/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the dialog and says why when the request fails, and offers no change without the right", async () => {
    const { call, user } = open(() => Promise.resolve(BUILT), "/group/reservation/2");
    call.mockRejectedValueOnce(new Error("waiting"));
    await user.click(await screen.findByRole("button", { name: "Demander un changement" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByRole("textbox"), "Encore");
    await user.click(dialog.getByRole("button", { name: "Envoyer à l’équipe" }));
    expect(await dialog.findByRole("alert")).toHaveProperty(
      "textContent",
      "Une demande attend déjà sa réponse.",
    );
    await user.click(dialog.getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    open(() => Promise.resolve({ ...BUILT, canRequest: false }), "/group/reservation/2");
    await screen.findByRole("heading", { level: 1, name: "Choisir un créneau" });
    expect(screen.queryByRole("button", { name: "Demander un changement" })).toBeNull();
  });

  it("says what is not there yet, a page out of the version, the loading and a failure with Réessayer", async () => {
    open(() => Promise.resolve({ ...BUILT, brokenDown: false, groups: [] }));
    expect(await screen.findByText("La construction n’a pas encore commencé")).toBeTruthy();
    cleanup();
    open(() => Promise.resolve(BUILT), "/group/nowhere");
    expect(
      await screen.findByText("Cette page n’est pas dans la version en construction."),
    ).toBeTruthy();
    cleanup();
    open(() => new Promise(() => undefined));
    expect(screen.getByText("Lecture de l’avancement…")).toBeTruthy();
    cleanup();
    let fail = true;
    const { reads, user } = open(() =>
      fail ? Promise.reject(new Error("down")) : Promise.resolve(BUILT),
    );
    await screen.findByText("L’avancement n’a pas pu être lu.");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await screen.findByRole("heading", { level: 1, name: "Avancement" });
    expect(reads).toHaveBeenCalledTimes(2);
  });
});
