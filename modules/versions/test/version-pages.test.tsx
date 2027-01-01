// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  besideCurrent,
  compareNumbers,
  hasChangesTab,
  placeAmong,
  type VersionState,
} from "../src/domain/page.ts";
import type { VersionElement, VersionPage } from "../src/operations/specs.ts";
import type { VersionsList } from "../src/ui/app/list.ts";
import VersionsScreen from "../src/ui/app/versions-screen.tsx";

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
});

/** The boards' project: v0.1.0 being built (the current one), v0.2.0 in framing, v0.3.0 to frame. */
const VERSIONS: { number: string; state: VersionState; current: boolean }[] = [
  { number: "0.1.0", state: "construction", current: true },
  { number: "0.2.0", state: "framing", current: false },
  { number: "0.3.0", state: "ideas", current: false },
];

const list: VersionsList = {
  versions: VERSIONS.map((version) => ({
    ...version,
    id: `id-${version.number}`,
    title: "",
    goal: "",
    createdAt: "2027-02-01T10:00:00Z",
    content: { planned: 1, features: 1, deliverables: 0 },
  })),
  later: 1,
  proposed: "0.4.0",
  client: "Marie",
  canManage: true,
  followed: "0.1.0",
};

function pageOf(number: string, overrides: Partial<VersionPage["version"]> = {}): VersionPage {
  const facts = VERSIONS.find((version) => version.number === number) ?? VERSIONS[0];
  return {
    version: {
      number,
      title: "",
      goal: "",
      state: facts?.state ?? "framing",
      createdAt: "2027-02-20T10:00:00Z",
      ...overrides,
    },
    versions: VERSIONS,
    steps: [],
    framing: { frozen: 0, total: 6, frozenAt: null },
    contents: [],
    receives: [],
    blockers: ["notFrozen"],
    toReview: 0,
    client: { name: "Marie Lefèvre", firstName: "Marie", company: "Salon Lumière" },
    submission: null,
    progress: [],
    changes: [],
    canManage: true,
    project: { name: "Portail de réservation", ideaPublishedAt: "2027-02-02T10:00:00Z" },
    signature: null,
    handTag: null,
  };
}

const F031: VersionElement = {
  deliverable: "functional",
  id: "F-031",
  title: "Payer en plusieurs fois",
  change: "new",
  origin: { kind: "noted", by: "Awa", at: "2027-02-20T10:00:00Z" },
  state: "toFrame",
  open: { app: "functional", path: "/feature/F-031" },
};

