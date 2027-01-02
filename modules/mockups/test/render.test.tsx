// @vitest-environment jsdom
import { addCalendarDays, calendarDateIn, zonedInstant } from "@koklo/kit/time";
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider, FRAME_CSP, FRAME_SANDBOX, PROBE_SANDBOX } from "@koklo/ui";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { S05_CHECK, S05_DESKTOP, S05_PHONE } from "../src/demo/fin-mockups.ts";
import { sanitizeDocument } from "../src/domain/sanitize.ts";
import { journeysOf, keptSupports } from "../src/domain/screens.ts";
import { checkOut } from "../src/operations/check.ts";
import type { MockupRead } from "../src/operations/mockup.ts";
import type { ScreensRead } from "../src/operations/screens.ts";
import MockupsScreen from "../src/ui/app/mockups-screen.tsx";
import { FIN_JOURNEYS, FIN_SCREENS, FIN_SUPPORTS } from "./fin.ts";

let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => ({ openApp: vi.fn(), openPanel: vi.fn() }),
}));

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(cleanup);

const html = (text: string) => {
  const result = sanitizeDocument(text);
  if (!result.ok) throw new Error("refused");
  return result.html;
};

/** Board FinMaquettes' project: S-05 drawn on phone (and desktop unless `phoneOnly`), revision 2. */
function read(options: { phoneOnly?: boolean } = {}): ScreensRead {
  const supports = options.phoneOnly ? ["phone" as const] : ["phone" as const, "desktop" as const];
  return {
    listValidated: true,
    version: "0.1.0",
    journeys: journeysOf({
      screens: FIN_SCREENS,
      journeys: FIN_JOURNEYS,
      mockups: [{ screen: "S-05", revision: 2, supports }],
      drawing: new Set(),
    }),
    start: "S-06",
    supports: keptSupports(FIN_SUPPORTS).map(({ id, width, clientValidates }) => ({
      id,
      width,
      clientValidates,
    })),
    client: "Marie",
  };
}

type Options = {
  phoneOnly?: boolean;
  heavy?: boolean;
  fails?: boolean;
  check?: NonNullable<MockupRead["mockup"]>["check"];
};

function mockupOf(options: Options = {}): MockupRead {
  return {
    screen: "S-05",
    requests: [],
    validated: null,
    mockup: {
      versionId: null,
      revision: 2,
      supports: options.phoneOnly ? ["phone"] : ["phone", "desktop"],
      drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
      pushedBy: { kind: "person", name: "Léa Martin" },
      // Sent 4 minutes ago, as the board says.
      at: new Date(Date.now() - 4 * 60_000 - 5_000).toISOString(),
      address: "reserver.salon-lumiere.fr",
      removed: {},
      check: options.check ?? null,
      documents: [
        options.heavy
          ? { support: "phone", state: "tooLarge", html: null, bytes: 600 * 1024 }
          : { support: "phone", state: "drawn", html: html(S05_PHONE), bytes: 4000 },
        ...(options.phoneOnly
          ? []
          : [
              {
                support: "desktop" as const,
                state: "drawn" as const,
                html: html(S05_DESKTOP),
                bytes: 4000,
              },
            ]),
      ],
    },
  };
}

function open(
  options: Options = {},
  answers: Record<string, (input: Record<string, unknown>) => unknown> = {},
) {
  const call = vi.fn((operation: string, input: Record<string, unknown> = {}) => {
    if (operation === "mockups.screens") return Promise.resolve(read(options));
    if (operation === "mockups.mockup") {
      return options.fails ? Promise.reject(new Error("down")) : Promise.resolve(mockupOf(options));
    }
    const answer = answers[operation];
    if (answer) return Promise.resolve().then(() => answer(input));
    return Promise.reject(new Error(operation));
  });
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    version: "0.1.0",
    call,
    can: () => true,
    errorOf: (error: unknown) =>
      error && typeof error === "object" && "key" in error
        ? (error as { key: string; params: Record<string, unknown> })
        : undefined,
    proposalErrorText: () => undefined,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <MockupsScreen
        appKey="mockups"
        path="/screen/S-05"
        params={{ screen: "S-05" }}
        navigate={navigate}
      />
    </FormatProvider>,
  );
  return { call, view, navigate, user: userEvent.setup() };
}

