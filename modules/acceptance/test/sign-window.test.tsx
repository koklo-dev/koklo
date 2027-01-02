// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrialsRead } from "../src/operations/client-trials.ts";
import type { ClientReport } from "../src/ui/client/sign.tsx";
import TrialsScreen, { placeOf } from "../src/ui/client/trials-screen.tsx";

let current: ModuleHost;
const shell = { openPanel: vi.fn(), showDesktop: vi.fn(), layer: null };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => cleanup());

/** Board FinMarieEssaisFaits: her 12 trials played (one group here). */
const DONE: TrialsRead = {
  campaign: {
    endsOn: "2027-03-03",
    environment: { name: "Recette", url: "https://recette.salon-lumiere.fr/", note: "" },
    state: "sent",
  },
  played: 2,
  total: 2,
  groups: [
    {
      id: "prestations",
      title: "Prestations",
      description: "",
      played: 2,
      total: 2,
      state: "done",
      trials: [],
    },
  ],
  canTry: false,
  agency: "Atelier Lumière",
};

const FINGERPRINT = "a".repeat(64);

/** Board FinMariePVSigner: the report the team sent her. */
const SENT: ClientReport = {
  report: {
    campaign: "R-1",
    fingerprint: FINGERPRINT,
    sentAt: "2027-03-03T09:00:00Z",
    signature: null,
    content: {
      project: "Portail de réservation",
      version: "0.1.0",
      startsOn: "2027-02-25",
      endsOn: "2027-03-03",
      environment: "recette.salon-lumiere.fr",
      checks: { passed: 96, total: 96 },
      trials: { played: 12, total: 12 },
      returns: { toFix: 0, fixed: 2, changes: 1, changesIn: "0.2.0" },
      fixed: ["Le rappel part bien la veille à 18 h"],
      minor: [],
      notes: { lines: [], later: "Choisir le montant de l’acompte, dans la version 0.2.0" },
      signer: { name: "Marie Lefèvre", company: "Salon Lumière" },
      production: "reserver.salon-lumiere.fr",
    },
  },
  canSign: true,
};

const SIGNED: ClientReport = {
  report: {
    ...(SENT.report as NonNullable<ClientReport["report"]>),
    signature: { decision: "accepted", words: "", at: "2027-03-03T15:00:00Z" },
  },
  canSign: false,
};

