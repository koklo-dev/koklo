// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { matchPath } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Counts, reviewOf } from "../koklo.module.ts";
import type { ReviewOverview } from "../src/operations/overview.ts";
import ReviewScreen from "../src/ui/app/review-screen.tsx";

// The host is the app's: the window reads it with `useModuleHost`, which the test answers with its own.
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

/** The path the window shows, as the shell would keep it in the address. */
let at_ = "/";

function Window({ at = "/" }: { at?: string }) {
  const [path, setPath] = useState(at);
  const route = path.split("?")[0] ?? "/";
  const params =
    matchPath("/deliverable/$deliverable/group/$group", route) ??
    matchPath("/deliverable/$deliverable", route) ??
    {};
  at_ = path;
  return (
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <ReviewScreen appKey="review" path={path} params={params} navigate={setPath} />
    </FormatProvider>
  );
}

const counts = (toReview: number, reviewed: number): Counts => ({
  toReview,
  reviewed,
  total: toReview + reviewed,
  proposedAt: null,
  groups: null,
  acceptGroup: null,
  proposal: null,
  acceptProposal: null,
  dismissProposal: null,
});

/** The Review as the API answers it: the Functional spec takes part, the other deliverables do not yet. */
const overview = (
  functional: Counts | null,
  dismissed: string[] = [],
  extra: [string, Counts][] = [],
): ReviewOverview => ({
  version: { number: "0.1.0", state: "framing" },
  ...reviewOf({
    dismissed: new Set(dismissed),
    counts: new Map([
      ...(functional ? ([["functional", functional]] as const) : []),
      ...(extra as [never, Counts][]),
    ]),
  }),
});

function open(answer: () => Promise<ReviewOverview>, at?: string) {
  const call = vi.fn(answer);
  const listeners = new Set<() => void>();
  current = {
    projectId: "p1",
    call,
    can: () => true,
    onChanged: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  } as unknown as ModuleHost;
  const view = render(<Window {...(at ? { at } : {})} />);
  return {
    call,
    view,
    user: userEvent.setup(),
    changed: () => {
      for (const listener of listeners) listener();
    },
  };
}

/** What a screen reader reads of an element: its text, the icons (aria-hidden) left out. */
const spoken = (element: Element) => {
  const copy = element.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return copy.textContent;
};

/** Each card's name and two lines. */
const cards = () =>
  within(screen.getByRole("list", { name: "Relecture" }))
    .getAllByRole("button")
    .map(spoken);

