// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersionState } from "../src/domain/page.ts";
import type { DiffChange, VersionDiffRead, VersionPage } from "../src/operations/specs.ts";
import type { VersionsList } from "../src/ui/app/list.ts";
import { placeOf } from "../src/ui/app/routes.ts";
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

/** The boards' project (FinChangements): v0.1.0 live, v0.2.0 in framing, v0.3.0 to frame. */
const VERSIONS: { number: string; state: VersionState; current: boolean }[] = [
  { number: "0.1.0", state: "delivered", current: false },
  { number: "0.2.0", state: "framing", current: true },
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
  followed: "0.2.0",
};

function pageOf(number: string, versions = VERSIONS, more: Partial<VersionPage> = {}): VersionPage {
  const facts = versions.find((version) => version.number === number) ?? versions[0];
  return {
    version: {
      number,
      title: "",
      goal: "Elle reprend ce qui a été gardé pour plus tard, et les demandes de Marie.",
      state: facts?.state ?? "framing",
      createdAt: "2027-02-02T10:00:00Z",
    },
    versions,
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
    ...more,
  };
}

const F029: DiffChange = {
  deliverable: "functional",
  id: "F-029",
  title: "Gagner des points de fidélité",
  part: { id: "fidelite", title: "Fidélité" },
  change: "new",
  what: { unit: "criterion", changed: 3, of: 3, fields: [] },
  before: null,
  after: [
    { id: "C1", text: "Chaque rendez-vous rapporte des points.", mark: "added" },
    { id: "C2", text: "La cliente voit ses points.", mark: "added" },
    { id: "C3", text: "Dix points offrent une remise.", mark: "added" },
  ],
  requested: null,
  open: { app: "functional", path: "/feature/F-029?at=0.2.0" },
};

const F020: DiffChange = {
  deliverable: "functional",
  id: "F-020",
  title: "Recevoir un rappel par SMS la veille",
  part: { id: "rappels", title: "Rappels" },
  change: "modified",
  what: { unit: "criterion", changed: 1, of: 3, fields: [] },
  before: [
    { id: "C1", text: "Le SMS part la veille à 18 h.", mark: "same" },
    { id: "C2", text: "Le SMS rappelle l’heure et le nom du salon.", mark: "removed" },
    { id: "C3", text: "Un lien permet d’annuler jusqu’à 2 h avant.", mark: "same" },
  ],
  after: [
    { id: "C1", text: "Le SMS part la veille à 18 h.", mark: "same" },
    {
      id: "C2",
      text: "Le SMS commence par le prénom de la cliente, puis l’heure et le nom du salon.",
      mark: "added",
    },
    { id: "C3", text: "Un lien permet d’annuler jusqu’à 2 h avant.", mark: "same" },
  ],
  requested: { by: "Marie Lefèvre", at: "2027-02-08T10:00:00Z" },
  open: { app: "functional", path: "/feature/F-020?at=0.2.0" },
};

function diffOf(changes: DiffChange[], from: VersionState = "delivered"): VersionDiffRead {
  const count = (kind: DiffChange["change"]) => changes.filter((c) => c.change === kind).length;
  return {
    from: { number: "0.1.0", state: from },
    to: { number: "0.2.0", state: "framing" },
    changes,
    counts: {
      new: count("new"),
      modified: count("modified"),
      retired: count("retired"),
      deliverables: changes.length === 0 ? 0 : 1,
    },
  };
}

