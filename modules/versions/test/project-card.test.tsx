// @vitest-environment jsdom
import { type ModuleHost, WidgetTitleContext } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersionPage } from "../koklo.module.ts";
import type { VersionLine, VersionsList } from "../src/ui/app/list.ts";
import ProjectCard from "../src/ui/widget/project-card.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn(), hasApp: vi.fn((_key: string) => false) };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
  shell.hasApp.mockImplementation(() => false);
});

type State = VersionLine["state"];

function line(number: string, state: State, planned: number, isCurrent = false): VersionLine {
  return {
    id: number,
    number,
    title: "",
    goal: "",
    state,
    current: isCurrent,
    createdAt: "2027-01-20T09:00:00Z",
    content: { planned, features: 9, deliverables: 0 },
  };
}

const LIST: VersionsList = {
  versions: [
    line("0.1.0", "construction", 0, true),
    line("0.2.0", "framing", 2),
    line("0.3.0", "ideas", 0),
  ],
  later: 1,
  proposed: "0.4.0",
  client: "Marie",
  canManage: true,
  followed: "0.2.0",
};

/** The followed version's page as `versions.get` gives it (board FinParBureauV2: v0.2.0, nothing frozen yet). */
function pageOf(number: string, frozen = 0): VersionPage {
  const signed = number === "0.1.0";
  return {
    version: {
      number,
      title: "",
      goal: signed
        ? "Réserver en ligne."
        : "La fidélité et le prénom dans le SMS, demandé par Marie.",
      state: signed ? "construction" : "framing",
      createdAt: "2027-01-20T09:00:00Z",
    },
    versions: LIST.versions.map(({ number: n, state, current: c }) => ({
      number: n,
      state,
      current: c,
    })),
    steps: ["framing", "validation", "construction", "acceptance", "delivery"].map((id, index) => ({
      id,
      state: signed
        ? (["done", "done", "current", "todo", "todo"] as const)[index]
        : index === 0
          ? "current"
          : "todo",
    })),
    framing: { frozen, total: 6, frozenAt: null },
    contents: [],
    receives: [],
    blockers: [],
    toReview: 0,
    client: { name: "Marie Lefèvre", firstName: "Marie", company: "Salon Lumière" },
    submission: null,
    progress: [],
    changes: [],
    canManage: true,
    project: { name: "Portail de réservation", ideaPublishedAt: "2027-02-02T10:00:00Z" },
  } as unknown as VersionPage;
}