describe("the canvas renders a mockup safely (KO-802, boards FinMaquettes and FinMaquettesOrdinateur)", () => {
  it("shows S-05 on the phone in a frame that cannot run script nor reach Koklo's origin", async () => {
    const { call, view } = open();
    const frame = (await screen.findByTitle("S-05 dessiné sur Téléphone")) as HTMLIFrameElement;
    expect(call).toHaveBeenCalledWith("mockups.mockup", { projectId: "p1", screenId: "S-05" });
    expect(frame.getAttribute("sandbox")).toBe(FRAME_SANDBOX);
    expect(frame.getAttribute("sandbox")).not.toMatch(/allow-scripts|allow-same-origin/);
    expect(frame.hasAttribute("src")).toBe(false);
    expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(frame.getAttribute("srcdoc")).toContain(`content="${FRAME_CSP}"`);
    expect(frame.getAttribute("srcdoc")).toContain("Continuer vers le paiement");
    expect(frame.style.colorScheme).toBe("light");
    expect(view.container.querySelector('[data-frame="phone"]')).toBeTruthy();
    const region = screen.getByRole("region", { name: "Maquette de S-05 sur Téléphone" });
    expect(region.dataset.mockup).toBe("drawn");
    // axe cannot enter a frame in jsdom: it reads a copy without it (the frame has its title, checked above).
    const copy = view.container.cloneNode(true) as HTMLElement;
    for (const inner of Array.from(copy.querySelectorAll("iframe"))) inner.remove();
    document.body.append(copy);
    const result = await axe.run(copy, { rules: { "color-contrast": { enabled: false } } });
    copy.remove();
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });

  it("switches to Ordinateur: the desktop document in the browser frame, with the site's address", async () => {
    const { user, view } = open();
    await screen.findByTitle("S-05 dessiné sur Téléphone");
    await user.click(screen.getByRole("radio", { name: "Ordinateur" }));
    const frame = await screen.findByTitle("S-05 dessiné sur Ordinateur");
    expect(frame.getAttribute("srcdoc")).toContain('content="width=1440"');
    expect(frame.style.width || frame.style.inlineSize).toBe("1440px");
    const browser = view.container.querySelector('[data-frame="desktop"]') as HTMLElement;
    expect(browser.textContent).toContain("reserver.salon-lumiere.fr");
    expect(browser.style.transform).toMatch(/^scale\(0\.\d+\)$/);
  });

  it("says a support is not drawn yet when only the phone is", async () => {
    const { user } = open({ phoneOnly: true });
    await screen.findByTitle("S-05 dessiné sur Téléphone");
    await user.click(screen.getByRole("radio", { name: "Ordinateur" }));
    expect(await screen.findByText("Pas encore dessiné sur ordinateur")).toBeTruthy();
    expect(screen.queryByTitle("S-05 dessiné sur Ordinateur")).toBeNull();
  });

  it("says a document is too heavy to show, and when it cannot be read", async () => {
    open({ heavy: true });
    expect(
      await screen.findByText("Cette maquette est trop lourde pour être affichée."),
    ).toBeTruthy();
    expect(screen.getByText("600 Ko sur ce support, 512 Ko au plus.")).toBeTruthy();
    cleanup();
    open({ fails: true });
    expect(await screen.findByText("La maquette n’a pas pu être lue.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });
});

/** The hidden copies the canvas measures, loaded (jsdom lays nothing out: every text box is empty, nothing is at fault). */
async function loadProbes(view: ReturnType<typeof render>) {
  await waitFor(() => expect(view.container.querySelectorAll("iframe[data-probe]").length).toBe(2));
  const probes = Array.from(
    view.container.querySelectorAll<HTMLIFrameElement>("iframe[data-probe]"),
  );
  for (const probe of probes) fireEvent.load(probe);
  return probes;
}

describe("Koklo's check in the Agent tab (KO-803, board FinMaquettes)", () => {
  it("shows the board's four lines: three passed and the message not drawn", async () => {
    const { view } = open({ check: checkOut(S05_CHECK) });
    const card = await screen.findByRole("region", { name: "Contrôle de Koklo" });
    expect(card.textContent).toContain("Koklo mesure la mise en page…");
    await loadProbes(view);
    await waitFor(() =>
      expect(card.textContent).toContain("Aucun texte coupé ni chevauché, sur les deux supports"),
    );
    const lines = Array.from(card.querySelectorAll("li")).map((line) => [
      line.dataset.status,
      line.textContent?.replace(/^(?:check_circle|error)(?:Vérifié|À regarder) : /, ""),
    ]);
    expect(lines).toEqual([
      ["passed", "Couleurs et textes de la charte, rien d’autre"],
      ["passed", "Les 4 critères de F-007 ont leur élément"],
      ["passed", "Aucun texte coupé ni chevauché, sur les deux supports"],
      ["warning", "Le message « téléphone mal écrit » n’est pas dessiné"],
    ]);
    // A warning never blocks: the card holds no button.
    expect(card.querySelector("button")).toBeNull();
  });

  it("measures in a hidden copy that still runs no script and loads nothing", async () => {
    const { view } = open({ check: checkOut(S05_CHECK) });
    const [probe] = await loadProbes(view);
    expect(PROBE_SANDBOX).toBe("allow-same-origin");
    expect(probe?.getAttribute("sandbox")).toBe(PROBE_SANDBOX);
    expect(probe?.getAttribute("sandbox")).not.toMatch(/allow-scripts|allow-forms|allow-top/);
    expect(probe?.getAttribute("srcdoc")).toContain(`content="${FRAME_CSP}"`);
    expect(probe?.getAttribute("aria-hidden")).toBe("true");
    expect(probe?.hasAttribute("inert")).toBe(true);
    expect(probe?.getAttribute("tabindex")).toBe("-1");
    // The frame the team sees keeps every restriction.
    const frame = await screen.findByTitle("S-05 dessiné sur Téléphone");
    expect(frame.getAttribute("sandbox")).toBe("");
  });

  it("names the colour outside the charte and where, and outlines its element on hover", async () => {
    const check = {
      lines: [
        {
          id: "charte",
          status: "warning" as const,
          items: [
            {
              value: "#ff0000",
              kind: "color" as const,
              support: "phone" as const,
              where: '[data-k="cta"]',
            },
          ],
        },
        {
          id: "criteria:F-007",
          status: "warning" as const,
          count: { done: 3, total: 4 },
          items: [{ value: "F-007.4", kind: "criterion" as const }],
        },
      ],
    };
    const { view } = open({ check });
    const card = await screen.findByRole("region", { name: "Contrôle de Koklo" });
    expect(card.textContent).toContain("Hors de la charte : #ff0000 (cta, téléphone)");
    expect(card.textContent).toContain(
      "3 critères sur 4 de F-007 ont leur élément : il manque F-007.4",
    );
    const [probe] = await loadProbes(view);
    const inner = probe?.contentWindow as (Window & typeof globalThis) | null;
    // jsdom neither reads `srcdoc` nor lays out: the copy is given the button, standing where the phone draws it.
    const copy = probe?.contentDocument;
    if (!inner || !copy) throw new Error("no copy");
    copy.body.innerHTML = '<button data-k="cta">Continuer vers le paiement</button>';
    inner.Element.prototype.getBoundingClientRect = () => new DOMRect(28, 760, 334, 68);
    const line = card.querySelector('[data-check="charte"]') as HTMLElement;
    fireEvent.mouseEnter(line);
    const outline = view.container.querySelector("[data-outline]") as HTMLElement | null;
    expect(outline).not.toBeNull();
    fireEvent.mouseLeave(line);
    expect(view.container.querySelector("[data-outline]")).toBeNull();
  });

  it("says when a revision was saved before Koklo checked mockups", async () => {
    open();
    const card = await screen.findByRole("region", { name: "Contrôle de Koklo" });
    expect(card.textContent).toContain(
      "Koklo n’a pas contrôlé cette version : elle date d’avant son contrôle.",
    );
  });
});

describe("reviewing a drawn screen (KO-806, boards FinMaquettes and FinMaquettesOrdinateur)", () => {
  it("says who drew the revision and who sent it, above Koklo's check", async () => {
    open({ check: checkOut(S05_CHECK) });
    expect(await screen.findByRole("heading", { name: "Dessiné par Claude Code" })).toBeTruthy();
    expect(document.querySelector('[data-review="drawn-by"] p')?.textContent).toBe(
      "Envoyé par Léa il y a 4 min · version 2",
    );
  });

  it("sends S-05 to Marie, and opens the Retouche tab for a retouch", async () => {
    const sent = vi.fn(() => ({ screen: "S-05", state: "with_client", changed: true }));
    const { user, call } = open({ check: checkOut(S05_CHECK) }, { "mockups.sendToClient": sent });
    await user.click(await screen.findByRole("button", { name: "Valider, envoyer à Marie" }));
    expect(call).toHaveBeenCalledWith("mockups.sendToClient", {
      projectId: "p1",
      screenId: "S-05",
    });
    await waitFor(() => expect(sent).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Demander une retouche" }));
    expect(screen.getByRole("tab", { name: "Retouche" }).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("says why sending is refused while the desktop Marie validates on is not drawn", async () => {
    const { user } = open(
      { phoneOnly: true },
      {
        "mockups.sendToClient": () => {
          throw {
            key: "mockups.error.supportsMissing",
            params: { id: "S-05", support: "desktop", others: 0 },
          };
        },
      },
    );
    await user.click(await screen.findByRole("button", { name: "Valider, envoyer à Marie" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "S-05 n’est pas encore dessiné sur l’ordinateur : la cliente le valide aussi là.",
    );
  });

  it("plays the journey: a press on the button's hit area opens S-06; Quitter and Escape leave", async () => {
    const { view, user, navigate } = open({ check: checkOut(S05_CHECK) });
    const [probe] = await loadProbes(view);
    const inner = probe?.contentWindow as (Window & typeof globalThis) | null;
    const copy = probe?.contentDocument;
    if (!inner || !copy) throw new Error("no copy");
    // jsdom neither reads `srcdoc` nor lays out: the copy is given the button where the phone draws it.
    copy.body.innerHTML =
      '<button data-k="cta" data-goto="S-06">Continuer vers le paiement</button><a data-goto="S-99">Ailleurs</a>';
    inner.Element.prototype.getBoundingClientRect = () => new DOMRect(28, 760, 334, 68);
    await user.click(screen.getByRole("button", { name: "Jouer" }));
    const links = screen.getByRole("navigation", { name: "Liens de la maquette" });
    // A link to a screen that is not in the list gets no hit area.
    expect(
      within(links)
        .getAllByRole("button")
        .map((item) => item.getAttribute("aria-label")),
    ).toEqual(["Continuer vers le paiement : ouvrir S-06"]);
    // The frame the team sees is untouched: still no permission at all.
    expect((await screen.findByTitle("S-05 dessiné sur Téléphone")).getAttribute("sandbox")).toBe(
      "",
    );
    await user.click(within(links).getByRole("button"));
    expect(navigate).toHaveBeenCalledWith("/screen/S-06");
    await user.click(screen.getByRole("button", { name: "Quitter" }));
    expect(screen.queryByRole("navigation", { name: "Liens de la maquette" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Jouer" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Jouer" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Liens de la maquette" })).toBeNull();
  });
});

describe("retouching a drawn screen (KO-807, board FinMaquettesRetouche)", () => {
  const TOKEN = { id: "0f8e1c2d-3b4a-4c5d-8e6f-7a8b9c0d1e2f", name: "Claude Code · poste de Léa" };

  /** jsdom neither reads `srcdoc` nor lays out: each copy is given its page, every element where the phone draws it. */
  async function laidOut(view: ReturnType<typeof render>) {
    const probes = await loadProbes(view);
    const pages = [
      '<main data-k="page"><label data-k="sms-reminder"><svg></svg> Me rappeler par SMS la veille</label><button data-k="cta" data-component="Bouton principal" style="margin-top: 24px">Continuer vers le paiement</button></main>',
      '<main data-k="page"><button data-k="cta" data-component="Bouton principal">Continuer vers le paiement</button></main>',
    ];
    probes.forEach((probe, index) => {
      const inner = probe.contentWindow as (Window & typeof globalThis) | null;
      const copy = probe.contentDocument;
      if (!inner || !copy) throw new Error("no copy");
      copy.body.innerHTML = pages[index] ?? "";
      inner.Element.prototype.getBoundingClientRect = () => new DOMRect(28, 760, 334, 68);
    });
  }

  it("says to touch an element, selects the button, and saves its new text as a retouch", async () => {
    const retouched = vi.fn(() => ({ screen: "S-05", revision: 3 }));
    const { view, user, call } = open(
      { check: checkOut(S05_CHECK) },
      {
        "design.system": () => ({
          system: { components: [{ name: "Bouton principal" }, { name: "Lien" }] },
        }),
        "agents.listTokens": () => [{ ...TOKEN, revokedAt: null }],
        "mockups.retouch": retouched,
      },
    );
    await laidOut(view);
    await user.click(await screen.findByRole("tab", { name: "Retouche" }));
    expect(screen.getByText("Touchez un élément de la maquette.")).toBeTruthy();
    const elements = await screen.findByRole("navigation", { name: "Éléments de la maquette" });
    await user.click(
      within(elements).getByRole("button", {
        name: "Sélectionner Bouton « Continuer vers le paiement »",
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Bouton « Continuer vers le paiement »" }),
    ).toBeTruthy();
    expect(screen.getByText("Sélectionné sur la maquette")).toBeTruthy();
    expect(view.container.querySelector('[data-selected="cta"]')).not.toBeNull();
    const text = screen.getByLabelText("Texte") as HTMLInputElement;
    expect(text.value).toBe("Continuer vers le paiement");
    expect((screen.getByLabelText("Composant") as HTMLSelectElement).value).toBe(
      "Bouton principal",
    );
    // Nothing changed yet: no save button.
    expect(screen.queryByRole("button", { name: "Enregistrer la retouche" })).toBeNull();
    await user.clear(text);
    await user.type(text, "Payer l’acompte");
    await user.click(screen.getByRole("button", { name: "Enregistrer la retouche" }));
    expect(call).toHaveBeenCalledWith("mockups.retouch", {
      projectId: "p1",
      screenId: "S-05",
      element: "cta",
      revision: 2,
      text: "Payer l’acompte",
    });
    await waitFor(() => expect(retouched).toHaveBeenCalled());
  });

  it("says when the element is on one support only, and shows a refusal in the module's words", async () => {
    const { view, user } = open(
      { check: checkOut(S05_CHECK) },
      {
        "design.system": () => ({ system: { components: [] } }),
        "agents.listTokens": () => [],
        "mockups.retouch": () => {
          throw { key: "mockups.error.revisionChanged", params: { id: "S-05", revision: 3 } };
        },
      },
    );
    await laidOut(view);
    await user.click(await screen.findByRole("tab", { name: "Retouche" }));
    const elements = await screen.findByRole("navigation", { name: "Éléments de la maquette" });
    await user.click(
      within(elements).getByRole("button", {
        name: "Sélectionner Texte « Me rappeler par SMS la veille »",
      }),
    );
    expect(
      screen.getByText("Seulement sur téléphone : la retouche ne change que ce support."),
    ).toBeTruthy();
    const margin = screen.getByLabelText("Marge au-dessus") as HTMLInputElement;
    await user.clear(margin);
    await user.type(margin, "32");
    await user.click(screen.getByRole("button", { name: "Enregistrer la retouche" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "La maquette a changé entre-temps (version 3) : relisez-la avant de la retoucher.",
    );
  });

  it("sends the retouch described to the agent that drew the screen, then follows it in the Agent tab", async () => {
    const asked = vi.fn(() => ({ screen: "S-05", drawer: "agent", drawing: null, drawn: null }));
    const { view, user, call } = open(
      { check: checkOut(S05_CHECK) },
      {
        "design.system": () => ({ system: { components: [] } }),
        "agents.listTokens": () => [{ ...TOKEN, revokedAt: null }],
        "mockups.askRetouch": asked,
        "mockups.drawings": () => ({ drawings: [] }),
      },
    );
    await laidOut(view);
    await user.click(await screen.findByRole("tab", { name: "Retouche" }));
    const request = screen.getByPlaceholderText(
      "Par exemple : sur téléphone, le bouton reste visible en bas.",
    );
    await user.type(request, "Le bouton reste visible en bas.");
    await waitFor(() =>
      expect((screen.getByRole("combobox", { name: "Agent" }) as HTMLSelectElement).value).toBe(
        TOKEN.id,
      ),
    );
    await user.click(screen.getByRole("button", { name: "Envoyer à l’agent" }));
    expect(call).toHaveBeenCalledWith("mockups.askRetouch", {
      projectId: "p1",
      screenId: "S-05",
      request: "Le bouton reste visible en bas.",
      element: null,
      drawer: "agent",
      tokenId: TOKEN.id,
    });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Agent" }).getAttribute("aria-selected")).toBe("true"),
    );
  });

  it("has Koklo draw the retouch from the current revision, for the element selected", async () => {
    const asked = vi.fn(() => ({
      screen: "S-05",
      drawer: "koklo",
      drawing: null,
      drawn: { revision: 3 },
    }));
    const { view, user, call } = open(
      { check: checkOut(S05_CHECK) },
      {
        "design.system": () => ({ system: { components: [] } }),
        "agents.listTokens": () => [],
        "mockups.askRetouch": asked,
        "mockups.drawings": () => ({ drawings: [] }),
      },
    );
    await laidOut(view);
    await user.click(await screen.findByRole("tab", { name: "Retouche" }));
    const elements = await screen.findByRole("navigation", { name: "Éléments de la maquette" });
    await user.click(
      within(elements).getByRole("button", {
        name: "Sélectionner Bouton « Continuer vers le paiement »",
      }),
    );
    expect(screen.getByText("Ou décrivez la retouche à l’agent")).toBeTruthy();
    // Without a local agent, Koklo is the one chosen.
    expect((screen.getByRole("combobox", { name: "Agent" }) as HTMLSelectElement).value).toBe(
      "koklo",
    );
    await user.type(
      screen.getByRole("textbox", { name: "Ou décrivez la retouche à l’agent" }),
      "Plus haut",
    );
    await user.click(screen.getByRole("button", { name: "Envoyer à l’agent" }));
    expect(call).toHaveBeenCalledWith("mockups.askRetouch", {
      projectId: "p1",
      screenId: "S-05",
      request: "Plus haut",
      element: "cta",
      drawer: "koklo",
    });
    await waitFor(() => expect(asked).toHaveBeenCalled());
  });
});

describe("Marie's pinned words in the Avis tab (KO-809, board FinMaquettesAvis)", () => {
  const WORD = "11111111-2222-4333-8444-555555555555";
  const comments = (resolved = false) => ({
    screen: "S-05",
    revision: 2,
    canPin: false,
    canAnswer: true,
    threads: [
      {
        id: WORD,
        number: 1,
        revision: 2,
        support: "phone",
        element: "cta",
        point: null,
        text: "Pourquoi pas « Choisir ce créneau » sur le bouton ?",
        // Yesterday at noon, so the thread reads "hier" whatever the hour the test runs.
        at: yesterdayNoon(),
        author: "Marie Lefèvre",
        mine: false,
        current: true,
        resolved: resolved ? { at: new Date().toISOString(), by: "Léa Martin" } : null,
        replies: [
          {
            id: "66666666-7777-4888-9999-000000000000",
            text: "Bonne idée, je le change.",
            at: new Date().toISOString(),
            author: "Léa Martin",
            mine: false,
          },
        ],
      },
      {
        id: "22222222-3333-4444-8555-666666666666",
        number: 2,
        revision: 1,
        support: "phone",
        element: "gone",
        point: null,
        text: "Un mot sur un élément parti.",
        at: new Date(Date.now() - 72 * 3_600_000).toISOString(),
        author: "Marie Lefèvre",
        mine: false,
        current: false,
        resolved: null,
        replies: [],
      },
    ],
  });

  function yesterdayNoon(): string {
    const today = calendarDateIn(new Date(), "Africa/Lome");
    return zonedInstant(
      addCalendarDays(today, -1),
      { hour: 12, minute: 0 },
      "Africa/Lome",
    ).toISOString();
  }

  it("numbers pin 1 on the button, selects its thread, answers it and resolves it", async () => {
    const reply = vi.fn(() => ({ id: WORD, at: new Date().toISOString(), screen: "S-05" }));
    const resolve = vi.fn(() => ({ id: WORD, screen: "S-05", resolved: true, changed: true }));
    const { view, user } = open(
      {},
      {
        "mockups.comments": () => comments(),
        "mockups.reply": reply,
        "mockups.resolveComment": resolve,
      },
    );
    await screen.findByTitle("S-05 dessiné sur Téléphone");
    await user.click(screen.getByRole("tab", { name: "Avis" }));
    const [probe] = await loadProbes(view);
    const inner = probe?.contentWindow as (Window & typeof globalThis) | null;
    const copy = probe?.contentDocument;
    if (!inner || !copy) throw new Error("no copy");
    copy.body.innerHTML = '<button data-k="cta">Continuer vers le paiement</button>';
    inner.Element.prototype.getBoundingClientRect = () => new DOMRect(28, 760, 334, 68);
    const pin = await screen.findByRole("button", {
      name: "Point 1 : Pourquoi pas « Choisir ce créneau » sur le bouton ?",
    });
    expect(pin.textContent).toBe("1");
    const threads = screen.getByRole("list", { name: "Les mots de Marie" });
    expect(threads.textContent).toContain("Marie · hier · point 1");
    expect(threads.textContent).toContain("Léa · ");
    const previous = screen.getByRole("region", { name: "Sur une version précédente" });
    expect(previous.textContent).toContain("point 2 · version 1");
    await user.click(pin);
    expect(pin.getAttribute("aria-pressed")).toBe("true");
    const field = screen.getByRole("textbox", { name: "Répondre à Marie, point 1" });
    await user.type(field, "C’est changé.{Enter}");
    expect(reply).toHaveBeenCalledWith({ projectId: "p1", commentId: WORD, text: "C’est changé." });
    await user.click(screen.getByRole("button", { name: "Résoudre, point 1" }));
    expect(resolve).toHaveBeenCalledWith({ projectId: "p1", commentId: WORD, resolved: true });
  });

  it("says who resolved a thread and offers to open it again", async () => {
    const { user } = open({}, { "mockups.comments": () => comments(true) });
    await screen.findByTitle("S-05 dessiné sur Téléphone");
    await user.click(screen.getByRole("tab", { name: "Avis" }));
    expect(await screen.findByText("Résolu par Léa")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rouvrir, point 1" })).toBeTruthy();
  });
});
