// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersionsList } from "../src/ui/app/list.ts";
import VersionsScreen from "../src/ui/app/versions-screen.tsx";

// The host is the app's: the window reads it with `useModuleHost`, which the test answers with its own.
let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn() };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => cleanup());

type Line = VersionsList["versions"][number];

const line = (number: string, state: Line["state"], content: Line["content"]): Line => ({
  id: `id-${number}`,
  number,
  title: "",
  goal: "",
  state,
  current: number === "0.1.0",
  createdAt: "2027-02-01T10:00:00Z",
  content,
});

/** v0.1.0 framed and with Marie, v0.2.0 with two elements planned, one idea without a version (KO-601). */
function listOf(overrides: Partial<VersionsList> = {}): VersionsList {
  return {
    versions: [
      line("0.1.0", "with_client", { planned: 28, features: 28, deliverables: 6 }),
      line("0.2.0", "framing", { planned: 2, features: 30, deliverables: 0 }),
    ],
    later: 1,
    proposed: "0.3.0",
    client: "Marie",
    canManage: true,
    followed: "0.1.0",
    ...overrides,
  };
}

function open(
  path: string,
  read: () => Promise<VersionsList>,
  answers: Record<string, (input: unknown) => Promise<unknown>> = {},
) {
  const call = vi.fn((operation: string, input: unknown) =>
    operation === "versions.list"
      ? read()
      : (answers[operation]?.(input) ?? Promise.reject(new Error("not answered"))),
  );
  const changed = vi.fn();
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    call,
    can: () => true,
    changed,
    onChanged: () => () => undefined,
    // The API's refusals carry a catalog key; the host turns it into the person's words.
    proposalErrorText: (error: unknown) =>
      error instanceof Error && error.message === "kit.error.versionTooLow"
        ? "v0.0.1 est avant la dernière version signée."
        : undefined,
  } as unknown as ModuleHost;
  const params: Record<string, string> = path.startsWith("/version/")
    ? { version: path.slice("/version/".length) }
    : {};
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

const rowsOf = () =>
  within(screen.getByRole("table", { name: "Les versions du projet" }))
    .getAllByRole("row")
    .slice(1);

