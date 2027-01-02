// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrialsRead } from "../src/operations/client-trials.ts";
import TrialsScreen, { placeOf } from "../src/ui/client/trials-screen.tsx";

let current: ModuleHost;
const shell = { openPanel: vi.fn(), openApp: vi.fn(), hasApp: () => true, layer: null };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => cleanup());

const trial = (
  key: string,
  title: string,
  state: TrialsRead["groups"][number]["trials"][number]["state"],
  answer: TrialsRead["groups"][number]["trials"][number]["answer"] = null,
) => ({
  key,
  title,
  minutes: 3,
  steps: [
    "Ouvrez la version de test : recette.salon-lumiere.fr.",
    "Annulez depuis l’e-mail de confirmation, plus de 24 h avant.",
    "Regardez si tout se passe comme écrit ci-dessous.",
  ],
  expected: [
    "Le rendez-vous est annulé et le créneau se libère.",
    "Un e-mail confirme le remboursement des 10 €.",
  ],
  state,
  answer,
});

/** Boards FinMarieEssaisAccueil, FinMarieEssaisGroupe, FinMarieEssai: 7 trials done out of 12 (three groups here). */
const TRIALS: TrialsRead = {
  campaign: {
    endsOn: "2027-03-03",
    environment: {
      name: "Recette",
      url: "https://recette.salon-lumiere.fr/",
      note: "comme le vrai site, mais rien n’y est payé pour de vrai",
    },
    state: "open",
  },
  played: 4,
  total: 6,
  groups: [
    {
      id: "prestations",
      title: "Prestations",
      description: "Ce que le salon propose.",
      played: 2,
      total: 2,
      state: "done",
      trials: [
        trial("E-01", "Trouver une prestation", "works"),
        trial("E-02", "Voir une coupe", "works"),
      ],
    },
    {
      id: "acompte",
      title: "Paiement de l’acompte",
      description: "L’acompte de 10 €, le reçu et le remboursement.",
      played: 1,
      total: 2,
      state: "to_do",
      trials: [
        trial("E-05", "Payer l’acompte de 10 €", "idea_sent"),
        trial("E-06", "Annuler et être remboursée", "to_do"),
      ],
    },
    {
      id: "rappels",
      title: "Rappels",
      description: "",
      played: 1,
      total: 2,
      state: "returned",
      trials: [
        trial("E-07", "Recevoir le rappel la veille", "returned", {
          words: "Le rappel est arrivé à 17 h, pas à 18 h.",
          kind: "fixing",
          note: null,
        }),
        trial("E-08", "Arrêter", "to_replay"),
      ],
    },
  ],
  canTry: true,
  agency: "Atelier Lumière",
};