function open(
  path: string,
  answers: Record<string, (input: unknown) => Promise<unknown>>,
  params: Record<string, string>,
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
    version: "0.2.0",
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
  const result = await axe.run(container, {
    iframes: false,
    rules: { "color-contrast": { enabled: false } },
  });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

const rowsOf = (name: string) =>
  within(screen.getByRole("table", { name }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);

describe("the addresses of the Changes tab (KO-607)", () => {
  it("reads the tab and the element whose before/after is open", () => {
    expect(placeOf("/version/0.2.0", { version: "0.2.0" })).toEqual({
      page: "version",
      number: "0.2.0",
    });
    expect(placeOf("/version/0.2.0/changes", { version: "0.2.0" })).toEqual({
      page: "version",
      number: "0.2.0",
      tab: "changes",
    });
    expect(
      placeOf("/version/0.2.0/changes/functional/F-020", {
        version: "0.2.0",
        deliverable: "functional",
        element: "F-020",
      }),
    ).toEqual({
      page: "version",
      number: "0.2.0",
      tab: "changes",
      change: { deliverable: "functional", id: "F-020" },
    });
  });
});

describe("the tab Changements depuis v0.1.0 (board FinChangements, KO-607)", () => {
  it("says what changes, then lists each element, a row opening its before/after", async () => {
    const { call, navigate, user, view } = open(
      "/version/0.2.0/changes",
      {
        "versions.get": async () => pageOf("0.2.0"),
        "versions.diff": async () => diffOf([F029, F020]),
      },
      { version: "0.2.0" },
    );
    expect(
      await screen.findByText(
        "2 changements dans 1 livrable : 1 nouveau, 1 modifié, aucun retiré. v0.1.0 reste en ligne telle quelle.",
      ),
    ).toBeDefined();
    expect(call).toHaveBeenCalledWith("versions.diff", { projectId: "p1", to: "0.2.0" });
    const tab = screen.getByRole("tab", { name: "Changements depuis v0.1.0" });
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(rowsOf("Ce qui change de v0.1.0 à v0.2.0")).toEqual([
      "Fonctionnel › Fidélité, F-029F-029Gagner des points de fidélitéNouveau3 critèreschevron_right",
      "Fonctionnel › Rappels, F-020F-020Recevoir un rappel par SMS la veilleModifié1 critère sur 3chevron_right",
    ]);
    const trail = screen.getByRole("navigation", { name: "Fil de la version" });
    expect(trail.textContent).toContain("Changements");
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: /^Fonctionnel › Rappels, F-020/ }));
    expect(navigate).toHaveBeenCalledWith("/version/0.2.0/changes/functional/F-020");
    await user.click(screen.getByRole("tab", { name: "Contenu" }));
    expect(navigate).toHaveBeenCalledWith("/version/0.2.0");
  });

  it("says when nothing changed yet, and how the version below stays", async () => {
    open(
      "/version/0.2.0/changes",
      {
        "versions.get": async () => pageOf("0.2.0"),
        "versions.diff": async () => diffOf([], "validated"),
      },
      { version: "0.2.0" },
    );
    expect(
      await screen.findByText(
        "Rien ne change encore depuis v0.1.0. v0.1.0 reste telle qu’elle a été signée.",
      ),
    ).toBeDefined();
  });

  it("waits for the changes, then says when they could not be read and reads them again", async () => {
    let fail = true;
    const { user } = open(
      "/version/0.2.0/changes",
      {
        "versions.get": async () => pageOf("0.2.0"),
        "versions.diff": async () => {
          if (fail) throw new Error("down");
          return diffOf([F029], "framing");
        },
      },
      { version: "0.2.0" },
    );
    expect(await screen.findByText("Les changements n’ont pas pu être lus.")).toBeDefined();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByText(
        "1 changement dans 1 livrable : 1 nouveau, aucun modifié, aucun retiré. v0.1.0 n’en est pas touchée.",
      ),
    ).toBeDefined();
  });

  it("shows no tab while v0.1.0 is the project's only version", async () => {
    const alone = [{ number: "0.1.0", state: "framing" as const, current: true }];
    open(
      "/version/0.1.0",
      { "versions.get": async () => pageOf("0.1.0", alone) },
      {
        version: "0.1.0",
      },
    );
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("tab", { name: /Changements/ })).toBeNull();
  });
});