function open(
  path: string,
  answers: Record<string, (input: unknown) => Promise<unknown>>,
  params: Record<string, string> = {},
  followed?: string,
) {
  const call = vi.fn((operation: string, input: unknown) =>
    operation === "versions.list"
      ? Promise.resolve(list)
      : (answers[operation]?.(input) ?? Promise.reject(new Error("not answered"))),
  );
  const changed = vi.fn();
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    ...(followed ? { version: followed } : {}),
    call,
    can: () => true,
    changed,
    onChanged: () => () => undefined,
    proposalErrorText: () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <VersionsScreen appKey="versions" path={path} params={params} navigate={navigate} />
    </FormatProvider>,
  );
  return { call, changed, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

const rowsOf = (name: string) =>
  within(screen.getByRole("table", { name }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);

describe("a version beside the current one (boards FinParV3, FinVersionsSuivante, KO-602)", () => {
  it("lists F-031 Nouvelle, À cadrer in v0.3.0, with when it opened, the card and no tabs yet", async () => {
    const { call, view } = open(
      "/version/0.3.0",
      {
        "versions.get": async () => pageOf("0.3.0"),
        "versions.elements": async () => ({ version: "0.3.0", elements: [F031] }),
      },
      { version: "0.3.0" },
    );
    await screen.findByRole("heading", { level: 1, name: "v0.3.0" });
    const title = screen.getByRole("heading", { level: 1, name: "v0.3.0" });
    expect(title.parentElement?.textContent).toBe("v0.3.0à cadrer");
    expect(
      screen.getByText(
        "Ouverte le 20 février, en même temps que v0.1.0 et v0.2.0. Elle part de ce que contiendra v0.2.0.",
      ),
    ).toBeDefined();
    expect(
      screen.getByRole("heading", { level: 2, name: "Elle avance à côté de v0.1.0" }),
    ).toBeDefined();
    expect(
      screen.getByText(
        "Cadrez ses éléments quand vous voulez. Elle sera soumise à Marie à part, quand vous le déciderez.",
      ),
    ).toBeDefined();
    await screen.findByRole("table", { name: "Les éléments prévus pour v0.3.0" });
    expect(rowsOf("Les éléments prévus pour v0.3.0")).toEqual([
      "F-031Payer en plusieurs foisNouvelleNotée par Awa le 20 févr.À cadrerchevron_right",
    ]);
    expect(screen.getByText("1–1 sur 1")).toBeDefined();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(call).toHaveBeenCalledWith("versions.elements", { projectId: "p1", version: "0.3.0" });
    await a11y(view.container);
  });

  it("opens the feature's sheet in the Functional app from its row", async () => {
    const { user } = open(
      "/version/0.3.0",
      {
        "versions.get": async () => pageOf("0.3.0"),
        "versions.elements": async () => ({ version: "0.3.0", elements: [F031] }),
      },
      { version: "0.3.0" },
    );
    const table = await screen.findByRole("table", { name: "Les éléments prévus pour v0.3.0" });
    await user.click(within(table).getByRole("button", { name: /^F-031/ }));
    expect(shell.openApp).toHaveBeenCalledWith("functional", "/feature/F-031");
  });

  it("shows the tabs for v0.2.0 in framing, its goal taking the line, a modified row too", async () => {
    const { user, navigate } = open(
      "/version/0.2.0",
      {
        "versions.get": async () =>
          pageOf("0.2.0", {
            createdAt: "2027-02-02T10:00:00Z",
            goal: "Elle reprend ce qui a été gardé pour plus tard, et les demandes de Marie.",
          }),
        "versions.elements": async () => ({
          version: "0.2.0",
          elements: [
            {
              ...F031,
              id: "F-029",
              title: "Gagner des points de fidélité",
              origin: { kind: "idea", page: "perimetre", kept: true },
            },
            {
              ...F031,
              id: "F-020",
              title: "Le SMS commence par le prénom",
              change: "modified",
              origin: { kind: "requested", by: "Marie", at: "2027-02-08T10:00:00Z" },
            },
          ],
        }),
      },
      { version: "0.2.0" },
    );
    await screen.findByRole("heading", { level: 1, name: "v0.2.0" });
    expect(
      screen.getByText(
        "Ouverte le 2 février, pendant le cadrage de v0.1.0. Elle reprend ce qui a été gardé pour plus tard, et les demandes de Marie.",
      ),
    ).toBeDefined();
    const tabs = screen.getByRole("tablist", { name: "Vues de v0.2.0" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Contenu", "Changements depuis v0.1.0"]);
    await screen.findByRole("table", { name: "Les éléments prévus pour v0.2.0" });
    expect(rowsOf("Les éléments prévus pour v0.2.0")).toEqual([
      "F-029Gagner des points de fidélitéNouvelleGardée pour plus tard dans l’idéeÀ cadrerchevron_right",
      "F-020Le SMS commence par le prénomModifiéeDemandée par Marie le 8 févr.À cadrerchevron_right",
    ]);
    // The second tab has its address (KO-607).
    await user.click(within(tabs).getByRole("tab", { name: "Changements depuis v0.1.0" }));
    expect(navigate).toHaveBeenCalledWith("/version/0.2.0/changes");
  });

  it("says when nothing is planned for the version yet", async () => {
    open(
      "/version/0.3.0",
      {
        "versions.get": async () => pageOf("0.3.0"),
        "versions.elements": async () => ({ version: "0.3.0", elements: [] }),
      },
      { version: "0.3.0" },
    );
    expect(
      await screen.findByText("Aucun élément n’est prévu pour v0.3.0 pour l’instant."),
    ).toBeDefined();
    expect(
      screen.getByText(
        "Pour ajouter un élément, ouvrez sa fiche et choisissez la version dans « Prévu pour ». Koklo peut aussi le faire quand vous lui demandez.",
      ),
    ).toBeDefined();
  });

  it("waits for the elements, then says when they could not be read and reads them again", async () => {
    let fail = true;
    const { user } = open(
      "/version/0.3.0",
      {
        "versions.get": async () => pageOf("0.3.0"),
        "versions.elements": () =>
          fail
            ? Promise.reject(new Error("down"))
            : Promise.resolve({ version: "0.3.0", elements: [F031] }),
      },
      { version: "0.3.0" },
    );
    await screen.findByRole("heading", { level: 1, name: "v0.3.0" });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Les éléments n’ont pas pu être chargés.");
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("Payer en plusieurs fois")).toBeDefined();
  });

  it("asks the desktop to follow the version, and says it", async () => {
    const { call, changed, user } = open(
      "/version/0.3.0",
      {
        "versions.get": async () => pageOf("0.3.0"),
        "versions.elements": async () => ({ version: "0.3.0", elements: [] }),
        "versions.follow": async () => ({ version: "0.3.0" }),
      },
      { version: "0.3.0" },
    );
    await user.click(await screen.findByRole("button", { name: "Suivre v0.3.0 sur le bureau" }));
    expect(call).toHaveBeenCalledWith("versions.follow", { projectId: "p1", version: "0.3.0" });
    expect((await screen.findByRole("status")).textContent).toBe(
      "Le bureau suit maintenant v0.3.0.",
    );
    expect(changed).toHaveBeenCalled();
  });

  it("says the desktop follows it already, in place of the button (KO-603)", async () => {
    open(
      "/version/0.3.0",
      {
        "versions.get": async () => pageOf("0.3.0"),
        "versions.elements": async () => ({ version: "0.3.0", elements: [] }),
      },
      { version: "0.3.0" },
      "0.3.0",
    );
    expect(await screen.findByText("Le bureau suit v0.3.0.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Suivre v0.3.0 sur le bureau" })).toBeNull();
  });

  it("opens at / on the version the desktop follows (KO-603)", async () => {
    const { call } = open(
      "/",
      {
        "versions.get": async () => pageOf("0.3.0"),
        "versions.elements": async () => ({ version: "0.3.0", elements: [] }),
      },
      {},
      "0.3.0",
    );
    await screen.findByRole("heading", { level: 1, name: "v0.3.0" });
    expect(call).toHaveBeenCalledWith("versions.get", { projectId: "p1", version: "0.3.0" });
  });

  it("says when the desktop could not follow it", async () => {
    const { user } = open(
      "/version/0.3.0",
      {
        "versions.get": async () => pageOf("0.3.0"),
        "versions.elements": async () => ({ version: "0.3.0", elements: [] }),
      },
      { version: "0.3.0" },
    );
    await user.click(await screen.findByRole("button", { name: "Suivre v0.3.0 sur le bureau" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Le bureau n’a pas pu suivre v0.3.0. Réessayez.",
    );
  });
});

describe("the current version's page keeps its steps and gets the tabs (KO-602)", () => {
  it("shows the tabs on v0.2.0 when it is the current one, above its steps", async () => {
    const versions = [
      { number: "0.1.0", state: "validated" as const, current: false },
      { number: "0.2.0", state: "framing" as const, current: true },
    ];
    open("/", {
      "versions.get": async () => ({ ...pageOf("0.2.0"), versions }),
    });
    await screen.findByRole("heading", { level: 1, name: "Version 0.2.0" });
    const tabs = screen.getByRole("tablist");
    expect(within(tabs).getByRole("tab", { name: "Changements depuis v0.1.0" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: /Elle avance à côté/ })).toBeNull();
    expect(screen.getByRole("list", { name: "Étapes de v0.2.0" })).toBeDefined();
  });

  it("keeps a signed version on its own page, without the card of a version beside", async () => {
    open(
      "/version/0.1.0",
      { "versions.get": async () => ({ ...pageOf("0.1.0"), blockers: ["submitted"] }) },
      { version: "0.1.0" },
    );
    await screen.findByRole("heading", { level: 1, name: "Version 0.1.0" });
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("heading", { name: /Elle avance à côté/ })).toBeNull();
  });
});

describe("Plus tard (board FinParPlusTard, KO-602)", () => {
  it("lists F-032 without a version, an idea of Marie's, and the sidebar says 1 idée", async () => {
    const { call, view } = open("/later", {
      "versions.elements": async () => ({
        version: null,
        elements: [
          {
            ...F031,
            id: "F-032",
            title: "Offrir une carte cadeau",
            origin: { kind: "client", by: "Marie", at: "2027-02-12T10:00:00Z" },
            state: "unplanned",
            open: { app: "functional", path: "/feature/F-032" },
          },
        ],
      }),
    });
    await screen.findByRole("heading", { level: 1, name: "Plus tard" });
    await screen.findByRole("table", { name: "Les éléments sans version" });
    expect(rowsOf("Les éléments sans version")).toEqual([
      "F-032Offrir une carte cadeauNouvelleIdée de Marie, le 12 févr.Sans versionchevron_right",
    ]);
    expect(call).toHaveBeenCalledWith("versions.elements", { projectId: "p1", version: null });
    const sidebar = screen.getByRole("list", { name: "Versions" });
    expect(within(sidebar).getByRole("button", { name: /^Plus tard/ }).textContent).toContain(
      "1 idée",
    );
    await a11y(view.container);
  });
});

describe("where a version stands among the others (KO-602)", () => {
  it("compares numbers as numbers, and finds the lower ones, the one below and the current one", () => {
    expect(compareNumbers("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareNumbers("1.0.0", "1.0.0")).toBe(0);
    expect(placeAmong("0.3.0", VERSIONS)).toMatchObject({
      lower: ["0.1.0", "0.2.0"],
      below: { number: "0.2.0" },
      current: { number: "0.1.0" },
    });
    expect(placeAmong("0.1.0", VERSIONS)).toMatchObject({ lower: [], below: null });
  });

  it("puts any unsigned version that is not the current one beside it, and shows its tabs once framed", () => {
    expect(besideCurrent({ number: "0.2.0", state: "framing", current: false })).toBe(true);
    expect(besideCurrent({ number: "0.1.0", state: "framing", current: true })).toBe(false);
    expect(besideCurrent({ number: "0.1.0", state: "construction", current: false })).toBe(false);
    expect(hasChangesTab("framing", { number: "0.1.0" })).toBe(true);
    expect(hasChangesTab("ideas", { number: "0.1.0" })).toBe(false);
    expect(hasChangesTab("framing", null)).toBe(false);
  });
});

describe("a version's elements with Data's tables (KO-1306)", () => {
  it("lists a table beside the features, says Élément and Données, and opens it in the Data app", async () => {
    const table = {
      ...F031,
      deliverable: "data" as const,
      id: "rendez_vous",
      title: "Rendez-vous",
      open: { app: "data", path: "/tables/reservations/rendez_vous" },
    };
    const { user, view } = open(
      "/version/0.3.0",
      {
        "versions.get": async () => pageOf("0.3.0"),
        "versions.elements": async () => ({ version: "0.3.0", elements: [F031, table] }),
      },
      { version: "0.3.0" },
    );
    const list = await screen.findByRole("table", { name: "Les éléments prévus pour v0.3.0" });
    expect(within(list).getAllByRole("columnheader")[1]?.textContent).toBe("Élément");
    expect(rowsOf("Les éléments prévus pour v0.3.0")).toEqual([
      "F-031Payer en plusieurs foisNouvelleNotée par Awa le 20 févr.À cadrerchevron_right",
      "rendez_vousRendez-vous · DonnéesNouvelleNotée par Awa le 20 févr.À cadrerchevron_right",
    ]);
    await a11y(view.container);
    await user.click(within(list).getByRole("button", { name: /^rendez_vous/ }));
    expect(shell.openApp).toHaveBeenCalledWith("data", "/tables/reservations/rendez_vous");
  });
});
