// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRead } from "../src/operations/overview.ts";
import type { ProposalRead } from "../src/operations/read-proposal.ts";
import AcceptanceScreen from "../src/ui/app/acceptance-screen.tsx";
import { linesOf } from "../src/ui/app/trial-dialog.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), hasApp: () => true };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => cleanup());

const OVERVIEW: OverviewRead = {
  version: { number: "0.1.0", state: "construction" },
  tickets: { total: 14, done: 14 },
  built: true,
  proposal: { scenarios: 7, trials: 2 },
  campaign: null,
  groups: [],
  totals: { passed: 0, failed: 0, toPlay: 0, total: 0 },
  trials: { toDo: 0, played: 0, total: 0 },
  decide: [],
  allPlayed: false,
  client: null,
  run: null,
  returns: { open: 0, blocking: 0 },
  report: "not_ready",
  canManage: true,
};

const trial = (number: number, group: string, title: string) => ({
  key: `E-0${number}`,
  number,
  group: { id: group, title: group === "acompte" ? "Paiement de l’acompte" : "Prestations" },
  features: [group === "acompte" ? "F-016" : "F-001"],
  title,
  steps: ["Ouvrir le site"],
  expected: ["Ça marche"],
  minutes: 3,
  state: "to_do" as const,
  namedBy: "rules" as const,
});

/** The salon's v0.1.0 built, Koklo's proposal waiting with two trials, worded by the rules. */
const PROPOSED: ProposalRead = {
  version: { number: "0.1.0", state: "construction" },
  built: true,
  openTickets: 0,
  openCampaign: null,
  nextKey: "R-1",
  proposal: {
    id: "00000000-0000-4000-8000-000000000001",
    namedBy: "rules",
    createdAt: "2027-02-25T09:00:00.000Z",
    scenarios: 7,
    groups: 2,
    trials: [
      trial(1, "prestations", "Voir les prestations"),
      trial(2, "acompte", "Payer un acompte"),
    ],
  },
  groups: [
    { id: "prestations", title: "Prestations", features: [{ id: "F-001", title: "Voir" }] },
    { id: "acompte", title: "Paiement de l’acompte", features: [{ id: "F-016", title: "Payer" }] },
  ],
  defaults: {
    environment: { name: "Recette", url: "https://recette.portail.fr" },
    repository: "atelier-lumiere/portail",
    commit: null,
    startsOn: "2027-02-25",
    endsOn: "2027-03-04",
  },
  client: "Marie",
  canManage: true,
};

