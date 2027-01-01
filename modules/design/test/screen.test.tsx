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
const shell = { openApp: vi.fn(), openPanel: vi.fn(), hasApp: vi.fn(() => false) };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

// Radix measures its radio items (the sheet's priority, KO-706); jsdom has no ResizeObserver.
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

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
    sent: KOKLO,
    validated: MARIE,
    revision: 2,
    colors: [
      { name: "Prune", value: "#4A2545" },
      { name: "Rose poudré", value: "#F3D9D6" },
      { name: "Crème", value: "#FBF6F1" },
      { name: "Or", value: "#C08A3E" },
      { name: "Encre", value: "#1D1B1F" },
    ],
    changeRequested: false,
  },
  supports: [
    { id: "phone", priority: "first", width: 390, clientValidates: true },
    { id: "desktop", priority: "then", width: 1440, clientValidates: true },
    { id: "tablet", priority: "excluded", width: 768, clientValidates: false },
  ],
  list: {
    state: "validated",
    proposed: KOKLO,
    accepted: KOKLO,
    sent: null,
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
  frozenAt: null,
  canFreeze: false,
  client: "Marie",
  logo: null,
  drawn: null,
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
    errorOf: (error: unknown) =>
      error && typeof error === "object" && "key" in error
        ? { key: String((error as { key: string }).key), params: {} }
        : undefined,
    proposalErrorText: (error: unknown) =>
      error && typeof error === "object" && "text" in error
        ? String((error as { text: string }).text)
        : undefined,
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

  it("says the screen last drawn waits for review, and opens it in Maquettes (KO-810)", async () => {
    shell.hasApp.mockReturnValue(true);
    const drawn: NonNullable<DesignOverview["drawn"]> = {
      screenId: "S-05",
      title: "Vos coordonnées",
      drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
      sentBy: "Léa",
      supports: ["phone", "desktop"],
    };
    const { view, user } = open(async () => ({ ...FIN_DESIGN, drawn }));
    const banner = (
      await screen.findByRole("heading", { level: 2, name: "L’écran Vos coordonnées est dessiné" })
    ).closest("section") as HTMLElement;
    expect(
      within(banner).getByText(
        "Claude Code l’a dessiné sur le poste de Léa, sur téléphone et ordinateur. Relisez-le avant de l’envoyer à Marie.",
      ),
    ).toBeTruthy();
    await user.click(within(banner).getByRole("button", { name: "Ouvrir dans Maquettes" }));
    expect(shell.openApp).toHaveBeenCalledWith("mockups", "/screen/S-05");
    await a11y(view.container);
    shell.hasApp.mockReturnValue(false);
    cleanup();
    open(async () => ({
      ...FIN_DESIGN,
      drawn: {
        ...drawn,
        drawnBy: { kind: "person", name: "Awa Diallo" },
        supports: ["phone"],
      },
    }));
    expect(
      await screen.findByText(
        "Awa l’a retouché, sur téléphone. Relisez-le avant de l’envoyer à Marie.",
      ),
    ).toBeTruthy();
    // Without the Mockups app, no button.
    expect(screen.queryByRole("button", { name: "Ouvrir dans Maquettes" })).toBeNull();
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

  it("says the Design is frozen for v0.1.0, every step checked (board FinDesignFige, KO-711)", async () => {
    const { view } = open(async () => ({
      ...FIN_DESIGN,
      screens: { total: 14, validated: 14, withClient: 0, toReview: 0 },
      frozenFor: "0.1.0",
      frozenAt: "2027-02-06T10:00:00.000Z",
    }));
    const banner = await screen.findByRole("note", { name: "Design figé" });
    expect(banner.textContent).toBe(
      "verifiedFigé pour v0.1.0. Chaque écran validé part dans les tickets avec tout ce qu’il faut pour le coder à l’identique.",
    );
    expect(
      screen.getByText("Figé pour v0.1.0 le 6 févr. · 14 écrans validés par Marie"),
    ).toBeTruthy();
    const steps = within(
      screen
        .getByRole("heading", { name: "Comment se fait le Design" })
        .closest("section") as HTMLElement,
    ).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      "checkDesign systemProposé par Koklo, relu, validé par Marie le 3 févr.",
      "checkListe des écrans14 écrans, validée par Marie le 4 févr.",
      "checkÉcrans un par un14 sur 14 validés",
      "checkFigé avec la versionle 6 févr., pour v0.1.0",
    ]);
    expect(screen.queryByRole("button", { name: /^Figer/ })).toBeNull();
    await a11y(view.container);
  });

  it("freezes the Design once every screen is validated, and says why when it is refused (KO-711)", async () => {
    let refuse = true;
    const { call, changed, user } = open(
      async () => ({
        ...FIN_DESIGN,
        screens: { total: 14, validated: 14, withClient: 0, toReview: 0 },
        canFreeze: true,
      }),
      "/",
      {},
      {
        "framing.freeze": async () => {
          if (refuse) throw { key: "framing.error.designNotReady", text: "Action dans framing" };
          return { state: "frozen" };
        },
      },
    );
    await user.click(await screen.findByRole("button", { name: "Figer pour v0.1.0" }));
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Le Design n’a pas pu être figé : la charte, la liste des écrans et chaque écran de v0.1.0 doivent être validés par la cliente.",
    );
    expect(changed).not.toHaveBeenCalled();
    refuse = false;
    await user.click(screen.getByRole("button", { name: "Figer pour v0.1.0" }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(call).toHaveBeenCalledWith("framing.freeze", {
      projectId: "p1",
      deliverable: "design",
      version: "0.1.0",
    });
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

  it("reads the place from the address", () => {
    expect(placeOf("/", {})).toEqual({ page: "overview" });
    expect(placeOf("/supports", {})).toEqual({ page: "supports" });
    expect(placeOf("/system/edit", {})).toEqual({ page: "edit" });
    expect(placeOf("/screens?x=1", {})).toEqual({ page: "screens" });
    expect(placeOf("/journey/P-a", { journey: "P-a" })).toEqual({
      page: "journey",
      journey: "P-a",
    });
    expect(placeOf("/screen/S-04?for=0.1.0", { screen: "S-04" })).toEqual({
      page: "screen",
      screen: "S-04",
    });
    expect(placeOf("/unknown", {})).toEqual({ page: "overview" });
  });
});

describe("the Design before anything exists", () => {
  it("says so in one sentence and offers to ask Koklo to propose", async () => {
    const { view } = open(async () => EMPTY);
    expect(await screen.findByText(/Rien n’est encore proposé/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Demander à Koklo de proposer" })).toBeTruthy();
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

/** `design.system` as board FinDesignProposition shows it (KO-702). */
const PROPOSED = {
  canWrite: true,
  client: "Marie",
  system: {
    revision: 1,
    state: "proposed",
    proposed: { by: "koklo", name: null, at: "2027-02-03T09:12:00.000Z" },
    accepted: null,
    sent: null,
    validated: null,
    colors: [
      { name: "Prune", value: "#4A2545", usage: "Repris du logo du salon" },
      { name: "Rose poudré", value: "#F3D9D6", usage: "Fonds de sélection" },
      { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
      { name: "Or", value: "#C08A3E", usage: "Petits détails" },
      { name: "Encre", value: "#1D1B1F", usage: "Texte" },
    ],
    typography: {
      titles: {
        font: "Fraunces",
        fallback: "Georgia",
        weight: 400,
        sizes: { phone: 28 },
        lineHeight: 1.15,
      },
      text: {
        font: "Inter",
        fallback: "system-ui",
        weight: 400,
        sizes: { phone: 15 },
        lineHeight: 1.5,
      },
    },
    components: [
      "Bouton principal",
      "Bouton secondaire",
      "Champ de saisie",
      "Case à cocher",
      "Puce de jour",
      "Bouton d’heure",
      "Barre d’étapes",
      "Carte de prestation",
    ].map((name) => ({ name, role: "", tokens: [], states: [] })),
    why: [
      "Le prune vient du logo que Marie a déposé avec l’idée.",
      "Un titre avec empattement donne le ton d’un salon, le texte reste très lisible.",
    ],
    sample: { title: "Choisissez un créneau", text: "Coupe femme · 45 min · 38 €" },
    basis: { logo: true, features: 28 },
  },
};

const LEA = { by: "u-lea", name: "Léa Martin", at: "2027-02-04T09:00:00.000Z" };
const SENT_AT = { by: "u-awa", name: "Awa Diallo", at: "2027-02-04T11:00:00.000Z" };

/** The same system accepted by Léa (board FinDesignPropositionAcceptee, KO-703). */
const ACCEPTED = { ...PROPOSED.system, state: "accepted", accepted: LEA };

/** Validated by Marie on 5 Feb. (KO-703). */
const VALIDATED = {
  ...ACCEPTED,
  state: "validated",
  sent: SENT_AT,
  validated: { by: "u-marie", name: "Marie Lefèvre", at: "2027-02-05T10:00:00.000Z" },
};

const PROPOSED_OVERVIEW: DesignOverview = {
  ...FIN_DESIGN,
  system: { ...(FIN_DESIGN.system as NonNullable<DesignOverview["system"]>), state: "proposed" },
};

/** A promise the test settles when it wants: Koklo at work meanwhile. */
function pending<T>() {
  let settle: { resolve(value: T): void; reject(error: unknown): void } = {
    resolve: () => undefined,
    reject: () => undefined,
  };
  const promise = new Promise<T>((resolve, reject) => {
    settle = { resolve, reject };
  });
  return { promise, ...settle };
}

const stepsText = () =>
  within(screen.getByRole("list", { name: "Où en est le design system" }))
    .getAllByRole("listitem")
    .map((step) => step.textContent);

describe("the design system reviewed and sent to the client (board FinDesignPropositionAcceptee, KO-703)", () => {
  it("accepts the proposal: Léa named in step 2, then Modifier and Envoyer à Marie", async () => {
    let read: unknown = PROPOSED;
    const accept = vi.fn(async () => {
      read = { ...PROPOSED, system: ACCEPTED };
      return { system: ACCEPTED };
    });
    const { user, changed } = open(
      async () => PROPOSED_OVERVIEW,
      "/system",
      {},
      {
        "design.system": async () => read,
        "design.acceptSystem": accept,
      },
    );
    await user.click(await screen.findByRole("button", { name: "Accepter" }));
    await waitFor(() => expect(accept).toHaveBeenCalledWith({ projectId: "p1" }));
    expect(changed).toHaveBeenCalled();
    cleanup();
    const { view } = open(
      async () => PROPOSED_OVERVIEW,
      "/system",
      {},
      { "design.system": async () => read },
    );
    expect(await screen.findByRole("button", { name: "Envoyer à Marie" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Modifier" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Écarter" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Accepter" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Proposer une autre direction" })).toBeNull();
    expect(stepsText()).toEqual([
      "checkProposé par Koklole 3 févr., à 9 h 12",
      "checkRelu par l’équipeaccepté par Léa",
      "3Validé par Marieavant le premier écran",
    ]);
    expect(
      screen.getByRole("navigation", { name: "Chemin dans la fenêtre" }).textContent,
    ).toContain("Proposition de Koklo");
    await a11y(view.container);
  });

  it("sends it to Marie, then says since when she has it", async () => {
    const send = vi.fn(async () => ({ sentAt: SENT_AT.at, client: "Marie" }));
    const { user } = open(
      async () => PROPOSED_OVERVIEW,
      "/system",
      {},
      {
        "design.system": async () => ({ ...PROPOSED, system: ACCEPTED }),
        "design.sendSystem": send,
      },
    );
    await user.click(await screen.findByRole("button", { name: "Envoyer à Marie" }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ projectId: "p1" }));
    expect(await screen.findByText("Charte envoyée à Marie.")).toBeTruthy();
    cleanup();
    open(
      async () => PROPOSED_OVERVIEW,
      "/system",
      {},
      { "design.system": async () => ({ ...PROPOSED, system: { ...ACCEPTED, sent: SENT_AT } }) },
    );
    expect(await screen.findByText("Chez Marie depuis le 4 févr.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Envoyer à Marie" })).toBeNull();
    expect(stepsText()[2]).toBe("3Validé par Marieenvoyé le 4 févr.");
  });

  it("shows Marie's change request to the team, and lets them send it again", async () => {
    const change = {
      id: "c1",
      text: "Un rose un peu plus soutenu, s’il vous plaît.",
      at: "2027-02-05T08:00:00.000Z",
      author: "Marie Lefèvre",
      revision: 1,
      open: true,
    };
    const { view } = open(
      async () => PROPOSED_OVERVIEW,
      "/system",
      {},
      {
        "design.system": async () => ({
          ...PROPOSED,
          system: { ...ACCEPTED, sent: SENT_AT },
          changes: [change],
        }),
      },
    );
    expect(
      await screen.findByRole("heading", { name: "Marie demande un changement" }),
    ).toBeTruthy();
    expect(screen.getByText(/« Un rose un peu plus soutenu, s’il vous plaît\. »/)).toBeTruthy();
    expect(screen.getByText("Marie Lefèvre, le 5 févr.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Envoyer à Marie" })).toBeTruthy();
    expect(stepsText()[2]).toBe("3Validé par Mariechangement demandé le 5 févr.");
    await a11y(view.container);
  });

  it("becomes the charte once Marie validated it, its three steps checked (KO-704)", async () => {
    open(
      async () => FIN_DESIGN,
      "/system",
      {},
      { "design.system": async () => ({ ...PROPOSED, system: VALIDATED }) },
    );
    await screen.findByRole("heading", { level: 1, name: "Charte" });
    expect(
      within(screen.getByRole("list", { name: "Où en est la charte" }))
        .getAllByRole("listitem")
        .map((step) => step.textContent),
    ).toEqual([
      "checkProposée par Koklole 3 févr.",
      "checkRelue par Léale 4 févr.",
      "checkValidée par Mariele 5 févr.",
    ]);
    expect(screen.queryByRole("button", { name: /Envoyer/ })).toBeNull();
  });

  it("shows no button to someone who may not write", async () => {
    open(
      async () => PROPOSED_OVERVIEW,
      "/system",
      {},
      { "design.system": async () => ({ ...PROPOSED, canWrite: false, system: ACCEPTED }) },
    );
    await screen.findByRole("heading", { level: 1, name: "Design system proposé par Koklo" });
    expect(screen.queryByRole("button", { name: "Envoyer à Marie" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Modifier" })).toBeNull();
  });
});

describe("Koklo's proposal of a design system (board FinDesignProposition, KO-702)", () => {
  it("shows the proposal as the board does", async () => {
    const { view } = open(
      async () => PROPOSED_OVERVIEW,
      "/system",
      {},
      {
        "design.system": async () => PROPOSED,
      },
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Design system proposé par Koklo" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "À partir de l’idée, du logo déposé par Marie et des 28 fonctionnalités. Aucun écran ne l’utilise tant qu’il n’est pas relu et validé.",
      ),
    ).toBeTruthy();
    const trail = screen.getByRole("navigation", { name: "Chemin dans la fenêtre" });
    expect(trail.textContent).toContain("Proposition de Koklo");
    const steps = within(screen.getByRole("list", { name: "Où en est le design system" }))
      .getAllByRole("listitem")
      .map((step) => step.textContent);
    expect(steps).toEqual([
      "checkProposé par Koklole 3 févr., à 9 h 12",
      "2Relu par l’équipeà faire maintenant",
      "3Validé par Marieavant le premier écran",
    ]);
    expect(screen.getByRole("heading", { name: "Couleurs" })).toBeTruthy();
    expect(screen.getByText("#4A2545")).toBeTruthy();
    expect(screen.getByText("Repris du logo du salon")).toBeTruthy();
    expect(screen.getByText("Choisissez un créneau")).toBeTruthy();
    expect(screen.getByText("Coupe femme · 45 min · 38 €")).toBeTruthy();
    expect(screen.getByText("Fraunces et Inter")).toBeTruthy();
    const chips = within(
      screen
        .getByRole("heading", { name: "8 composants par défaut" })
        .closest("section") as HTMLElement,
    ).getAllByRole("listitem");
    expect(chips.map((chip) => chip.textContent)).toContain("Carte de prestation");
    expect(screen.getByRole("heading", { name: "Pourquoi Koklo le propose" })).toBeTruthy();
    expect(screen.getByText("Le prune vient du logo que Marie a déposé avec l’idée.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Écarter" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Modifier" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accepter" })).toHaveProperty("disabled", false);
    await a11y(view.container);
  });

  it("proposes another direction with a sentence, Koklo at work in the box, and keeps the proposal when it fails", async () => {
    const asked = pending<unknown>();
    const propose = vi.fn(() => asked.promise);
    const { user } = open(
      async () => PROPOSED_OVERVIEW,
      "/system",
      {},
      {
        "design.system": async () => PROPOSED,
        "design.proposeSystem": propose,
      },
    );
    await user.click(await screen.findByRole("button", { name: "Proposer une autre direction" }));
    await user.type(screen.getByRole("textbox", { name: /Ce qui doit changer/ }), "plus sobre");
    await user.click(screen.getByRole("button", { name: "Proposer" }));
    expect(propose).toHaveBeenCalledWith({ projectId: "p1", direction: "plus sobre" });
    expect(await screen.findByText("Koklo cherche une autre direction…")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Écarter" })).toHaveProperty("disabled", true);
    asked.reject({ key: "kit.error.agentFailed", text: "Koklo n’a pas pu proposer." });
    expect(
      await screen.findByText(
        "Koklo n’a pas pu proposer. La proposition précédente reste en place.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 1, name: "Design system proposé par Koklo" }),
    ).toBeTruthy();
  });

  it("sets the proposal aside, and opens the inspector to change it (KO-705)", async () => {
    const dismiss = vi.fn(async () => ({ dismissed: true }));
    const { user, navigate, changed } = open(
      async () => PROPOSED_OVERVIEW,
      "/system",
      {},
      {
        "design.system": async () => PROPOSED,
        "design.dismissSystem": dismiss,
      },
    );
    await user.click(await screen.findByRole("button", { name: "Modifier" }));
    expect(navigate).toHaveBeenCalledWith("/system/edit");
    await user.click(screen.getByRole("button", { name: "Écarter" }));
    await waitFor(() => expect(dismiss).toHaveBeenCalledWith({ projectId: "p1" }));
    expect(changed).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/");
  });

  it("asks Koklo from the empty state, shows it at work, then opens the proposal", async () => {
    const asked = pending<unknown>();
    const { user, navigate, changed } = open(
      async () => EMPTY,
      "/",
      {},
      {
        "design.proposeSystem": () => asked.promise,
      },
    );
    await user.click(await screen.findByRole("button", { name: "Demander à Koklo de proposer" }));
    expect(await screen.findByText("Koklo propose un design system…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Demander à Koklo de proposer" })).toBeNull();
    asked.resolve({});
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/system"));
    expect(changed).toHaveBeenCalled();
  });

  it("says how to add a key when the organization has none, as the other Koklo actions do", async () => {
    const { user } = open(
      async () => EMPTY,
      "/",
      {},
      {
        "design.proposeSystem": async () => {
          throw {
            key: "kit.error.agentUnavailable",
            text: "Koklo ne peut pas encore proposer ici : aucune IA n’est configurée pour cette organisation.",
          };
        },
      },
    );
    await user.click(await screen.findByRole("button", { name: "Demander à Koklo de proposer" }));
    expect(await screen.findByText(/aucune IA n’est configurée/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ajouter une clé" }));
    expect(shell.openApp).toHaveBeenCalledWith("settings");
    expect(screen.getByRole("button", { name: "Demander à Koklo de proposer" })).toBeTruthy();
  });

  it("offers to ask Koklo on the Charte page while there is no system", async () => {
    open(
      async () => EMPTY,
      "/system",
      {},
      {
        "design.system": async () => ({ canWrite: true, system: null, client: null }),
      },
    );
    expect(await screen.findByText(/Pas encore de design system/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Demander à Koklo de proposer" })).toBeTruthy();
  });
});

describe("the Supports page (board FinDesignSupports, KO-706)", () => {
  const supportsOf = (canWrite = true, supports = FIN_DESIGN.supports) => ({
    "design.supports": async () => ({ canWrite, supports }),
  });

  it("shows the table as the board does, the tablet not for v0.1.0, and the line about Prévu pour", async () => {
    const { view } = open(async () => FIN_DESIGN, "/supports", {}, supportsOf());
    const table = await screen.findByRole("table", { name: "Supports des écrans" });
    expect(screen.getByRole("heading", { level: 1, name: "Supports" })).toBeTruthy();
    expect(
      screen.getByText(
        "Sur quoi la cliente et le salon utilisent le site. Chaque écran est dessiné et validé sur les supports retenus.",
      ),
    ).toBeTruthy();
    const rows = within(table)
      .getAllByRole("row")
      .map((row) =>
        within(row)
          .queryAllByRole("cell")
          .map((cell) => cell.textContent),
      );
    expect(rows.slice(1)).toEqual([
      ["Téléphone", "D’abord", "390 px", "Oui"],
      ["Ordinateur", "Ensuite", "1440 px", "Oui"],
      ["Tablette", "Pas pour v0.1.0", "768 px", "Non"],
    ]);
    expect(within(table).getByRole("columnheader", { name: "Marie valide dessus" })).toBeTruthy();
    expect(
      screen.getByText(
        "Ajouter la tablette plus tard se fait avec « Prévu pour » : les écrans à redessiner partent dans la version choisie.",
      ),
    ).toBeTruthy();
    await a11y(view.container);
  });

  it("names the version the desktop follows", async () => {
    open(async () => FIN_DESIGN, "/supports", {}, supportsOf());
    current = { ...current, version: "0.2.0" } as ModuleHost;
    cleanup();
    render(
      <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
        <DesignScreen appKey="design" path="/supports" params={{}} navigate={vi.fn()} />
      </FormatProvider>,
    );
    expect(await screen.findByText("Pas pour v0.2.0")).toBeTruthy();
  });

  it("opens a row's sheet, sets the tablet next with Marie validating on it, and reads again", async () => {
    const setSupports = vi.fn(async () => ({ supports: [] }));
    const { call, changed, user } = open(
      async () => FIN_DESIGN,
      "/supports",
      {},
      {
        ...supportsOf(),
        "design.setSupports": setSupports,
      },
    );
    await user.click(await screen.findByRole("button", { name: "Tablette" }));
    const sheet = screen.getByRole("dialog", { name: "Tablette" });
    expect(within(sheet).getByText("Support des écrans · 768 px")).toBeTruthy();
    const validates = within(sheet).getByRole("switch", { name: "Marie valide dessus" });
    expect(validates.hasAttribute("disabled")).toBe(true);
    expect(within(sheet).getByText("Pas sur un support qui n’est pas retenu.")).toBeTruthy();
    await user.click(within(sheet).getByRole("radio", { name: "Ensuite" }));
    await user.click(validates);
    await user.click(within(sheet).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(call).toHaveBeenCalledWith("design.setSupports", {
      projectId: "p1",
      supports: [{ id: "tablet", priority: "then", clientValidates: true }],
    });
    expect(changed).toHaveBeenCalled();
  });

  it("says which support comes next when another is set first, and why a save is refused", async () => {
    const { user } = open(
      async () => FIN_DESIGN,
      "/supports",
      {},
      {
        ...supportsOf(),
        "design.setSupports": async () => Promise.reject({ key: "design.error.supportsNoneKept" }),
      },
    );
    await user.click(await screen.findByRole("button", { name: "Ordinateur" }));
    const sheet = screen.getByRole("dialog", { name: "Ordinateur" });
    await user.click(within(sheet).getByRole("radio", { name: "D’abord" }));
    expect(within(sheet).getByText("Téléphone passera ensuite.")).toBeTruthy();
    await user.click(within(sheet).getByRole("radio", { name: "Pas pour v0.1.0" }));
    await user.click(within(sheet).getByRole("button", { name: "Enregistrer" }));
    expect((await within(sheet).findByRole("alert")).textContent).toBe(
      "Gardez au moins un support : les écrans sont dessinés dessus.",
    );
    // Annuler writes nothing and closes the sheet.
    await user.click(within(sheet).getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens no sheet for someone who may not write", async () => {
    open(async () => FIN_DESIGN, "/supports", {}, supportsOf(false));
    await screen.findByRole("table", { name: "Supports des écrans" });
    expect(screen.queryByRole("button", { name: "Tablette" })).toBeNull();
    expect(screen.getByText("Votre rôle ne permet pas de changer les supports.")).toBeTruthy();
  });

  it("says Koklo proposes the supports with the charte while none is chosen", async () => {
    open(async () => EMPTY, "/supports", {}, supportsOf(true, []));
    expect(
      await screen.findByText(
        "Pas encore de supports. Koklo les propose avec la charte, à partir de l’idée et de la page « Pour qui ».",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("says when the supports could not be read, and reads them again", async () => {
    let fail = true;
    const { user } = open(
      async () => FIN_DESIGN,
      "/supports",
      {},
      {
        "design.supports": async () => {
          if (fail) throw new Error("down");
          return { canWrite: true, supports: FIN_DESIGN.supports };
        },
      },
    );
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Le Design n’a pas pu être lu.",
    );
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("table", { name: "Supports des écrans" })).toBeTruthy();
  });

  it("keeps the overview's Supports card in step: the tablet next says so", async () => {
    open(async () => ({
      ...FIN_DESIGN,
      supports: [
        { id: "phone", priority: "first", width: 390, clientValidates: true },
        { id: "desktop", priority: "then", width: 1440, clientValidates: true },
        { id: "tablet", priority: "then", width: 768, clientValidates: true },
      ],
    }));
    expect(await screen.findByText("Téléphone d’abord, puis ordinateur et tablette")).toBeTruthy();
    expect(screen.getByText("Marie valide sur téléphone, ordinateur et tablette.")).toBeTruthy();
  });
});