const sidebar = () => screen.getByRole("list", { name: "Livrables" });

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("the Review's home (board FinRelecture)", () => {
  it("says how many proposals wait, and gives each deliverable its card", async () => {
    const { call, view } = open(async () => overview(counts(20, 8)));
    expect(screen.getByText("Chargement de la relecture…")).toBeDefined();
    await screen.findByRole("heading", { name: "Relecture" });
    expect(call).toHaveBeenCalledWith("review.overview", { projectId: "p1" });
    expect(
      screen.getByText(
        "20 propositions de Koklo attendent l’équipe. Rien n’est figé sans votre relecture.",
      ),
    ).toBeDefined();
    expect(cards()).toEqual([
      "Fonctionnel20 à relire28 propositions de Koklo · 8 relues",
      "DonnéesRien à relireKoklo n’a rien proposé pour l’instant",
      "ArchitectureRien à relireKoklo n’a rien proposé pour l’instant",
      "TechniqueRien à relireKoklo n’a rien proposé pour l’instant",
      "SécuritéRien à relireKoklo n’a rien proposé pour l’instant",
      "DesignRien à relireKoklo n’a rien proposé pour l’instant",
      "QualitéRien à relireKoklo n’a rien proposé pour l’instant",
    ]);
    await a11y(view.container);
  });

  it("lists the deliverables in the window's sidebar, 20 beside Fonctionnel", async () => {
    open(async () => overview(counts(20, 8)));
    await screen.findByRole("heading", { name: "Relecture" });
    const entries = within(sidebar()).getAllByRole("button");
    expect(entries.map((entry) => entry.textContent)).toEqual([
      expect.stringMatching(/Fonctionnel20$/),
      expect.stringMatching(/Données$/),
      expect.stringMatching(/Architecture$/),
      expect.stringMatching(/Technique$/),
      expect.stringMatching(/Sécurité$/),
      expect.stringMatching(/Design$/),
      expect.stringMatching(/Qualité$/),
    ]);
    // Each one keeps its deliverable's icon; only what takes part opens.
    expect(entries.map((entry) => entry.querySelector(".ko-icon")?.textContent)).toEqual([
      "checklist",
      "database",
      "account_tree",
      "terminal",
      "shield",
      "palette",
      "fact_check",
    ]);
    expect(entries.map((entry) => entry.getAttribute("aria-disabled"))).toEqual([
      null,
      "true",
      "true",
      "true",
      "true",
      "true",
      "true",
    ]);
  });

  it("opens nothing from a deliverable that does not take part yet: no chevron, aria-disabled", async () => {
    const { user } = open(async () => overview(counts(20, 8)));
    await screen.findByRole("heading", { name: "Relecture" });
    const list = screen.getByRole("list", { name: "Relecture" });
    const data = within(list).getByRole("button", { name: /^Données/ });
    expect(data.getAttribute("aria-disabled")).toBe("true");
    expect(data.querySelector(".ko-icon")?.textContent).toBe("database");
    expect([...data.querySelectorAll(".ko-icon")].map((icon) => icon.textContent)).not.toContain(
      "chevron_right",
    );
    await user.click(data);
    expect(at_).toBe("/");
    const functional = within(list).getByRole("button", { name: /^Fonctionnel/ });
    expect(functional.textContent).toContain("chevron_right");
    await user.click(functional);
    expect(at_).toBe("/deliverable/functional");
    await screen.findByRole("heading", { name: "Fonctionnel" });
    expect(screen.getByText("8 relues sur 28")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Toutes les relectures" }));
    expect(at_).toBe("/");
  });
});

describe("the Review in the middle of the framing (board FinRelectureAccueilMilieu)", () => {
  it("says Tout est relu, and Pas dans v0.1.0 for Architecture set aside", async () => {
    open(async () => overview(counts(0, 28), ["architecture"]));
    await screen.findByRole("heading", { name: "Relecture" });
    expect(cards()[0]).toBe("FonctionnelTout est relu28 propositions relues");
    expect(cards()[2]).toBe("ArchitecturePas dans v0.1.0Écartée au cadrage");
    expect(
      screen.getByText(
        "Rien n’attend l’équipe pour l’instant. Rien n’est figé sans votre relecture.",
      ),
    ).toBeDefined();
  });

  it("counts another deliverable once its module takes part, and leaves out what is set aside", async () => {
    open(async () =>
      overview(
        counts(0, 28),
        ["data"],
        [
          ["quality", counts(3, 0)],
          ["data", counts(5, 0)],
        ],
      ),
    );
    await screen.findByRole("heading", { name: "Relecture" });
    expect(
      screen.getByText(
        "3 propositions de Koklo attendent l’équipe. Rien n’est figé sans votre relecture.",
      ),
    ).toBeDefined();
    expect(cards()[6]).toBe("Qualité3 à relire3 propositions de Koklo · 0 relue");
    expect(cards()[1]).toBe("DonnéesPas dans v0.1.0Écartée au cadrage");
    const entries = within(sidebar()).getAllByRole("button");
    expect(entries[6]?.textContent).toMatch(/Qualité3$/);
    expect(entries[1]?.textContent).toMatch(/Données$/);
  });
});

describe("the Review's states", () => {
  it("says it could not load, and tries again", async () => {
    let fail = true;
    const { user } = open(async () => {
      if (fail) throw new Error("down");
      return overview(counts(20, 8));
    });
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByText("La relecture n’a pas pu être chargée.")).toBeDefined();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await screen.findByRole("heading", { name: "Relecture" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reads again when something changed", async () => {
    let waiting = 20;
    const { changed } = open(async () => overview(counts(waiting, 28 - waiting)));
    await screen.findByText(/^20 propositions/);
    waiting = 13;
    changed();
    await waitFor(() => expect(screen.getByText(/^13 propositions/)).toBeDefined());
  });

  it("shows the home for a deliverable typed by hand that opens nothing", async () => {
    open(async () => overview(counts(20, 8)), "/deliverable/data");
    await screen.findByRole("heading", { name: "Relecture" });
    expect(screen.queryByRole("button", { name: "Toutes les relectures" })).toBeNull();
  });
});