describe("Toutes les versions (board FinParToutes, KO-601)", () => {
  it("lists v0.1.0 and v0.2.0, then Plus tard, with what each holds", async () => {
    const { view } = open("/all", async () => listOf());
    expect(screen.getByText("Chargement des versions…")).toBeDefined();
    await screen.findByRole("heading", { level: 1, name: "Toutes les versions" });
    expect(
      screen.getByText(
        "Chaque version avance à son rythme. On peut cadrer v0.2.0 avant d’avoir fini v0.1.0.",
      ),
    ).toBeDefined();
    expect(rowsOf().map((row) => row.textContent)).toEqual([
      "v0.1.028 fonctionnalités · 6 livrableschez Marieà prévoirchevron_right",
      "v0.2.02 éléments prévusen cadrageà prévoirchevron_right",
      "Plus tard1 idée sans versionchevron_right",
    ]);
    expect(screen.getByText("1–3 sur 3")).toBeDefined();
    for (const title of ["Prévu pour", "Figer, signer", "Après la signature"]) {
      expect(screen.getByRole("heading", { level: 2, name: title })).toBeDefined();
    }
    await a11y(view.container);
  });

  it("opens a version's page or Plus tard from its row", async () => {
    const { user, navigate } = open("/all", async () => listOf());
    await screen.findByRole("heading", { level: 1, name: "Toutes les versions" });
    const table = screen.getByRole("table", { name: "Les versions du projet" });
    await user.click(within(table).getByRole("button", { name: /^v0\.2\.0/ }));
    await user.click(within(table).getByRole("button", { name: /^Plus tard/ }));
    expect(navigate.mock.calls.map(([path]) => path)).toEqual(["/version/0.2.0", "/later"]);
  });

  it("lists the versions in the sidebar with their states, then Plus tard and its ideas", async () => {
    const { user, navigate } = open("/all", async () =>
      listOf({
        versions: [
          ...listOf().versions,
          line("0.3.0", "ideas", { planned: 1, features: 31, deliverables: 0 }),
        ],
        later: 3,
      }),
    );
    const sidebar = await screen.findByRole("list", { name: "Versions" });
    expect(
      within(sidebar)
        .getAllByRole("button")
        .map((entry) => entry.textContent),
    ).toEqual(["v0.1.0chez Marie", "v0.2.0en cadrage", "v0.3.0à cadrer", "Plus tard3 idées"]);
    await user.click(within(sidebar).getByRole("button", { name: /^v0\.3\.0/ }));
    await user.click(within(sidebar).getByRole("button", { name: /^Plus tard/ }));
    expect(navigate.mock.calls.map(([path]) => path)).toEqual(["/version/0.3.0", "/later"]);
  });

  it("with one version only, proposes framing the next one and lists Plus tard", async () => {
    open("/all", async () =>
      listOf({
        versions: [line("0.1.0", "framing", { planned: 4, features: 4, deliverables: 0 })],
        later: 0,
        proposed: "0.2.0",
        client: null,
      }),
    );
    await screen.findByRole("heading", { level: 1, name: "Toutes les versions" });
    expect(screen.getByText(/On peut cadrer v0\.2\.0 avant d’avoir fini v0\.1\.0\./)).toBeDefined();
    expect(rowsOf().map((row) => row.textContent)).toEqual([
      "v0.1.04 éléments prévusen cadrageà prévoirchevron_right",
      "Plus tardaucune idée sans versionchevron_right",
    ]);
  });

  it("says when the versions could not be read, and reads them again", async () => {
    let fail = true;
    const { user } = open("/all", () =>
      fail ? Promise.reject(new Error("down")) : Promise.resolve(listOf()),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Les versions n’ont pas pu être chargées.");
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Réessayer" }));
    await screen.findByRole("heading", { level: 1, name: "Toutes les versions" });
  });

  it("does not offer Nouvelle version to a Developer (no versions.manage)", async () => {
    open("/all", async () => listOf({ canManage: false }));
    await screen.findByRole("heading", { level: 1, name: "Toutes les versions" });
    expect(screen.queryByRole("button", { name: "Nouvelle version" })).toBeNull();
  });
});

describe("Nouvelle version (board FinParNouvelle, KO-601)", () => {
  async function dialogOf(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: "Nouvelle version" }));
    return screen.findByRole("dialog", { name: "Nouvelle version" });
  }

  it("proposes v0.3.0, the minor after the highest version", async () => {
    const { user, view } = open("/all", async () => listOf());
    const dialog = await dialogOf(user);
    expect(
      within(dialog).getByText("Elle s’ouvre à côté des autres, sans rien arrêter"),
    ).toBeDefined();
    const number = within(dialog).getByRole("textbox", { name: "Numéro" }) as HTMLInputElement;
    expect(number.value).toBe("v0.3.0");
    expect(
      within(dialog).getByText("Proposé par Koklo : la suite de la dernière version ouverte."),
    ).toBeDefined();
    const goal = within(dialog).getByRole("textbox", { name: /^En une phrase/ });
    expect(goal.getAttribute("placeholder")).toBe("Ce que cette version doit apporter");
    expect(
      within(dialog).getByText(/Elle sera soumise à Marie quand vous le déciderez\./),
    ).toBeDefined();
    await a11y(view.container);
  });

  it("refuses v0.2.0 again with the message under the field, and a number that is not one", async () => {
    const create = vi.fn(async () => ({}));
    const { user } = open("/all", async () => listOf(), { "versions.create": create });
    const dialog = await dialogOf(user);
    const number = within(dialog).getByRole("textbox", { name: "Numéro" });
    await user.clear(number);
    await user.type(number, "v0.2.0");
    const said = within(dialog).getByRole("alert");
    expect(said.textContent).toBe("v0.2.0 existe déjà : choisissez un autre numéro.");
    expect(number.getAttribute("aria-invalid")).toBe("true");
    expect(number.getAttribute("aria-describedby")).toContain(said.id);
    await user.click(within(dialog).getByRole("button", { name: "Créer la version" }));
    await user.clear(number);
    await user.type(number, "0.3");
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "Un numéro comme v0.4.0 : trois nombres séparés par des points.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Créer la version" }));
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Nouvelle version" })).toBeDefined();
  });

  it("opens Nouvelle version at once from the badge's menu (KO-603)", async () => {
    open("/all?new=1", async () => listOf());
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle version" });
    expect(within(dialog).getByRole("button", { name: "Créer la version" })).toBeDefined();
  });

  it("creates the version, then opens its page and tells the other windows", async () => {
    let done: (value: unknown) => void = () => undefined;
    const create = vi.fn(
      () =>
        new Promise((resolve) => {
          done = resolve;
        }),
    );
    const { user, navigate, changed } = open("/all", async () => listOf(), {
      "versions.create": create,
    });
    const dialog = await dialogOf(user);
    await user.type(
      within(dialog).getByRole("textbox", { name: /^En une phrase/ }),
      "Payer en ligne",
    );
    await user.click(within(dialog).getByRole("button", { name: "Créer la version" }));
    expect(create).toHaveBeenCalledWith({
      projectId: "p1",
      number: "0.3.0",
      goal: "Payer en ligne",
    });
    // While it is created, the button says so and nothing is sent twice.
    const busy = within(dialog).getByRole("button", { name: "Création en cours…" });
    expect(busy.getAttribute("aria-busy")).toBe("true");
    done({ ...listOf().versions[1], id: "id-0.3.0", number: "0.3.0", state: "ideas" });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/version/0.3.0"));
    expect(changed).toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Nouvelle version" })).toBeNull();
  });

  it("says the API's refusal under the field and keeps what was typed", async () => {
    const { user } = open("/all", async () => listOf(), {
      "versions.create": () => Promise.reject(new Error("kit.error.versionTooLow")),
    });
    const dialog = await dialogOf(user);
    const number = within(dialog).getByRole("textbox", { name: "Numéro" }) as HTMLInputElement;
    await user.clear(number);
    await user.type(number, "v0.0.1");
    await user.click(within(dialog).getByRole("button", { name: "Créer la version" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "v0.0.1 est avant la dernière version signée.",
    );
    expect(number.value).toBe("v0.0.1");
  });

  it("writes the proposal again when it is closed", async () => {
    const { user } = open("/all", async () => listOf());
    let dialog = await dialogOf(user);
    const number = within(dialog).getByRole("textbox", { name: "Numéro" });
    await user.clear(number);
    await user.type(number, "v1.0.0");
    await user.click(within(dialog).getByRole("button", { name: "Annuler" }));
    dialog = await dialogOf(user);
    expect(
      (within(dialog).getByRole("textbox", { name: "Numéro" }) as HTMLInputElement).value,
    ).toBe("v0.3.0");
  });
});