function open(path: string, data: TrialsRead | "fails" = TRIALS, call = vi.fn(async () => ({}))) {
  const read = vi.fn((operation: string) =>
    operation === "acceptance.trials" && data !== "fails"
      ? Promise.resolve(data)
      : Promise.reject(new Error(operation)),
  );
  const navigate = vi.fn();
  current = {
    projectId: "p1",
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
      <TrialsScreen appKey="acceptance" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { read, call, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("Marie's Vos essais (KO-1005)", () => {
  it("names the overview, a group and a trial by their places", () => {
    expect(placeOf("/")).toEqual({ kind: "overview" });
    expect(placeOf("/group/acompte")).toEqual({ kind: "group", group: "acompte" });
    expect(placeOf("/group/acompte/2")).toEqual({ kind: "trial", group: "acompte", index: 1 });
    expect(placeOf("/group/acompte/zero")).toEqual({ kind: "group", group: "acompte" });
  });

  it("shows until when, her trials done, the test version and her groups (FinMarieEssaisAccueil)", async () => {
    const { navigate, view, user } = open("/");
    expect(await screen.findByRole("heading", { level: 1, name: "Vos essais" })).toBeTruthy();
    expect(screen.getByText("Sur la version de test, jusqu’au 3 mars")).toBeTruthy();
    expect(screen.getByText(/4 essais faits sur 6/)).toBeTruthy();
    expect(
      screen.getByText(
        "recette.salon-lumiere.fr · comme le vrai site, mais rien n’y est payé pour de vrai",
      ),
    ).toBeTruthy();
    const link = screen.getByRole("link", { name: /Ouvrir/ });
    expect(link.getAttribute("href")).toBe("https://recette.salon-lumiere.fr/");
    expect(link.getAttribute("target")).toBe("_blank");
    const table = screen.getByRole("table", { name: "Ce que fera votre site, groupe par groupe" });
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([
      "Prestations2 sur 2 faitsFaitchevron_right",
      "Paiement de l’acompte1 sur 2 faitsÀ fairechevron_right",
      "Rappels1 sur 2 faitsRetour envoyéchevron_right",
    ]);
    expect(screen.getByText("1–3 sur 3")).toBeTruthy();
    await user.click(within(table).getByRole("button", { name: /Rappels/ }));
    expect(navigate).toHaveBeenCalledWith("/group/rappels");
    await a11y(view.container);
  });

  it("lists a group's trials with their minutes and state, and opens one (FinMarieEssaisGroupe)", async () => {
    const { navigate, user, view } = open("/group/acompte");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Paiement de l’acompte" }),
    ).toBeTruthy();
    expect(screen.getByText(/L’acompte de 10 €, le reçu et le remboursement./)).toBeTruthy();
    const table = screen.getByRole("table", { name: "Les essais de Paiement de l’acompte" });
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([
      "Payer l’acompte de 10 €Environ 3 minutesÇa marche · idée envoyéechevron_right",
      "Annuler et être rembourséeEnviron 3 minutesÀ fairechevron_right",
    ]);
    await user.click(within(table).getByRole("button", { name: /Annuler/ }));
    expect(navigate).toHaveBeenCalledWith("/group/acompte/2");
    await user.click(screen.getByRole("button", { name: "Retour à vos essais" }));
    expect(navigate).toHaveBeenCalledWith("/");
    await a11y(view.container);
  });

  it("shows a trial's steps and what should happen, and records Ça marche (FinMarieEssai)", async () => {
    const call = vi.fn(async () => ({ trial: "E-06", state: "works", at: "" }));
    const { navigate, user, view } = open("/group/acompte/2", TRIALS, call);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Annuler et être remboursée" }),
    ).toBeTruthy();
    expect(screen.getByText("2 sur 2 dans Paiement de l’acompte · À faire")).toBeTruthy();
    expect(screen.getByText("Environ 3 minutes, sur la version de test")).toBeTruthy();
    expect(
      screen.getByText("Annulez depuis l’e-mail de confirmation, plus de 24 h avant."),
    ).toBeTruthy();
    expect(screen.getByText("Un e-mail confirme le remboursement des 10 €.")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Essai suivant" }).disabled).toBe(
      true,
    );
    await user.click(screen.getByRole("button", { name: "Essai précédent" }));
    expect(navigate).toHaveBeenCalledWith("/group/acompte/1");
    await user.keyboard("k");
    expect(navigate).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "Ça marche" }));
    expect(call).toHaveBeenCalledWith("acceptance.markWorks", { projectId: "p1", trial: "E-06" });
    expect(await screen.findByText("C’est noté : ça marche.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Un mot pas clair ?" }));
    expect(shell.openPanel).toHaveBeenCalledWith("koklo");
    await user.click(screen.getByRole("button", { name: "Retour à Paiement de l’acompte" }));
    expect(navigate).toHaveBeenCalledWith("/group/acompte");
    await a11y(view.container);
  });

  it("says when her answer could not be saved, and that the report was sent", async () => {
    const call = vi.fn(async () => Promise.reject(new Error("down")));
    const { user } = open("/group/rappels/2", TRIALS, call);
    await user.click(await screen.findByRole("button", { name: "Ça marche" }));
    expect(
      await screen.findByText("Votre réponse n’a pas pu être enregistrée. Réessayez."),
    ).toBeTruthy();
    cleanup();
    open("/group/rappels/1", {
      ...TRIALS,
      campaign: { ...(TRIALS.campaign as NonNullable<TrialsRead["campaign"]>), state: "sent" },
      canTry: false,
    });
    expect(
      await screen.findByText("Le procès-verbal est parti : vos réponses ne changent plus."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ça marche" })).toBeNull();
  });

  it("waits for a campaign, says when it cannot read, and a page gone", async () => {
    open("/", { campaign: null, played: 0, total: 0, groups: [], canTry: false, agency: "" });
    expect(
      await screen.findByRole("heading", { name: "Vos essais arrivent bientôt." }),
    ).toBeTruthy();
    cleanup();
    const { read, user } = open("/", "fails");
    expect(await screen.findByText("Vos essais n’ont pas pu être lus.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(read).toHaveBeenCalledTimes(2);
    cleanup();
    open("/group/inconnu");
    expect(await screen.findByText("Cette page n’est plus dans vos essais.")).toBeTruthy();
  });
});

describe("Ça ne marche pas and the team's answer (KO-1006)", () => {
  it("shows her words and the answer that follows the class (FinMarieEssaiReponse)", async () => {
    open("/group/rappels/1");
    expect(await screen.findByText("Vous avez écrit :")).toBeTruthy();
    expect(screen.getByText("« Le rappel est arrivé à 17 h, pas à 18 h. »")).toBeTruthy();
    expect(
      screen.getByText("L’équipe corrige. Vous pourrez réessayer dès que ce sera fait."),
    ).toBeTruthy();
    expect(screen.getByText("1 sur 2 dans Rappels · Retour envoyé")).toBeTruthy();
    cleanup();
    const rappels = TRIALS.groups[2] as TrialsRead["groups"][number];
    const answered = (kind: "looking" | "next_version" | "fixed", note: string | null) => ({
      ...TRIALS,
      groups: [
        {
          ...rappels,
          trials: [
            trial("E-07", "Recevoir le rappel la veille", "returned", {
              words: "Le rappel est arrivé à 17 h.",
              kind,
              note,
            }),
          ],
        },
      ],
    });
    open("/group/rappels/1", answered("looking", null));
    expect(await screen.findByText("L’équipe regarde votre message.")).toBeTruthy();
    cleanup();
    open("/group/rappels/1", answered("next_version", "On l’ajoute à la v0.2.0."));
    expect(
      await screen.findByText(
        "C’est noté pour la version suivante. Votre site peut être mis en ligne sans.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("On l’ajoute à la v0.2.0.")).toBeTruthy();
    cleanup();
    open("/group/rappels/1", answered("fixed", null));
    expect(await screen.findByText("Corrigé : vous pouvez réessayer.")).toBeTruthy();
  });

  it("sends her words and a capture to the team (FinMarieEssaiRetour)", async () => {
    const call = vi.fn(async () => ({ trial: "E-08", state: "returned", at: "", notified: 2 }));
    const { user, read, view } = open("/group/rappels/2", TRIALS, call);
    await user.click(await screen.findByRole("button", { name: "Ça ne marche pas" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Ça ne marche pas" }));
    expect(dialog.getByText("Arrêter")).toBeTruthy();
    expect(
      dialog.getByText("L’équipe d’Atelier Lumière reçoit votre message et vous répond ici."),
    ).toBeTruthy();
    const send = dialog.getByRole<HTMLButtonElement>("button", { name: "Envoyer à l’équipe" });
    expect(send.disabled).toBe(true);
    await user.type(dialog.getByLabelText("Dites ce que vous avez vu"), "Le SMS n’arrive pas.");
    const file = new File([new Uint8Array([137, 80, 78, 71])], "rappel.png", {
      type: "image/png",
    });
    const picker = view.baseElement.querySelector<HTMLInputElement>('input[type="file"]');
    if (!picker) throw new Error("no picker");
    await user.upload(picker, file);
    expect(await dialog.findByText("rappel.png")).toBeTruthy();
    await a11y(view.baseElement);
    await user.click(send);
    expect(call).toHaveBeenCalledWith("acceptance.sendReturn", {
      projectId: "p1",
      trial: "E-08",
      words: "Le SMS n’arrive pas.",
      capture: { type: "image/png", data: "iVBORw==" },
    });
    expect(await screen.findByText("C’est envoyé : l’équipe a votre message.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("refuses a capture too large or not an image, keeps her words when sending fails", async () => {
    const call = vi
      .fn<(...args: unknown[]) => Promise<unknown>>()
      .mockRejectedValueOnce(new Error("down"))
      .mockRejectedValueOnce({ key: "acceptance.error.captureTooLarge" })
      .mockRejectedValueOnce({ key: "acceptance.error.trialsClosed" });
    const { user, view } = open("/group/rappels/2", { ...TRIALS, agency: "" }, call as never);
    await user.click(await screen.findByRole("button", { name: "Ça ne marche pas" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Ça ne marche pas" }));
    expect(dialog.getByText("L’équipe reçoit votre message et vous répond ici.")).toBeTruthy();
    const picker = view.baseElement.querySelector<HTMLInputElement>('input[type="file"]');
    if (!picker) throw new Error("no picker");
    const big = new File([new Uint8Array(3 * 1024 * 1024)], "grand.png", { type: "image/png" });
    await user.upload(picker, big);
    expect(
      dialog.getByText("La capture dépasse 2 Mo : choisissez une image plus légère."),
    ).toBeTruthy();
    const text = new File(["x"], "note.gif", { type: "image/gif" });
    fireEvent.change(picker, { target: { files: [text] } });
    expect(await dialog.findByText("La capture doit être une image PNG ou JPEG.")).toBeTruthy();
    const field = dialog.getByLabelText<HTMLTextAreaElement>("Dites ce que vous avez vu");
    await user.type(field, "Rien ne vient.");
    const send = dialog.getByRole("button", { name: "Envoyer à l’équipe" });
    await user.click(send);
    expect(
      await dialog.findByText("Votre message n’est pas parti. Il est gardé : réessayez."),
    ).toBeTruthy();
    expect(field.value).toBe("Rien ne vient.");
    await user.click(send);
    expect(
      await dialog.findByText("La capture dépasse 2 Mo : choisissez une image plus légère."),
    ).toBeTruthy();
    await user.click(send);
    expect(
      await dialog.findByText("Le procès-verbal est parti : vos réponses ne changent plus."),
    ).toBeTruthy();
    await user.click(dialog.getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