function open(
  path: string,
  report: ClientReport | null,
  call: (operation: string, input: unknown) => Promise<unknown> = async () => ({}),
) {
  const read = vi.fn((operation: string) => {
    if (operation === "acceptance.trials") return Promise.resolve(DONE);
    if (operation === "acceptance.clientReport" && report) return Promise.resolve(report);
    return Promise.reject(new Error(operation));
  });
  const calls = vi.fn(call);
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    call: calls,
    read,
    can: () => true,
    errorOf: (error: unknown) =>
      error && typeof error === "object" && "key" in error
        ? {
            key: String((error as { key: string }).key),
            params: (error as { params?: Record<string, unknown> }).params ?? {},
          }
        : undefined,
    proposalErrorText: () => undefined,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <TrialsScreen appKey="acceptance" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { read, call: calls, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("Marie signs the acceptance report (KO-1010)", () => {
  it("names her thanks pages", () => {
    expect(placeOf("/report")).toEqual({ kind: "report", declined: false });
    expect(placeOf("/report/declined")).toEqual({ kind: "report", declined: true });
  });

  it("says the team prepares the report before it is sent", async () => {
    open("/", { report: null, canSign: false });
    expect(await screen.findByText("Tous vos essais sont faits")).toBeTruthy();
    expect(
      await screen.findByText("Vos essais sont faits. L’équipe prépare le procès-verbal."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Signer le procès-verbal" })).toBeNull();
  });

  it("signs it with reserves from her overview (FinMarieEssaisFaits, FinMariePVSigner)", async () => {
    const { call, navigate, user, view } = open("/", SENT);
    expect(
      await screen.findByText("Signez le procès-verbal : votre site pourra être mis en ligne."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Signer le procès-verbal" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Portail de réservation · version 0.1.0")).toBeTruthy();
    expect(dialog.getByText("12 faits, du 25 févr. au 3 mars")).toBeTruthy();
    expect(dialog.getByText("Le rappel part bien la veille à 18 h")).toBeTruthy();
    expect(dialog.getByText("Choisir le montant de l’acompte, dans la version 0.2.0")).toBeTruthy();
    const accepted = dialog.getByRole("radio", {
      name: "Je valide la version, elle peut être mise en ligne",
    }) as HTMLInputElement;
    expect(accepted.checked).toBe(true);
    await a11y(document.body);
    await user.click(
      dialog.getByRole("radio", { name: "Je valide, avec des réserves à corriger après" }),
    );
    const submit = dialog.getByRole("button", { name: "Signer" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    await user.type(
      dialog.getByRole("textbox", { name: "Vos réserves, une par ligne" }),
      "Le bouton est pâle",
    );
    await user.click(submit);
    expect(call).toHaveBeenCalledWith("acceptance.sign", {
      projectId: "p1",
      fingerprint: FINGERPRINT,
      decision: "reserves",
      words: "Le bouton est pâle",
    });
    expect(navigate).toHaveBeenCalledWith("/report");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(view.container).toBeTruthy();
  });

  it("says why her signature is refused, and declines it in her words", async () => {
    let refuse: unknown = { key: "acceptance.error.reportWithdrawn" };
    const { navigate, user } = open("/", SENT, async () => {
      if (refuse) throw refuse;
      return {};
    });
    await user.click(await screen.findByRole("button", { name: "Signer le procès-verbal" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Signer" }));
    expect((await dialog.findByRole("alert")).textContent).toBe(
      "L’équipe a repris le procès-verbal : il n’attend plus votre signature. Elle vous le renverra.",
    );
    refuse = { key: "acceptance.error.reportChanged" };
    await user.click(dialog.getByRole("button", { name: "Signer" }));
    expect((await dialog.findByRole("alert")).textContent).toMatch(/a changé/);
    refuse = { key: "acceptance.error.signWords", params: { decision: "reserves" } };
    await user.click(dialog.getByRole("button", { name: "Signer" }));
    expect((await dialog.findByRole("alert")).textContent).toBe(
      "Écrivez vos réserves, une par ligne.",
    );
    refuse = new Error("down");
    await user.click(dialog.getByRole("button", { name: "Signer" }));
    expect((await dialog.findByRole("alert")).textContent).toBe(
      "La signature n’est pas partie. Réessayez.",
    );
    refuse = null;
    await user.click(dialog.getByRole("radio", { name: "Je ne valide pas encore" }));
    await user.type(
      dialog.getByRole("textbox", { name: "Ce qui manque encore" }),
      "Le paiement ne marche pas",
    );
    await user.click(dialog.getByRole("button", { name: "Envoyer" }));
    expect(navigate).toHaveBeenCalledWith("/report/declined");
  });

  it("closes the dialog with Pas encore", async () => {
    const { user } = open("/", SENT);
    await user.click(await screen.findByRole("button", { name: "Signer le procès-verbal" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Pas encore" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("thanks her once signed, with where the site goes live (FinMariePVSigne)", async () => {
    shell.showDesktop.mockClear();
    const { user, view } = open("/report", SIGNED);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Merci Marie, votre site peut être mis en ligne",
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "L’équipe le met en ligne sur reserver.salon-lumiere.fr. Vous serez prévenue, et une copie du procès-verbal part par e-mail.",
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retour au bureau" }));
    expect(shell.showDesktop).toHaveBeenCalled();
    await a11y(view.container);
  });

  it("shows her signed report from the overview, her refusal's thanks, and nothing waiting", async () => {
    const { navigate, user } = open("/", SIGNED);
    await user.click(await screen.findByRole("button", { name: "Voir le procès-verbal" }));
    expect(navigate).toHaveBeenCalledWith("/report");
    cleanup();
    open("/report/declined", { report: null, canSign: false });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Merci, l’équipe reprend la main" }),
    ).toBeTruthy();
    cleanup();
    open("/report", { report: null, canSign: false });
    expect(
      await screen.findByText("Aucun procès-verbal n’attend votre signature pour l’instant."),
    ).toBeTruthy();
    cleanup();
    open("/report", {
      ...SIGNED,
      report: {
        ...(SIGNED.report as NonNullable<ClientReport["report"]>),
        content: {
          ...(SIGNED.report as NonNullable<ClientReport["report"]>).content,
          production: null,
          signer: null,
        },
        signature: { decision: "reserves", words: "Le logo", at: "2027-03-03T15:00:00Z" },
      },
    });
    expect(
      await screen.findByText(/^L’équipe le met en ligne\. .*Vos réserves sont transmises/),
    ).toBeTruthy();
  });
});