describe("the before/after of an element (board FinChangementsF020, KO-607)", () => {
  it("strikes the old criterion, shows the new one in bold, and goes back to the list", async () => {
    const { navigate, user, view } = open(
      "/version/0.2.0/changes/functional/F-020",
      {
        "versions.get": async () => pageOf("0.2.0"),
        "versions.diff": async () => diffOf([F029, F020]),
      },
      { version: "0.2.0", deliverable: "functional", element: "F-020" },
    );
    expect(
      await screen.findByRole("heading", { name: "F-020 · Recevoir un rappel par SMS la veille" }),
    ).toBeDefined();
    expect(screen.getByText("Fonctionnel › Rappels · demandée par Marie le 8 févr.")).toBeDefined();
    expect(screen.getByText("Modifié")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Dans v0.1.0 · en ligne" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Dans v0.2.0 · en cadrage" })).toBeDefined();
    const before = within(screen.getByRole("list", { name: "F-020 dans v0.1.0" }));
    const after = within(screen.getByRole("list", { name: "F-020 dans v0.2.0" }));
    const struck = before.getAllByRole("listitem")[1] as HTMLElement;
    expect(struck.textContent).toBe("Retiré : Le SMS rappelle l’heure et le nom du salon.");
    expect(struck.style.textDecoration).toBe("line-through");
    const added = after.getAllByRole("listitem")[1] as HTMLElement;
    expect(added.textContent).toBe(
      "Nouveau : Le SMS commence par le prénom de la cliente, puis l’heure et le nom du salon.",
    );
    expect(added.style.fontWeight).toBe("600");
    expect((before.getAllByRole("listitem")[0] as HTMLElement).style.textDecoration).toBe("");
    // What else the change touches joins with the Design, Quality and Tickets modules: no block yet.
    expect(screen.queryByText("Ce que ce changement touche aussi")).toBeNull();
    const trail = screen.getByRole("navigation", { name: "Fil de la version" });
    expect(trail.textContent).toContain("F-020");
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: "Revenir aux changements" }));
    expect(navigate).toHaveBeenCalledWith("/version/0.2.0/changes");
  });

  it("shows a screen whose mockup changed, before and after side by side (board FinChangementsS11, KO-810)", async () => {
    const side = (revision: number, text: string) => ({
      support: "phone" as const,
      width: 390,
      html: `<p data-k="sms">${text}</p>`,
      address: null,
      revision,
    });
    const s11: DiffChange = {
      deliverable: "design",
      id: "S-11",
      title: "SMS de rappel",
      part: { id: "P-apres", title: "Après la réservation" },
      change: "modified",
      what: { unit: "feature", changed: 0, of: 1, fields: ["mockup"] },
      before: [{ id: "F-020", text: "F-020", mark: "same" }],
      after: [{ id: "F-020", text: "F-020", mark: "same" }],
      requested: null,
      open: { app: "design", path: "/screen/S-11?at=0.2.0" },
      mockup: { before: side(2, "Rappel : rendez-vous demain"), after: side(3, "Bonjour Inès") },
    };
    const { view } = open(
      "/version/0.2.0/changes/design/S-11",
      {
        "versions.get": async () => pageOf("0.2.0"),
        "versions.diff": async () => diffOf([s11]),
      },
      { version: "0.2.0", deliverable: "design", element: "S-11" },
    );
    const sides = await screen.findByRole("region", {
      name: "La maquette de S-11, avant et après",
    });
    expect(within(sides).getByText("v0.1.0 · en ligne")).toBeDefined();
    expect(within(sides).getByText("v0.2.0 · en cadrage")).toBeDefined();
    const before = await within(sides).findByTitle("S-11 en v0.1.0, sur téléphone");
    const after = await within(sides).findByTitle("S-11 en v0.2.0, sur téléphone");
    expect(before.getAttribute("sandbox")).toBe("");
    expect(before.getAttribute("srcdoc")).toContain("Rappel : rendez-vous demain");
    expect(after.getAttribute("srcdoc")).toContain("Bonjour Inès");
    // Its mockup alone changed: no list of lines under it.
    expect(screen.queryByRole("list", { name: "S-11 dans v0.1.0" })).toBeNull();
    await a11y(view.container);
  });

  it("says a new element did not exist before, and a change gone from the version", async () => {
    open(
      "/version/0.2.0/changes/functional/F-029",
      {
        "versions.get": async () => pageOf("0.2.0"),
        "versions.diff": async () => diffOf([F029]),
      },
      { version: "0.2.0", deliverable: "functional", element: "F-029" },
    );
    expect(await screen.findByText("Elle n’existe pas dans v0.1.0.")).toBeDefined();
    cleanup();
    open(
      "/version/0.2.0/changes/functional/F-099",
      {
        "versions.get": async () => pageOf("0.2.0"),
        "versions.diff": async () => diffOf([F029]),
      },
      { version: "0.2.0", deliverable: "functional", element: "F-099" },
    );
    expect(await screen.findByText("Ce changement n’est plus dans v0.2.0.")).toBeDefined();
  });
});

