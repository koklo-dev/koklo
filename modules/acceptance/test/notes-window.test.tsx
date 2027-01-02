// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NotesRead } from "../src/operations/notes.ts";
import type { OverviewRead } from "../src/operations/overview.ts";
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

const NOTES: NotesRead = {
  campaign: CAMPAIGN,
  client: "Marie",
  notes: {
    lines: [
      {
        group: "acompte",
        title: "Paiement de l’acompte",
        text: "Un acompte de 10 € confirme le rendez-vous.",
      },
      { group: "rappels", title: "Rappels", text: "La veille à 18 h, un SMS rappelle l’heure." },
    ],
    audience: "Marie et l’équipe du salon",
    later: "La fidélité arrive dans la version 0.2.0.",
    writtenBy: "koklo",
    editedBy: null,
    editedAt: null,
    writtenAt: "2027-02-25T09:00:00Z",
  },
  canEdit: true,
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

describe("the release notes (KO-1008, board FinRecetteNotes)", () => {
  it("routes the notes and shows one row per group, Pour la suite and where they go", async () => {
    expect(pageOf("/notes", OPEN)).toBe("notes");
    const { view } = open("/notes", { "acceptance.notes": async () => NOTES });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Notes de version 0.1.0" }),
    ).toBeTruthy();
    expect(
      screen.getByText("Écrites par Koklo, sans jargon, pour Marie et l’équipe du salon"),
    ).toBeTruthy();
    expect(screen.getByText("Un acompte de 10 € confirme le rendez-vous.")).toBeTruthy();
    expect(screen.getByText("Pour la suite")).toBeTruthy();
    expect(screen.getByText("La fidélité arrive dans la version 0.2.0.")).toBeTruthy();
    expect(screen.getByText(/Elles partent avec le procès-verbal/)).toBeTruthy();
    const sidebar = within(screen.getByRole("list", { name: "Pour finir" }));
    expect(
      sidebar.getByRole("button", { name: /Notes de version/ }).getAttribute("aria-current"),
    ).toBe("page");
    await a11y(view.container);
  });

  it("asks Koklo once when none are written, with skeleton rows meanwhile", async () => {
    let written = false;
    let finish: () => void = () => undefined;
    const { call } = open("/notes", {
      "acceptance.notes": async () => (written ? NOTES : { ...NOTES, notes: null }),
      "acceptance.writeNotes": () =>
        new Promise((resolve) => {
          finish = () => {
            written = true;
            resolve({ written: true, writtenBy: "koklo", lines: 2 });
          };
        }),
    });
    expect(await screen.findByText("Koklo écrit les notes de version…")).toBeTruthy();
    expect(call).toHaveBeenCalledWith("acceptance.writeNotes", { projectId: "p1" });
    finish();
    expect(await screen.findByText("Un acompte de 10 € confirme le rendez-vous.")).toBeTruthy();
    expect(
      call.mock.calls.filter(([operation]) => operation === "acceptance.writeNotes"),
    ).toHaveLength(1);
  });

  it("says the rules wrote them, or who reviewed them, and nothing for later", async () => {
    open("/notes", {
      "acceptance.notes": async () => ({
        ...NOTES,
        client: null,
        notes: { ...(NOTES.notes as object), audience: null, writtenBy: "rules", later: null },
      }),
    });
    expect(
      await screen.findByText(
        "Écrites d’après les fonctionnalités signées, pour le client et son équipe",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Pour la suite")).toBeNull();
    cleanup();
    open("/notes", {
      "acceptance.notes": async () => ({
        ...NOTES,
        notes: { ...(NOTES.notes as object), writtenBy: "team", editedBy: "Awa Ndiaye" },
      }),
    });
    expect(await screen.findByText("Écrites par Koklo, revues par Awa")).toBeTruthy();
    cleanup();
    open("/notes", {
      "acceptance.notes": async () => ({
        ...NOTES,
        notes: { ...(NOTES.notes as object), writtenBy: "team", editedBy: null, audience: null },
      }),
    });
    expect(await screen.findByText("Écrites par Koklo, revues par l’équipe")).toBeTruthy();
  });

  it("edits the lines by hand, and asks Koklo to rewrite them", async () => {
    const { call, user, view } = open("/notes", {
      "acceptance.notes": async () => NOTES,
      "acceptance.editNotes": async () => ({ lines: 2, writtenBy: "team" }),
      "acceptance.writeNotes": async () => ({ written: true, writtenBy: "koklo", lines: 2 }),
    });
    await user.click(await screen.findByRole("button", { name: "Modifier" }));
    const box = screen.getByRole("textbox", { name: "Rappels" });
    await user.clear(box);
    expect(
      (screen.getByRole("button", { name: "Enregistrer" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await user.type(box, "Un SMS la veille.");
    await user.clear(screen.getByRole("textbox", { name: "Pour la suite" }));
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(call).toHaveBeenCalledWith("acceptance.editNotes", {
      projectId: "p1",
      lines: [
        { group: "acompte", text: "Un acompte de 10 € confirme le rendez-vous." },
        { group: "rappels", text: "Un SMS la veille." },
      ],
      later: null,
    });
    await user.click(await screen.findByRole("button", { name: "Modifier" }));
    await user.click(screen.getByRole("button", { name: "Réécrire avec Koklo" }));
    expect(call).toHaveBeenCalledWith("acceptance.writeNotes", { projectId: "p1", rewrite: true });
    expect(await screen.findByRole("button", { name: "Modifier" })).toBeTruthy();
  });

  it("says a save or a rewrite that failed, and Annuler leaves them as they were", async () => {
    const { user } = open("/notes", {
      "acceptance.notes": async () => NOTES,
      "acceptance.editNotes": async () => Promise.reject(new Error("down")),
      "acceptance.writeNotes": async () => Promise.reject({ text: "Koklo est indisponible." }),
    });
    await user.click(await screen.findByRole("button", { name: "Modifier" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(
      await screen.findByText("Les notes de version n’ont pas été enregistrées. Réessayez."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Réécrire avec Koklo" }));
    expect(await screen.findByText("Koklo est indisponible.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Annuler" }));
    expect(screen.getByText("La fidélité arrive dans la version 0.2.0.")).toBeTruthy();
  });

  it("reads none without the right to write them, and says a read that failed", async () => {
    open("/notes", {
      "acceptance.notes": async () => ({ ...NOTES, notes: null, canEdit: false }),
    });
    expect(await screen.findByText("Pas encore de notes de version")).toBeTruthy();
    cleanup();
    const { user, read } = open("/notes", {
      "acceptance.notes": async () => Promise.reject(new Error("down")),
    });
    expect(await screen.findByText("Les notes de version n’ont pas pu être lues.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() =>
      expect(read.mock.calls.filter(([operation]) => operation === "acceptance.notes").length).toBe(
        2,
      ),
    );
  });
});
