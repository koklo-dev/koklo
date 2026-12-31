// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignOverview } from "../koklo.module.ts";
import DesignScreen, { placeOf } from "../src/ui/app/design-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn() };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
  shell.openPanel.mockClear();
});

const MARIE = { by: "u-marie", name: "Marie Lefèvre", at: "2027-02-03T10:00:00.000Z" };
const KOKLO = { by: "koklo", name: null, at: "2027-02-01T10:00:00.000Z" };

/** `design.overview` as board FinDesign shows it. */
const FIN_DESIGN: DesignOverview = {
  canWrite: true,
  empty: false,
  system: {
    state: "validated",
    proposed: KOKLO,
    accepted: KOKLO,
    validated: MARIE,
    revision: 2,
    colors: [
      { name: "Prune", value: "#4A2545" },
      { name: "Rose poudré", value: "#F3D9D6" },
      { name: "Crème", value: "#FBF6F1" },
      { name: "Or", value: "#C08A3E" },
      { name: "Encre", value: "#1D1B1F" },
    ],
  },
  supports: [
    { id: "phone", priority: "first", width: 390, clientValidates: true },
    { id: "desktop", priority: "then", width: 1280, clientValidates: true },
    { id: "tablet", priority: "excluded", width: 834, clientValidates: false },
  ],
  list: {
    state: "validated",
    proposed: KOKLO,
    accepted: KOKLO,
    validated: { ...MARIE, at: "2027-02-04T10:00:00.000Z" },
  },
  screens: { total: 14, validated: 3, withClient: 1, toReview: 1 },
  journeys: [
    { id: "P-resa", title: "Réserver", count: 7 },
    { id: "P-apres", title: "Après la réservation", count: 2 },
    { id: "P-salon", title: "Espace du salon", count: 5 },
  ],
  version: "0.1.0",
  frozenFor: null,
  client: "Marie",
  logo: null,
};

const EMPTY: DesignOverview = {
  ...FIN_DESIGN,
  empty: true,
  system: null,
  supports: [],
  list: null,
  screens: { total: 0, validated: 0, withClient: 0, toReview: 0 },
  journeys: [],
  client: null,
};