describe("the other pages of the window (KO-601)", () => {
  it("opens any version's page by its number, its line current in the sidebar", async () => {
    const { call } = open("/version/0.2.0", async () => listOf(), {
      "versions.get": () => new Promise(() => undefined),
    });
    const sidebar = await screen.findByRole("list", { name: "Versions" });
    await waitFor(() =>
      expect(
        within(sidebar)
          .getByRole("button", { name: /^v0\.2\.0/ })
          .getAttribute("aria-current"),
      ).toBe("page"),
    );
    expect(call).toHaveBeenCalledWith("versions.get", { projectId: "p1", version: "0.2.0" });
    expect(screen.getByText("Chargement de la version…")).toBeDefined();
  });

  it("marks the current version at the window's start page", async () => {
    open("/", async () => listOf(), { "versions.get": () => new Promise(() => undefined) });
    const sidebar = await screen.findByRole("list", { name: "Versions" });
    await waitFor(() =>
      expect(
        within(sidebar)
          .getByRole("button", { name: /^v0\.1\.0/ })
          .getAttribute("aria-current"),
      ).toBe("page"),
    );
  });

  it("shows Plus tard with its chip and, when nothing waits there, says so", async () => {
    const { view } = open("/later", async () => listOf({ later: 0 }), {
      "versions.elements": async () => ({ version: null, elements: [] }),
    });
    await screen.findByRole("heading", { level: 1, name: "Plus tard" });
    expect(screen.getByText("sans version")).toBeDefined();
    expect(await screen.findByText("Rien n’attend sans version pour l’instant.")).toBeDefined();
    const sidebar = screen.getByRole("list", { name: "Versions" });
    expect(
      within(sidebar)
        .getByRole("button", { name: /^Plus tard/ })
        .getAttribute("aria-current"),
    ).toBe("page");
    await a11y(view.container);
  });
});