function open(proposals: ProposalRead[], writes: Record<string, () => Promise<unknown>> = {}) {
  let reads = 0;
  const read = vi.fn((operation: string) => {
    if (operation === "acceptance.overview") return Promise.resolve(OVERVIEW);
    if (operation === "acceptance.proposal") {
      const answer = proposals[Math.min(reads, proposals.length - 1)];
      reads += 1;
      return Promise.resolve(answer);
    }
    return Promise.reject(new Error(operation));
  });
  const call = vi.fn((operation: string) =>
    (writes[operation] ?? (() => Promise.reject(new Error(operation))))(),
  );
  const navigate = vi.fn();
  const changed = vi.fn();
  current = {
    projectId: "p1",
    version: "0.1.0",
    call,
    read,
    changed,
    can: () => true,
    errorOf: () => undefined,
    proposalErrorText: (error: unknown) =>
      error instanceof Error && error.message === "said" ? "Refusé par l’API" : undefined,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <AcceptanceScreen appKey="acceptance" path="/proposal" params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { call, read, navigate, changed, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("the proposed campaign (KO-1002)", () => {
  it("shows Koklo's card, the rules' notice and Marie's trials", async () => {
    const { view } = open([PROPOSED]);
    expect(await screen.findByText("Koklo propose la campagne R-1")).toBeTruthy();
    expect(
      screen.getByText(
        "7 scénarios, un par critère, et 2 essais pour Marie, deux par groupe au plus.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Sans l’IA de Koklo");
    const table = screen.getByRole("table", { name: "Essais de Marie" });
    expect(within(table).getByText("Payer un acompte")).toBeTruthy();
    expect(within(table).getByText("Paiement de l’acompte")).toBeTruthy();
    expect(within(table).getAllByText("3 min")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Ouvrir la campagne R-1" })).toBeTruthy();
    await a11y(view.container);
  });

  it("asks Koklo for a proposal when none waits, once", async () => {
    const { call, changed } = open([{ ...PROPOSED, proposal: null }, PROPOSED], {
      "acceptance.proposeCampaign": async () => ({ naming: "rules" }),
    });
    expect(await screen.findByText("Koklo propose la campagne R-1")).toBeTruthy();
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith("acceptance.proposeCampaign", {
      projectId: "p1",
      versionId: "0.1.0",
    });
    expect(changed).toHaveBeenCalled();
  });

  it("says Koklo could not propose, and tries again", async () => {
    let calls = 0;
    const { user, call } = open([{ ...PROPOSED, proposal: null }, PROPOSED], {
      "acceptance.proposeCampaign": () => {
        calls += 1;
        return calls === 1
          ? Promise.reject(new Error("down"))
          : Promise.resolve({ naming: "koklo" });
      },
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Koklo n’a pas pu proposer la campagne.");
    await user.click(within(alert).getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("Koklo propose la campagne R-1")).toBeTruthy();
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("reads only for a Designer: no proposal asked, no edit, no form", async () => {
    const { call } = open([{ ...PROPOSED, canManage: false }]);
    expect(await screen.findByText("Koklo propose la campagne R-1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Modifier E-01" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ajouter un essai" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ouvrir la campagne R-1" })).toBeNull();
    expect(
      screen.getByText("Seuls l’Owner, l’Admin et les développeurs ouvrent la campagne."),
    ).toBeTruthy();
    cleanup();
    open([{ ...PROPOSED, proposal: null, canManage: false }]);
    expect(
      await screen.findByText("Seuls l’Owner, l’Admin et les développeurs ouvrent la campagne."),
    ).toBeTruthy();
    expect(call).not.toHaveBeenCalled();
  });

  it("edits a trial in its dialog, and removes one, saying a refusal", async () => {
    const { user, call } = open([PROPOSED], {
      "acceptance.editTrial": async () => ({ version: "0.1.0", trial: "E-02" }),
      "acceptance.removeTrial": () => Promise.reject(new Error("said")),
    });
    await user.click(await screen.findByRole("button", { name: "Modifier E-02" }));
    const dialog = await screen.findByRole("dialog", { name: "Modifier E-02" });
    const title = within(dialog).getByLabelText("Ce qu’elle fait");
    await user.clear(title);
    await user.type(title, "Payer 10 €");
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(call).toHaveBeenCalledWith("acceptance.editTrial", {
      projectId: "p1",
      versionId: "0.1.0",
      trial: "E-02",
      title: "Payer 10 €",
      steps: ["Ouvrir le site"],
      expected: ["Ça marche"],
      minutes: 3,
    });
    await user.click(screen.getByRole("button", { name: "Retirer E-01" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Refusé par l’API");
  });

  it("adds a trial in a group of the signed version, and keeps the words on a refusal", async () => {
    const { user, call } = open([PROPOSED], {
      "acceptance.addTrial": () => Promise.reject(new Error("down")),
    });
    await user.click(await screen.findByRole("button", { name: "Ajouter un essai" }));
    const dialog = await screen.findByRole("dialog", { name: "Ajouter un essai" });
    await user.selectOptions(within(dialog).getByLabelText("Groupe"), "acompte");
    await user.type(
      within(dialog).getByLabelText("Ce qu’elle fait"),
      "Payer avec une carte refusée",
    );
    await user.type(
      within(dialog).getByLabelText("Ce qui doit se passer (une ligne chacun, 4 au plus)"),
      "La carte est refusée",
    );
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "L’essai n’a pas pu être enregistré.",
    );
    expect(call).toHaveBeenCalledWith(
      "acceptance.addTrial",
      expect.objectContaining({
        group: "acompte",
        features: ["F-016"],
        expected: ["La carte est refusée"],
      }),
    );
    expect((within(dialog).getByLabelText("Ce qu’elle fait") as HTMLInputElement).value).toBe(
      "Payer avec une carte refusée",
    );
  });

  it("opens the campaign only after its confirmation, then goes to the campaign", async () => {
    const { user, call, navigate } = open([PROPOSED], {
      "acceptance.open": async () => ({ campaign: "R-1" }),
    });
    const submit = await screen.findByRole("button", { name: "Ouvrir la campagne R-1" });
    await user.click(submit);
    expect(screen.getByRole("alert").textContent).toBe(
      "Vérifiez le nom, l’adresse, le dépôt et le commit.",
    );
    await user.type(screen.getByLabelText("Commit essayé"), "A3F9C21");
    await user.click(submit);
    const confirm = await screen.findByRole("alertdialog", { name: "Ouvrir la campagne R-1 ?" });
    expect(call).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Ouvrir et prévenir Marie" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/campaign"));
    expect(call).toHaveBeenCalledWith("acceptance.open", {
      projectId: "p1",
      versionId: "0.1.0",
      environment: {
        name: "Recette",
        url: "https://recette.portail.fr",
        note: "C’est comme le vrai site, mais rien n’y est payé pour de vrai.",
      },
      repository: "atelier-lumiere/portail",
      commit: "A3F9C21",
      endsOn: "2027-03-04",
    });
  });

  it("keeps one line per step, four at most", () => {
    expect(linesOf(" a \n\n b\nc\nd\ne")).toEqual(["a", "b", "c", "d"]);
  });
});