function open(
  answers: {
    list?: () => Promise<VersionsList>;
    page?: (version: string) => Promise<VersionPage>;
    follow?: (version: string) => Promise<unknown>;
    acceptance?: () => Promise<unknown>;
  } = {},
  version: string | null = "0.2.0",
) {
  const call = vi.fn((operation: string, input: { version?: string }) => {
    if (operation === "versions.list") return (answers.list ?? (async () => LIST))();
    if (operation === "versions.get")
      return (answers.page ?? (async (v) => pageOf(v)))(input.version ?? "");
    if (operation === "versions.follow")
      return (answers.follow ?? (async (v) => ({ version: v, current: false })))(
        input.version ?? "",
      );
    if (operation === "acceptance.overview" && answers.acceptance) return answers.acceptance();
    return Promise.reject(new Error(operation));
  });
  const changed = vi.fn();
  const title = vi.fn();
  current = {
    projectId: "p1",
    version: version ?? undefined,
    call,
    can: () => true,
    changed,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <WidgetTitleContext.Provider value={title}>
        <ProjectCard
          size="large"
          emptyState={{ message: "Ce projet n’a pas encore de version." }}
          openEmptyStateAction={() => undefined}
        />
      </WidgetTitleContext.Provider>
    </FormatProvider>,
  );
  return { call, changed, title, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("the project card follows the desktop's version (KO-603, board FinParBureauV2)", () => {
  it("shows v0.2.0: its elements to frame, its goal beside v0.1.0, its steps and the open versions", async () => {
    const { call, title, view } = open();
    expect(screen.getByLabelText("Lecture du projet")).toBeDefined();
    expect(await screen.findByText("éléments à cadrer")).toBeDefined();
    expect(call).toHaveBeenCalledWith("versions.get", { projectId: "p1", version: "0.2.0" });
    // The card's title replaces the manifest's once its effect ran.
    await waitFor(() => expect(title).toHaveBeenLastCalledWith("Portail de réservation · v0.2.0"));
    expect(
      screen.getByText(
        "La fidélité et le prénom dans le SMS, demandé par Marie. Elle avance à côté de v0.1.0, à son rythme.",
      ),
    ).toBeDefined();
    const steps = screen.getByRole("list", { name: "Étapes de v0.2.0" });
    expect(within(steps).getAllByRole("listitem")).toHaveLength(6);
    expect(within(steps).getByText("part de v0.1.0")).toBeDefined();
    expect(within(steps).getByText("2 éléments à cadrer")).toBeDefined();
    const box = screen.getByRole("list", { name: "Versions du projet" });
    const rows = within(box).getAllByRole("button");
    expect(rows.map((row) => row.textContent)).toEqual([
      "v0.1.0en construction",
      "v0.2.0en cadrage",
      "v0.3.0à cadrer",
    ]);
    expect(rows.map((row) => row.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    await a11y(view.container);
  });

  it("counts the frozen deliverables once framing started, and the features once signed", async () => {
    open({ page: async (v) => pageOf(v, 4) });
    expect(await screen.findByText("livrables figés sur 6")).toBeDefined();
    cleanup();
    open({ list: async () => ({ ...LIST, followed: "0.1.0" }) });
    expect(await screen.findByText("fonctionnalités")).toBeDefined();
    expect(screen.getByText("9")).toBeDefined();
    // The current version moves beside nothing.
    expect(screen.getByText("Réserver en ligne.")).toBeDefined();
  });

  it("follows another version from the box, then tells the desktop", async () => {
    const { call, changed, user } = open();
    await screen.findByText("éléments à cadrer");
    await user.click(screen.getByRole("button", { name: /v0.3.0/ }));
    expect(call).toHaveBeenCalledWith("versions.follow", { projectId: "p1", version: "0.3.0" });
    await waitFor(() => expect(changed).toHaveBeenCalled());
    // The followed one does nothing.
    call.mockClear();
    await user.click(screen.getByRole("button", { name: /v0.2.0/ }));
    expect(call).not.toHaveBeenCalledWith("versions.follow", expect.anything());
  });

  it("opens all the versions from Toutes", async () => {
    const { user } = open();
    await screen.findByText("éléments à cadrer");
    await user.click(screen.getByRole("button", { name: "Toutes" }));
    expect(shell.openApp).toHaveBeenCalledWith("versions", "/all");
  });

  it("says it when the versions cannot be read, and reads again", async () => {
    let fail = true;
    const { user } = open({
      list: async () => {
        if (fail) throw new Error("down");
        return LIST;
      },
    });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Les versions du projet n’ont pas pu être lues.",
    );
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("éléments à cadrer")).toBeDefined();
  });

  it("shows its empty state for a project with no version", async () => {
    open({ list: async () => ({ ...LIST, versions: [], followed: null }) }, null);
    expect(await screen.findByText("Ce projet n’a pas encore de version.")).toBeDefined();
  });
});

/** v0.1.0 in acceptance, signed by Marie on 9 February (board FinBureauRecette). */
function acceptancePage(): VersionPage {
  const page = pageOf("0.1.0") as unknown as Record<string, unknown>;
  return {
    ...page,
    version: { ...(page.version as object), state: "acceptance" },
    steps: ["framing", "validation", "construction", "acceptance", "delivery"].map((id, index) => ({
      id,
      state: (["done", "done", "done", "current", "todo"] as const)[index],
    })),
    signature: { at: "2027-02-09T10:00:00Z", by: "Marie Lefèvre" },
  } as unknown as VersionPage;
}

const ACCEPTANCE = {
  version: { number: "0.1.0" },
  tickets: { done: 14 },
  campaign: { key: "R-1" },
  totals: { passed: 90, total: 96 },
  trials: { played: 7, total: 12 },
  returns: { blocking: 1 },
  client: "Marie",
};

describe("the project card at the acceptance (KO-1012, board FinBureauRecette)", () => {
  const inAcceptance = {
    ...LIST,
    versions: [line("0.1.0", "acceptance", 0, true)],
    followed: "0.1.0",
  };

  it("counts the checks passed, says the blocking defect and her trials, and names the campaign", async () => {
    shell.hasApp.mockImplementation((key) => key === "acceptance");
    const { call } = open(
      {
        list: async () => inAcceptance,
        page: async () => acceptancePage(),
        acceptance: async () => ACCEPTANCE,
      },
      "0.1.0",
    );
    expect(await screen.findByText("vérifications passées sur 96")).toBeDefined();
    expect(screen.getByText("90")).toBeDefined();
    expect(
      screen.getByText("Une anomalie bloquante reste ouverte. Marie a fait 7 essais sur 12."),
    ).toBeDefined();
    // Read with the very input of the Acceptance window: one read for both.
    expect(call).toHaveBeenCalledWith("acceptance.overview", {
      projectId: "p1",
      versionId: "0.1.0",
    });
    const steps = screen.getByRole("list", { name: "Étapes de v0.1.0" });
    expect(within(steps).getByText("signée le 9 févr.")).toBeDefined();
    expect(within(steps).getByText("14 tickets terminés")).toBeDefined();
    expect(within(steps).getByText("campagne R-1")).toBeDefined();
  });

  it("keeps the features without the app, before a campaign, or when the overview fails", async () => {
    open({ list: async () => inAcceptance, page: async () => acceptancePage() }, "0.1.0");
    expect(await screen.findByText("fonctionnalités")).toBeDefined();
    cleanup();
    shell.hasApp.mockImplementation((key) => key === "acceptance");
    open(
      {
        list: async () => inAcceptance,
        page: async () => acceptancePage(),
        acceptance: async () => ({ ...ACCEPTANCE, campaign: null }),
      },
      "0.1.0",
    );
    expect(await screen.findByText("fonctionnalités")).toBeDefined();
    cleanup();
    open(
      {
        list: async () => inAcceptance,
        page: async () => acceptancePage(),
        acceptance: async () => {
          throw new Error("down");
        },
      },
      "0.1.0",
    );
    expect(await screen.findByText("fonctionnalités")).toBeDefined();
  });

  it("leaves out the trials before she played any, and says several blocking defects", async () => {
    shell.hasApp.mockImplementation((key) => key === "acceptance");
    open(
      {
        list: async () => inAcceptance,
        page: async () => acceptancePage(),
        acceptance: async () => ({
          ...ACCEPTANCE,
          client: null,
          trials: { played: 0, total: 0 },
          returns: { blocking: 2 },
        }),
      },
      "0.1.0",
    );
    expect(await screen.findByText("2 anomalies bloquantes restent ouvertes.")).toBeDefined();
  });
});
