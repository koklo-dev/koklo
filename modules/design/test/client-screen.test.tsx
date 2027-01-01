// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import designAttention from "../src/ui/client/attention.ts";
import ClientSystemScreen from "../src/ui/client/client-system-screen.tsx";
import ClientSystemSidebar from "../src/ui/client/client-system-sidebar.tsx";
import { forgetClientSystems } from "../src/ui/client/use-client-system.ts";

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn(), hasApp: vi.fn(() => false) };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  forgetClientSystems();
  shell.openPanel.mockClear();
});

/** `design.clientSystem` as Marie reads it once Awa sent it on 4 Feb. (KO-703). */
const SENT = {
  state: "to_validate",
  sent: { at: "2027-02-04T11:00:00.000Z", by: "Awa Diallo" },
  validated: null,
  canValidate: true,
  canRequest: true,
  agency: { name: "Atelier Lumière", elide: "yes" },
  system: {
    colors: [
      { name: "Prune", value: "#4A2545", usage: "Repris du logo du salon" },
      { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
      { name: "Encre", value: "#1D1B1F", usage: "Texte" },
    ],
    typography: {
      titles: { font: "Fraunces", fallback: "Georgia", weight: 400 },
      text: { font: "Inter", fallback: "system-ui", weight: 400 },
      sample: { title: "Choisissez un créneau", text: "Coupe femme · 45 min · 38 €" },
    },
    components: [
      { name: "Bouton principal", role: "L’action de l’écran" },
      { name: "Puce de jour", role: "Le jour du rendez-vous" },
    ],
  },
  changes: [],
};

function open(answers: Record<string, (input: unknown) => Promise<unknown>>) {
  const call = vi.fn(
    (operation: string, input: unknown) =>
      answers[operation]?.(input) ?? Promise.reject(new Error("not served")),
  );
  const navigate = vi.fn();
  const changed = vi.fn();
  current = {
    projectId: "p1",
    call,
    can: () => true,
    proposalErrorText: (error: unknown) =>
      error && typeof error === "object" && "text" in error
        ? String((error as { text: string }).text)
        : undefined,
    changed,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <ClientSystemScreen appKey="idea" path="/design/charte" params={{}} navigate={navigate} />
      <nav aria-label="Barre">
        <ClientSystemSidebar path="/design/charte" navigate={navigate} />
      </nav>
    </FormatProvider>,
  );
  return { call, navigate, changed, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("La charte in Marie's Votre projet (KO-703)", () => {
  it("shows the colours, the texts and the elements in her words, with Valider and Demander un changement", async () => {
    const { view } = open({ "design.clientSystem": async () => SENT });
    expect(await screen.findByRole("heading", { level: 1, name: "La charte" })).toBeTruthy();
    expect(screen.getByText("Envoyée par Awa Diallo le 4 févr.")).toBeTruthy();
    expect(screen.getAllByText("À valider")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Les couleurs" })).toBeTruthy();
    expect(screen.getByText("Repris du logo du salon")).toBeTruthy();
    // Her words: no colour code.
    expect(screen.queryByText("#4A2545")).toBeNull();
    expect(screen.getByText("Choisissez un créneau")).toBeTruthy();
    expect(screen.getByText("Les titres : Fraunces · Le texte : Inter")).toBeTruthy();
    expect(screen.getByText("Bouton principal")).toBeTruthy();
    expect(screen.getByText("· L’action de l’écran")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Valider la charte" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Demander un changement" })).toBeTruthy();
    const trail = screen.getByRole("navigation", { name: "Où vous êtes" });
    expect(trail.textContent).toContain("Votre projet");
    const side = within(screen.getByRole("navigation", { name: "Barre" }));
    expect(side.getByText("À quoi il ressemble")).toBeTruthy();
    expect(side.getByText("à valider")).toBeTruthy();
    await a11y(view.container);
  });

  it("validates it: the page says when, and the window is told", async () => {
    let read: unknown = SENT;
    const validate = vi.fn(async () => {
      read = {
        ...SENT,
        state: "validated",
        validated: { at: "2027-02-05T10:00:00.000Z", by: "Marie Lefèvre", mine: true },
        canValidate: false,
        canRequest: false,
      };
      return { validatedAt: "2027-02-05T10:00:00.000Z" };
    });
    const { user, changed } = open({
      "design.clientSystem": async () => read,
      "design.validateSystem": validate,
    });
    await user.click(await screen.findByRole("button", { name: "Valider la charte" }));
    expect(validate).toHaveBeenCalledWith({ projectId: "p1" });
    expect(await screen.findByText("Vous avez validé la charte le 5 févr.")).toBeTruthy();
    expect(changed).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Valider la charte" })).toBeNull();
    expect(screen.getAllByText("Validée").length).toBeGreaterThan(0);
  });

  it("asks for a change in her words, then says the team has it", async () => {
    let read: unknown = SENT;
    const request = vi.fn(async (input: unknown) => {
      read = {
        ...SENT,
        state: "change_requested",
        canRequest: false,
        changes: [
          {
            id: "c1",
            text: (input as { text: string }).text,
            at: "2027-02-05T08:00:00.000Z",
            author: "Marie Lefèvre",
            mine: true,
            open: true,
          },
        ],
      };
      return { id: "c1", at: "2027-02-05T08:00:00.000Z" };
    });
    const { user } = open({
      "design.clientSystem": async () => read,
      "design.requestSystemChange": request,
    });
    await user.click(await screen.findByRole("button", { name: "Demander un changement" }));
    const dialog = screen.getByRole("dialog", { name: "Demander un changement" });
    expect(
      within(dialog).getByText(/L’équipe d’Atelier Lumière reçoit votre demande/),
    ).toBeTruthy();
    const send = within(dialog).getByRole("button", { name: "Envoyer à l’équipe" });
    expect(send).toHaveProperty("disabled", true);
    await user.type(within(dialog).getByRole("textbox"), "Un rose plus soutenu");
    await user.click(send);
    expect(request).toHaveBeenCalledWith({ projectId: "p1", text: "Un rose plus soutenu" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("Vous, le 5 févr.")).toBeTruthy();
    expect(screen.getByText(/« Un rose plus soutenu »/)).toBeTruthy();
    expect(screen.getByText(/L’équipe a reçu votre demande/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Demander un changement" })).toBeNull();
    expect(screen.getByRole("button", { name: "Valider la charte" })).toBeTruthy();
  });

  it("says it is not ready before the team sends it, and draws no section", async () => {
    open({ "design.clientSystem": async () => ({ ...SENT, state: null, system: null }) });
    expect(await screen.findByText(/n’est pas encore prête/)).toBeTruthy();
    expect(screen.queryByText("À quoi il ressemble")).toBeNull();
  });

  it("says when it could not be read, and reads it again", async () => {
    let fail = true;
    const { user } = open({
      "design.clientSystem": async () => {
        if (fail) throw new Error("down");
        return SENT;
      },
    });
    expect(await screen.findByRole("alert")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { level: 1, name: "La charte" })).toBeTruthy();
  });

  it("opens Koklo for a word that is not clear", async () => {
    const { user } = open({ "design.clientSystem": async () => SENT });
    await user.click(await screen.findByRole("button", { name: "Un mot pas clair ?" }));
    expect(shell.openPanel).toHaveBeenCalledWith("koklo");
  });
});

describe("the desktop's line for La charte (KO-703)", () => {
  it("asks her to look at it while it waits for her, and says nothing otherwise", () => {
    expect(designAttention(SENT, "fr")).toEqual([
      {
        id: "design-system",
        path: "/design/charte",
        title: "La charte de votre site attend votre avis",
        detail: "Ses couleurs, ses textes et ses éléments, avant le premier écran.",
        icon: "palette",
        action: "Voir la charte",
      },
    ]);
    expect(designAttention({ ...SENT, state: "change_requested" }, "fr")).toEqual([]);
    expect(designAttention({ ...SENT, canValidate: false }, "fr")).toEqual([]);
    expect(designAttention(null, "fr")).toEqual([]);
  });
});