function open(
  read: () => Promise<DesignOverview>,
  path = "/",
  params: Record<string, string> = {},
  answers: Record<string, (input: unknown) => Promise<unknown>> = {},
) {
  const call = vi.fn((operation: string, input: unknown) =>
    operation === "design.overview"
      ? read()
      : (answers[operation]?.(input) ?? Promise.reject(new Error())),
  );
  const navigate = vi.fn();
  const changed = vi.fn();
  current = {
    projectId: "p1",
    call,
    can: () => true,
    changed,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <DesignScreen appKey="design" path={path} params={params} navigate={navigate} />
    </FormatProvider>,
  );
  return { call, navigate, changed, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("the Design window's overview (board FinDesign, KO-701)", () => {
  it("says where the Design stands, with its three cards", async () => {
    const { view, navigate, user } = open(async () => FIN_DESIGN);
    expect(await screen.findByRole("heading", { level: 1, name: "Design" })).toBeTruthy();
    expect(
      screen.getByText(
        "Charte validée par Marie · 3 écrans validés sur 14, 1 chez Marie, 1 à relire",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Validée par Marie le 3 févr. Les agents n’utilisent que ses couleurs, ses textes et ses composants.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("3 validés sur 14")).toBeTruthy();
    expect(
      screen.getByText("Dessinés un par un, validés par Marie sur téléphone et ordinateur."),
    ).toBeTruthy();
    expect(screen.getByText("Téléphone d’abord, puis ordinateur")).toBeTruthy();
    expect(
      screen.getByText(
        "La tablette n’est pas retenue pour v0.1.0. Marie valide sur les deux supports.",
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^Écrans.*validés/ }));
    expect(navigate).toHaveBeenCalledWith("/screens");
    await a11y(view.container);
  });

  it("shows how the Design is made, the screens being the step now", async () => {
    open(async () => FIN_DESIGN);
    const steps = within(
      (await screen.findByRole("heading", { name: "Comment se fait le Design" })).closest(
        "section",
      ) as HTMLElement,
    ).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      "checkDesign systemProposé par Koklo, relu, validé par Marie le 3 févr.",
      "checkListe des écrans14 écrans, validée par Marie le 4 févr.",
      "3Écrans un par un3 sur 14 validés",
      "4Figé avec la versionquand les 14 sont validés",
    ]);
    expect(steps[2]?.getAttribute("aria-current")).toBe("step");
    expect(
      screen.getByRole("heading", { name: "Ce que l’agent de code reçoit pour chaque écran" }),
    ).toBeTruthy();
  });

  it("puts Écrans with its count and one line per journey in the sidebar, and Cadrage › Design in the trail", async () => {
    const { navigate, user } = open(async () => FIN_DESIGN);
    await screen.findByRole("heading", { level: 1 });
    const trail = screen.getByRole("navigation", { name: "Chemin dans la fenêtre" });
    await user.click(within(trail).getByRole("button", { name: "Cadrage" }));
    expect(shell.openApp).toHaveBeenCalledWith("framing");
    const lines = screen.getAllByRole("button").map((button) => button.textContent);
    expect(lines).toEqual(
      expect.arrayContaining([
        "webÉcrans14",
        "Réserver7",
        "Après la réservation2",
        "Espace du salon5",
      ]),
    );
    await user.click(screen.getByRole("button", { name: /Après la réservation/ }));
    expect(navigate).toHaveBeenCalledWith("/journey/P-apres");
  });

  it("shows a simple page for Charte, Supports, Écrans and a journey until their tickets", async () => {
    open(async () => FIN_DESIGN, "/journey/P-salon", { journey: "P-salon" });
    expect(await screen.findByRole("heading", { level: 1, name: "Espace du salon" })).toBeTruthy();
    expect(screen.getByText("5 écrans")).toBeTruthy();
    cleanup();
    const { navigate, user } = open(async () => FIN_DESIGN, "/system");
    expect(await screen.findByRole("heading", { level: 1, name: "Charte" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Design" }));
    expect(navigate).toHaveBeenCalledWith("/");
  });

  it("reads the place from the address", () => {
    expect(placeOf("/", {})).toEqual({ page: "overview" });
    expect(placeOf("/supports", {})).toEqual({ page: "supports" });
    expect(placeOf("/screens?x=1", {})).toEqual({ page: "screens" });
    expect(placeOf("/journey/P-a", { journey: "P-a" })).toEqual({
      page: "journey",
      journey: "P-a",
    });
    expect(placeOf("/unknown", {})).toEqual({ page: "overview" });
  });
});

describe("the Design before anything exists", () => {
  it("says so in one sentence and asks Koklo to propose", async () => {
    const { view, user } = open(async () => EMPTY);
    expect(await screen.findByText(/Rien n’est encore proposé/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Demander à Koklo de proposer" }));
    expect(shell.openPanel).toHaveBeenCalledWith("koklo");
    expect(screen.getByRole("heading", { name: "Logo de la cliente" })).toBeTruthy();
    // The sidebar has Aperçu, Charte, Supports (the manifest's) and Écrans 0, with no journey yet.
    expect(screen.getByRole("button", { name: /Écrans/ }).textContent).toBe("webÉcrans0");
    await a11y(view.container);
  });

  it("removes the client's logo, and leaves out what a reader cannot do", async () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    const setLogo = vi.fn(async () => ({ logo: null }));
    const { user, changed } = open(
      async () => ({ ...EMPTY, logo: png }),
      "/",
      {},
      {
        "design.setLogo": setLogo,
      },
    );
    expect(await screen.findByRole("img", { name: "Logo de la cliente" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(setLogo).toHaveBeenCalledWith({ projectId: "p1", logo: null }));
    expect(changed).toHaveBeenCalled();
    cleanup();
    open(async () => ({ ...EMPTY, canWrite: false }));
    await screen.findByText(/Rien n’est encore proposé/);
    expect(screen.queryByRole("button", { name: "Demander à Koklo de proposer" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Logo de la cliente" })).toBeNull();
  });

  it("says when the Design could not be read, and reads it again", async () => {
    let fail = true;
    const { user } = open(async () => {
      if (fail) throw new Error("down");
      return FIN_DESIGN;
    });
    expect(await screen.findByRole("alert")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Design" })).toBeTruthy();
  });
});