/** v0.1.0 with Marie, her request on the Rappels waiting for an answer; v0.2.0 in framing above it. */
const WITH_MARIE: { number: string; state: VersionState; current: boolean }[] = [
  { number: "0.1.0", state: "with_client", current: true },
  { number: "0.2.0", state: "framing", current: false },
];
const REQUEST: VersionPage["changes"][number] = {
  id: "11111111-1111-4111-8111-111111111111",
  deliverable: "functional",
  part: "Rappels",
  item: null,
  text: "J’aimerais que le SMS commence par le prénom de la cliente.",
  at: "2027-02-08T09:00:00Z",
  author: "Marie Lefèvre",
  answer: null,
  answerWith: "functional.answerChange",
  plannedIn: null,
};

function withMarie(changes: VersionPage["changes"]): VersionPage {
  return pageOf("0.1.0", WITH_MARIE, {
    blockers: ["submitted"],
    submission: {
      at: "2027-02-07T09:30:00Z",
      by: "Awa Diallo",
      note: "",
      remindedAt: null,
      remindable: true,
    },
    progress: [{ part: "functional", validated: 4, total: 6 }],
    changes,
  });
}

describe("putting her change in a version with the answer (KO-607)", () => {
  it("offers the unsigned versions above, writes the board's answer and plans the change", async () => {
    const { call, user } = open(
      "/version/0.1.0",
      {
        "versions.get": async () => withMarie([REQUEST]),
        "functional.answerChange": async () => ({}),
      },
      { version: "0.1.0" },
    );
    await user.click(await screen.findByRole("button", { name: "Répondre" }));
    const dialog = await screen.findByRole("dialog", { name: "Répondre à Marie" });
    const plan = within(dialog).getByRole("combobox", { name: "Mettre dans" });
    expect(
      within(plan)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Ne pas le prévoir maintenant", "v0.2.0", "Une nouvelle version"]);
    await user.selectOptions(plan, "0.2.0");
    expect((within(dialog).getByRole("textbox") as HTMLTextAreaElement).value).toBe(
      "On l’ajoute à la version suivante pour ne pas retarder la mise en ligne.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Envoyer la réponse" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(call).toHaveBeenCalledWith("functional.answerChange", {
      projectId: "p1",
      id: REQUEST.id,
      text: "On l’ajoute à la version suivante pour ne pas retarder la mise en ligne.",
      planIn: { version: "0.2.0" },
    });
    expect((await screen.findByRole("status")).textContent).toBe(
      "Réponse envoyée à Marie. Le changement est prévu dans v0.2.0.",
    );
  });

  it("opens a new version first when the change goes into one", async () => {
    const { call, user } = open(
      "/version/0.1.0",
      {
        "versions.get": async () => withMarie([REQUEST]),
        "versions.create": async () => ({ number: "0.3.0" }),
        "functional.answerChange": async () => ({}),
      },
      { version: "0.1.0" },
    );
    await user.click(await screen.findByRole("button", { name: "Répondre" }));
    const dialog = await screen.findByRole("dialog");
    await user.selectOptions(within(dialog).getByRole("combobox"), "new");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer la réponse" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(call).toHaveBeenCalledWith("versions.create", { projectId: "p1" });
    expect(call).toHaveBeenCalledWith(
      "functional.answerChange",
      expect.objectContaining({ planIn: { version: "0.3.0" } }),
    );
  });

  it("says who put an answered change in which version, with Voir v0.2.0", async () => {
    const { navigate, user } = open(
      "/version/0.1.0",
      {
        "versions.get": async () =>
          withMarie([
            {
              ...REQUEST,
              answer: { text: "Bonne idée.", at: "2027-02-08T11:20:00Z", by: "Awa Diallo" },
              answerWith: null,
              plannedIn: "0.2.0",
            },
          ]),
      },
      { version: "0.1.0" },
    );
    const lines = await screen.findByRole("list", { name: "Les changements demandés par Marie" });
    expect(within(lines).getByRole("listitem").textContent).toBe(
      `forumChangement demandé sur Rappels : « ${REQUEST.text} » Awa l’a mis dans v0.2.0.Voir v0.2.0`,
    );
    await user.click(within(lines).getByRole("button", { name: "Voir v0.2.0" }));
    expect(navigate).toHaveBeenCalledWith("/version/0.2.0");
  });
});

/** `rendez_vous`, frozen in v0.1.0, with a field added for v0.2.0 (KO-1306), as `data.diff` gives it. */
const SAME = (id: string, text: string) => ({ id, text, mark: "same" as const });
const RENDEZ_VOUS: DiffChange = {
  deliverable: "data",
  id: "rendez_vous",
  title: "Rendez-vous",
  part: { id: "reservations", title: "Réservations" },
  change: "modified",
  what: { unit: "line", changed: 1, of: 6, fields: ["content"] },
  before: [
    SAME("data.sheet.domain", "Domaine : Réservations"),
    SAME("data.sheet.role", "Rôle : Un rendez-vous pris par une cliente"),
    SAME("id", "id · uuid · Oui · Clé"),
    SAME("statut", "statut · texte · Oui · confirmé, annulé, honoré, absent"),
    SAME("cree_le", "cree_le · date et heure · Oui"),
  ],
  after: [
    SAME("data.sheet.domain", "Domaine : Réservations"),
    SAME("data.sheet.role", "Rôle : Un rendez-vous pris par une cliente"),
    SAME("id", "id · uuid · Oui · Clé"),
    SAME("statut", "statut · texte · Oui · confirmé, annulé, honoré, absent"),
    SAME("cree_le", "cree_le · date et heure · Oui"),
    { id: "note_interne", text: "note_interne · texte · Non", mark: "added" },
  ],
  requested: null,
  open: { app: "data", path: "/tables/reservations/rendez_vous" },
};

describe("a Data table in the Changes tab (KO-1306)", () => {
  it("lists rendez_vous modified beside the features, with the lines that change", async () => {
    const { navigate, user, view } = open(
      "/version/0.2.0/changes",
      {
        "versions.get": async () => pageOf("0.2.0"),
        "versions.diff": async () => ({
          ...diffOf([F020, RENDEZ_VOUS]),
          counts: { new: 0, modified: 2, retired: 0, deliverables: 2 },
        }),
      },
      { version: "0.2.0" },
    );
    expect(
      await screen.findByText(
        "2 changements dans 2 livrables : aucun nouveau, 2 modifiés, aucun retiré. v0.1.0 reste en ligne telle quelle.",
      ),
    ).toBeDefined();
    expect(rowsOf("Ce qui change de v0.1.0 à v0.2.0")).toEqual([
      "Fonctionnel › Rappels, F-020F-020Recevoir un rappel par SMS la veilleModifié1 critère sur 3chevron_right",
      "Données › Réservations, rendez_vousrendez_vousRendez-vousModifié1 ligne sur 6chevron_right",
    ]);
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: /^Données › Réservations, rendez_vous/ }));
    expect(navigate).toHaveBeenCalledWith("/version/0.2.0/changes/data/rendez_vous");
  });

  it("shows the table's sheet lines before and after, the field added in bold", async () => {
    const { view } = open(
      "/version/0.2.0/changes/data/rendez_vous",
      {
        "versions.get": async () => pageOf("0.2.0"),
        "versions.diff": async () => diffOf([RENDEZ_VOUS]),
      },
      { version: "0.2.0", deliverable: "data", element: "rendez_vous" },
    );
    expect(await screen.findByRole("heading", { name: "rendez_vous · Rendez-vous" })).toBeDefined();
    expect(screen.getByText("Données › Réservations")).toBeDefined();
    const before = within(screen.getByRole("list", { name: "rendez_vous dans v0.1.0" }));
    const after = within(screen.getByRole("list", { name: "rendez_vous dans v0.2.0" }));
    expect(before.getAllByRole("listitem").map((line) => line.textContent)).toEqual([
      "Domaine : Réservations",
      "Rôle : Un rendez-vous pris par une cliente",
      "id · uuid · Oui · Clé",
      "statut · texte · Oui · confirmé, annulé, honoré, absent",
      "cree_le · date et heure · Oui",
    ]);
    const added = after.getAllByRole("listitem").at(-1) as HTMLElement;
    expect(added.textContent).toBe("Nouveau : note_interne · texte · Non");
    expect(added.style.fontWeight).toBe("600");
    await a11y(view.container);
  });
});
