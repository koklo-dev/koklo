import type { DeliverableItemsPage } from "@koklo/kit";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type ModuleHost, ModuleHostProvider } from "../module-host.tsx";
import { deliverablePath, readDeliverableAddress } from "./address.ts";
import { DeliverableWindow } from "./deliverable-window.tsx";
import { useDeliverableTranslate } from "./use-translate.ts";
import {
  type DeliverableItemPageProps,
  type DeliverableKindProps,
  defineDeliverableView,
  deliverableTranslate,
} from "./view.ts";

const openApp = vi.fn();
const openPanel = vi.fn();
vi.mock("../shell-context.tsx", () => ({
  useShell: () => ({ openApp, openPanel, hasApp: (key: string) => key === "review" }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const PROJECT = "11111111-2222-4333-8444-555555555555";

/** The module's words, as a module's bound catalog gives them. */
const words: Record<string, string> = {
  "data.app.title": "Données",
  "data.section.diagram": "Diagramme",
  "data.section.diagram.lead": "6 tables en 4 domaines.",
  "data.section.tables": "Tables",
  "data.section.tables.lead": "Les tables, rangées par domaine.",
  "data.section.samples": "Jeux d’exemple",
  "data.column.table": "Table",
  "data.column.role": "Rôle",
  "data.column.fields": "Champs",
  "data.column.sample": "Jeu",
  "data.sheet.role": "Rôle",
  "data.sheet.fields": "Champs",
  "data.field.name": "Champ",
  "data.field.type": "Type",
  "data.table.new": "Nouvelle table",
  "data.type.text": "texte",
};
const t = deliverableTranslate({
  ...Object.fromEntries(Object.entries(words).map(([key, text]) => [key, () => text])),
  "data.diagram.count": ({ count }: { count: number }) => `${count} tables`,
  "data.section.samples.lead": ({ items }: { items: number }) => `${items} jeux.`,
  "data.cell.count": ({ count }: { count: number }) => `${count} tables liées`,
});

const view = defineDeliverableView({
  module: "data",
  deliverable: "data",
  title: "data.app.title",
  sections: [
    {
      id: "diagram",
      icon: "schema",
      title: "data.section.diagram",
      lead: "data.section.diagram.lead",
    },
    {
      id: "tables",
      icon: "table_chart",
      title: "data.section.tables",
      lead: "data.section.tables.lead",
      tableTitle: "data.sheet.fields",
      create: "data.table.new",
      editable: true,
      columns: [
        { label: "data.column.table", value: "id", kind: "mono", width: "180px" },
        { label: "data.column.role", value: "summary" },
        { label: "data.column.fields", value: 0, width: "100px" },
      ],
    },
    {
      id: "samples",
      icon: "dataset",
      title: "data.section.samples",
      lead: "data.section.samples.lead",
      columns: [
        { label: "data.column.sample", value: "title", kind: "name" },
        { label: "data.column.fields", value: 1, count: "data.cell.count" },
      ],
    },
  ],
});

interface Item {
  id: string;
  section: string;
  group: string | null;
  title: string;
  summary: string;
  fields: number;
}

const FILE = "id: rendez_vous\ntitle: Rendez-vous\nrole: Un rendez-vous pris par une cliente\n";

/** Nine tables in Réservations, one in Clientes, two sample sets: a Data deliverable frozen in 0.1.0. */
function seeded(): Item[] {
  return [
    {
      id: "rendez_vous",
      section: "tables",
      group: "reservations",
      title: "Rendez-vous",
      summary: "Un rendez-vous pris par une cliente",
      fields: 8,
    },
    ...Array.from({ length: 8 }, (_, index) => ({
      id: `table_${index + 1}`,
      section: "tables",
      group: "reservations",
      title: `Table ${index + 1}`,
      summary: "",
      fields: 2,
    })),
    {
      id: "clientes",
      section: "tables",
      group: "clientes",
      title: "Clientes",
      summary: "Une cliente du salon",
      fields: 6,
    },
    { id: "demo", section: "samples", group: null, title: "Salon de démo", summary: "", fields: 0 },
    {
      id: "charge",
      section: "samples",
      group: null,
      title: "Semaine chargée",
      summary: "",
      fields: 0,
    },
  ];
}

const GROUPS = [
  {
    id: "reservations",
    title: "Réservations",
    description: "Les rendez-vous et les créneaux libres",
  },
  { id: "clientes", title: "Clientes", description: "Les personnes qui réservent" },
];

const rowOf = (item: Item) => ({
  id: item.id,
  section: item.section,
  group: item.group,
  title: item.title,
  summary: item.summary,
  state: "frozen" as const,
  plannedFor: "0.1.0",
  version: 1,
  reason: null,
  reviewed: null,
  cells: [`${item.fields} champs`, String(item.fields)],
});

/** The generated operations of a `data` deliverable, answered from memory as the Kit's engine would. */
function host({
  items = seeded(),
  permissions = ["data.read"],
  fail = new Set<string>(),
  proposable = false,
  answers = {},
}: {
  items?: Item[];
  permissions?: string[];
  fail?: Set<string>;
  /** The deliverable has Koklo's proposal (KO-1305). */
  proposable?: boolean;
  /** Other operations (`data.propose`, `data.proposal`), answered by the test. */
  answers?: Record<string, (input: Record<string, unknown>) => unknown>;
} = {}) {
  const calls: { id: string; input: Record<string, unknown> }[] = [];
  const answer = (id: string, input: Record<string, unknown>): unknown => {
    const section = input.section as string;
    const held = items.filter((item) => item.section === section);
    const own = answers[id];
    if (own) return own(input);
    switch (id) {
      case "data.overview":
        return {
          version: "0.1.0",
          state: "frozen",
          frozenAt: "2027-02-06T10:00:00.000Z",
          signed: false,
          sections: [
            {
              id: "diagram",
              kind: "diagram",
              flat: false,
              unit: null,
              items: 0,
              groups: 0,
              toReview: 0,
            },
            ...["tables", "samples"].map((id) => ({
              id,
              kind: "list",
              flat: id === "samples",
              unit: "item",
              items: items.filter((item) => item.section === id).length,
              groups: id === "tables" && items.length > 0 ? GROUPS.length : 0,
              toReview: 0,
            })),
          ],
          measures: [],
          items: items.length,
          toReview: items.length > 0 ? 2 : 0,
          canWrite: permissions.includes("data.write"),
          proposable,
        };
      case "data.groups":
        return {
          section,
          groups:
            items.length > 0
              ? GROUPS.map((group) => ({
                  ...group,
                  count: held.filter((item) => item.group === group.id).length,
                }))
              : [],
          ungrouped: 0,
          total: held.length,
        };
      case "data.items": {
        const query = ((input.query as string | undefined) ?? "").toLowerCase();
        const mine = held
          .filter((item) => (input.group === undefined ? true : item.group === input.group))
          .filter((item) => !query || `${item.id} ${item.title}`.toLowerCase().includes(query));
        const page = Math.min(
          (input.page as number | undefined) ?? 1,
          Math.max(1, Math.ceil(mine.length / 8)),
        );
        return {
          section,
          group: GROUPS.find((group) => group.id === input.group) ?? null,
          items: mine.slice((page - 1) * 8, page * 8).map(rowOf),
          total: mine.length,
          page,
          pageSize: 8,
        } satisfies DeliverableItemsPage;
      }
      case "data.item": {
        const item = items.find((one) => one.id === input.id);
        if (!item) throw Object.assign(new Error("gone"), { key: "kit.error.notFound" });
        return {
          item: rowOf(item),
          group: GROUPS.find((group) => group.id === item.group) ?? null,
          data: {},
          sheet: {
            rows: [{ label: "data.sheet.role", value: item.summary }],
            table: {
              columns: ["data.field.name", "data.field.type"],
              rows: [
                ["id", "uuid"],
                ["cliente_id", "→ clientes"],
                ["statut", "data.type.text"],
              ],
            },
          },
          file:
            item.id === "rendez_vous"
              ? { path: "data/tables/rendez_vous.yaml", content: FILE }
              : null,
          canWrite: permissions.includes("data.write"),
        };
      }
      default:
        throw new Error(`unknown operation ${id}`);
    }
  };
  const module: ModuleHost = {
    projectId: PROJECT,
    version: "0.1.0",
    call: async <Output,>(id: string, input: unknown) => {
      const given = input as Record<string, unknown>;
      calls.push({ id, input: given });
      if (fail.has(id))
        throw Object.assign(new Error("down"), {
          key: fail.has("forbidden") ? "kit.error.forbidden" : undefined,
        });
      return answer(id, given) as Output;
    },
    can: (permission) => permissions.includes(permission),
    errorOf: (error) => {
      const key = (error as { key?: string }).key;
      return key ? { key, params: {} } : undefined;
    },
    proposalLabels: {} as ModuleHost["proposalLabels"],
    proposalErrorText: (error) => (error as { text?: string }).text,
  };
  return { module, calls };
}

let at = "/";
let made: ReturnType<typeof host>;

function Diagram({ overview, openItem, t }: DeliverableKindProps) {
  return (
    <button type="button" onClick={() => openItem("tables", "reservations", "rendez_vous")}>
      {t("data.diagram.count", { count: overview.items })}
    </button>
  );
}

interface Edits {
  onCreate?: (section: string, group: string | null) => void;
  onEdit?: (section: string, group: string | null, id: string) => void;
}

function Window({
  start,
  onPropose,
  edits = {},
}: {
  start: string;
  onPropose?: () => void;
  edits?: Edits;
}) {
  const [path, setPath] = useState(start);
  at = path;
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <DeliverableWindow
        appKey="data"
        path={path}
        params={{}}
        navigate={setPath}
        view={view}
        t={t}
        kinds={{ diagram: Diagram }}
        {...(onPropose ? { onPropose } : {})}
        {...edits}
      />
    </FormatProvider>
  );
}

function open(
  start: string,
  options: Parameters<typeof host>[0] = {},
  onPropose?: () => void,
  edits?: Edits,
) {
  const made = host(options);
  const view_ = render(
    <ModuleHostProvider host={made.module}>
      <Window start={start} {...(onPropose ? { onPropose } : {})} {...(edits ? { edits } : {})} />
    </ModuleHostProvider>,
  );
  return { ...made, user: userEvent.setup(), view: view_ };
}

describe("a deliverable's window (KO-1303)", () => {
  it("gives a section's lead its counts, and adds or edits an item by hand where the view lets it (KO-1304)", async () => {
    const onCreate = vi.fn();
    const onEdit = vi.fn();
    const edits = { onCreate, onEdit };
    const reader = open("/samples", {}, undefined, edits);
    expect(await screen.findByText("2 jeux.")).toBeTruthy();
    // A count column says its number in words.
    expect(await screen.findAllByText("0 tables liées")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /Nouvelle table/ })).toBeNull();
    reader.view.unmount();

    const { user, view: shown } = open(
      "/tables/reservations",
      { permissions: ["data.read", "data.write"] },
      undefined,
      edits,
    );
    await user.click(await screen.findByRole("button", { name: /Nouvelle table/ }));
    expect(onCreate).toHaveBeenCalledWith("tables", "reservations");
    shown.unmount();
    const item = open(
      "/tables/reservations/rendez_vous",
      { permissions: ["data.read", "data.write"] },
      undefined,
      edits,
    );
    // A cell that is one of the module's keys is said in the reader's language.
    expect(await screen.findByText("texte")).toBeTruthy();
    await item.user.click(await screen.findByRole("button", { name: /Modifier/ }));
    expect(onEdit).toHaveBeenCalledWith("tables", "reservations", "rendez_vous");
    expect(screen.queryByRole("button", { name: /Nouvelle table/ })).toBeNull();
    item.view.unmount();

    // A sample set is not edited by hand, and a reader edits nothing.
    open("/samples/-/demo", { permissions: ["data.read", "data.write"] }, undefined, edits);
    await screen.findByRole("heading", { name: /Salon de démo/ });
    expect(screen.queryByRole("button", { name: /Modifier/ })).toBeNull();
    cleanup();
    open("/tables/reservations/rendez_vous", {}, undefined, edits);
    await screen.findByRole("heading", { name: /Rendez-vous/ });
    expect(screen.queryByRole("button", { name: /Modifier/ })).toBeNull();
  });

  it("lists the sections with their counts and a section's groups under it only while it is open", async () => {
    const { user } = open("/tables");
    const sidebar = await screen.findByRole("list", { name: "Sections de Données" });
    await within(sidebar).findByRole("list", { name: "Tables" });
    expect(
      within(sidebar)
        .getAllByRole("button")
        .map((entry) => entry.textContent),
    ).toEqual([
      "schemaDiagramme",
      "table_chartTables10",
      "Réservations9",
      "Clientes1",
      "datasetJeux d’exemple",
    ]);
    // The groups, with their counts, "1–2 sur 2", the frozen line and the Review's place.
    const table = await screen.findByRole("table", { name: "Groupes de Tables" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(screen.getByText("1–2 sur 2")).toBeTruthy();
    expect(screen.getByText("Figé le 6 févr. · dans v0.1.0")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Relire 2 propositions" }));
    expect(openApp).toHaveBeenCalledWith("review", "/deliverable/data");
    // Another section: its groups leave the sidebar.
    await user.click(within(sidebar).getByRole("button", { name: "Jeux d’exemple" }));
    await waitFor(() => expect(within(sidebar).queryByRole("list", { name: "Tables" })).toBeNull());
  });

  it("shows page 2 of a group of nine with its one item, and the trail down to the group", async () => {
    const { user } = open("/tables/reservations");
    expect(
      await screen.findByText("Les rendez-vous et les créneaux libres · 9 éléments"),
    ).toBeTruthy();
    expect(screen.getByText("1–8 sur 9")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    await waitFor(() => expect(screen.getByText("9–9 sur 9")).toBeTruthy());
    const table = screen.getByRole("table", { name: "Éléments de Réservations" });
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(at).toBe("/tables/reservations?page=2");
    const trail = screen.getByRole("navigation", { name: "Où vous êtes dans Données" });
    expect(trail.textContent).toBe("Donnéeschevron_rightTableschevron_rightRéservations");
    // Back to the groups.
    await user.click(screen.getByRole("button", { name: "Tous les groupes" }));
    expect(at).toBe("/tables");
  });

  it("opens an item's sheet, then its exact file, and goes back to the group at its page", async () => {
    const { user } = open("/tables/reservations?page=1");
    await user.click(await screen.findByRole("button", { name: "rendez_vous" }));
    expect(at).toBe("/tables/reservations/rendez_vous");
    expect(await screen.findByRole("heading", { level: 1, name: "Rendez-vous" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Champs" })).toBeTruthy();
    expect(screen.getByText("→ clientes").className).toBe("ko-deliverable-sheet__reference");
    const trail = screen.getByRole("navigation", { name: "Où vous êtes dans Données" });
    expect(trail.textContent).toContain("Réservationschevron_rightrendez_vous");
    await user.click(screen.getByRole("radio", { name: "YAML" }));
    expect(at).toBe("/tables/reservations/rendez_vous?view=yaml");
    expect(screen.getByRole("heading", { name: "YAML · ce qui est dans le dépôt" })).toBeTruthy();
    expect(document.querySelector("pre code")?.textContent).toBe(FILE);
    await user.click(screen.getByRole("button", { name: "Retour au groupe" }));
    expect(at).toBe("/tables/reservations");
  });

  it("says when an item's file is not in the repository yet, and when the item is gone", async () => {
    open("/tables/clientes/clientes?view=yaml");
    expect(await screen.findByText(/pas encore dans le dépôt/)).toBeTruthy();
    cleanup();
    open("/tables/clientes/removed");
    expect(await screen.findByText("Cet élément n’existe plus.")).toBeTruthy();
  });

  it("goes straight to a flat section's items", async () => {
    const { user } = open("/samples");
    const table = await screen.findByRole("table", { name: "Éléments de Jeux d’exemple" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    await user.click(within(table).getByRole("button", { name: "Salon de démo" }));
    expect(at).toBe("/samples/-/demo");
    expect(await screen.findByRole("button", { name: "Retour à Jeux d’exemple" })).toBeTruthy();
  });

  it("searches the section, with a Group column, and offers Koklo when nothing matches", async () => {
    const { user } = open("/tables");
    const field = await screen.findByRole("searchbox", { name: "Rechercher dans Données" });
    await user.type(field, "rendez");
    const table = await screen.findByRole("table", { name: "Recherche dans Tables" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Table", "Rôle", "Champs", "Groupe", "Ouvrir"]);
    expect(within(table).getByText("Réservations")).toBeTruthy();
    // The page under the field changed while typing: the field that came with it kept the focus.
    await user.keyboard("zzz");
    expect(await screen.findByText("Rien ne correspond.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Demander à Koklo" }));
    expect(openPanel).toHaveBeenCalledWith("koklo");
    const clear = screen.getAllByRole("button", { name: "Effacer la recherche" });
    await user.click(clear[clear.length - 1] as HTMLElement);
    expect(at).toBe("/tables");
  });

  it("asks the module's kind for a section that is not a list, and it opens an item", async () => {
    const { user } = open("/");
    await user.click(await screen.findByRole("button", { name: "12 tables" }));
    expect(at).toBe("/tables/reservations/rendez_vous");
  });

  it("says a kind nobody draws cannot be shown yet", async () => {
    made = host();
    const bare = render(
      <ModuleHostProvider host={made.module}>
        <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
          <DeliverableWindow
            appKey="data"
            path="/diagram"
            params={{}}
            navigate={() => {}}
            view={view}
            t={t}
          />
        </FormatProvider>
      </ModuleHostProvider>,
    );
    expect(await bare.findByText("Cette section ne s’affiche pas encore ici.")).toBeTruthy();
  });

  it("gives the sections as a picker for a narrow window", async () => {
    const { user } = open("/tables");
    const picker = await screen.findByRole("combobox", { name: "Section" });
    expect([...(picker as HTMLSelectElement).options].map((option) => option.text)).toEqual([
      "Diagramme",
      "Tables",
      "Jeux d’exemple",
    ]);
    await user.selectOptions(picker, "samples");
    expect(at).toBe("/samples");
  });

  it("shows the loading, then a failure with a retry that reads again", async () => {
    const fail = new Set(["data.overview"]);
    const { user, calls } = open("/", { fail });
    expect(screen.getByRole("status").textContent).toBe("Chargement de Données");
    expect(await screen.findByText("Données ne s’est pas chargé.")).toBeTruthy();
    fail.clear();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("button", { name: "12 tables" })).toBeTruthy();
    expect(calls.filter((call) => call.id === "data.overview")).toHaveLength(2);
  });

  it("says an empty deliverable is empty, and offers Koklo's proposal to whoever may write it", async () => {
    const onPropose = vi.fn();
    const { user } = open(
      "/tables",
      { items: [], permissions: ["data.read", "data.write"] },
      onPropose,
    );
    expect(await screen.findByRole("heading", { name: "Données est encore vide" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Proposer avec Koklo" }));
    expect(onPropose).toHaveBeenCalled();
    cleanup();
    open("/tables", { items: [] }, onPropose);
    expect(
      await screen.findByText("L’équipe n’a encore rien écrit ici pour cette version."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Proposer avec Koklo" })).toBeNull();
  });

  it("says when the person may not read the deliverable, asking nothing of the server", async () => {
    const { calls } = open("/tables", { permissions: [] });
    expect(screen.getByRole("heading", { name: "Vous n’avez pas accès à Données" })).toBeTruthy();
    expect(calls).toEqual([]);
    cleanup();
    open("/tables", { fail: new Set(["data.overview", "forbidden"]) });
    expect(
      await screen.findByRole("heading", { name: "Vous n’avez pas accès à Données" }),
    ).toBeTruthy();
  });
});

const RUN = {
  id: "run-1",
  depth: "essential",
  state: "done",
  total: 6,
  written: 6,
  leftOut: [{ title: "Historique des modifications", reason: "Utile plus tard." }],
  error: null,
  errorKey: null,
};

describe("Koklo's proposal in a deliverable's window (KO-1305)", () => {
  it("welcomes the empty app with Koklo's proposal or writing by hand, and opens the choice dialog", async () => {
    const onCreate = vi.fn();
    const { user } = open(
      "/",
      {
        items: [],
        permissions: ["data.read", "data.write"],
        proposable: true,
        answers: { "data.proposal": () => ({ run: null }) },
      },
      undefined,
      { onCreate },
    );
    expect(await screen.findByRole("heading", { name: "Données est encore vide" })).toBeTruthy();
    // One Koklo button at a time: the welcome's, not the sidebar's.
    expect(screen.getAllByRole("button", { name: "Proposer avec Koklo" })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Écrire à la main" }));
    expect(onCreate).toHaveBeenCalledWith("tables", null);

    await user.click(screen.getByRole("button", { name: "Proposer avec Koklo" }));
    const dialog = await screen.findByRole("dialog", { name: "Proposer Données avec Koklo" });
    const choices = within(dialog).getAllByRole("radio");
    expect(choices.map((choice) => choice.getAttribute("value"))).toEqual([
      "essential",
      "complete",
      "hand",
    ]);
    expect((choices[0] as HTMLInputElement).checked).toBe(true);
    expect(within(dialog).getByText("Recommandé")).toBeTruthy();
    await user.click(within(dialog).getByRole("radio", { name: "Écrire à la main" }));
    await user.click(within(dialog).getByRole("button", { name: "Écrire à la main" }));
    expect(onCreate).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows Koklo at work on the sidebar's button, then what it wrote and left out, then the proposals to review", async () => {
    let finish: (value: unknown) => void = () => undefined;
    let proposed = false;
    const made = host({
      items: [],
      permissions: ["data.read", "data.write"],
      proposable: true,
      answers: {
        "data.proposal": () => ({ run: proposed ? RUN : null }),
        "data.propose": () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      },
    });
    render(
      <ModuleHostProvider host={made.module}>
        <Window start="/" />
      </ModuleHostProvider>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Proposer avec Koklo" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: "Complet" }));
    await user.type(within(dialog).getByRole("textbox"), "Pas de compte cliente");
    await user.click(within(dialog).getByRole("button", { name: "Lancer" }));
    expect(made.calls.find((call) => call.id === "data.propose")?.input).toEqual({
      projectId: PROJECT,
      depth: "complete",
      instruction: "Pas de compte cliente",
    });
    // The welcome and the sidebar say Koklo is writing; no button to ask again.
    expect((await screen.findByRole("status")).textContent).toContain("Koklo propose…");
    expect(screen.queryByRole("button", { name: "Proposer avec Koklo" })).toBeNull();
    proposed = true;
    finish({ run: RUN, items: [], groups: 4, notices: [] });
    expect(await screen.findByText("6 propositions de Koklo à relire.")).toBeTruthy();
    expect(screen.getByText("Laissé de côté : Historique des modifications.")).toBeTruthy();
    expect(screen.getByText("Historique des modifications · Utile plus tard.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Fermer le message" }));
    expect(screen.queryByText("6 propositions de Koklo à relire.")).toBeNull();
    // The overview was read again once Koklo was done.
    expect(made.calls.filter((call) => call.id === "data.overview").length).toBeGreaterThan(1);
  });

  it("follows a proposal another window started, with its count", async () => {
    open("/tables", {
      permissions: ["data.read", "data.write"],
      proposable: true,
      answers: {
        "data.proposal": () => ({
          run: { ...RUN, state: "writing", total: 6, written: 2, leftOut: [] },
        }),
      },
    });
    expect(await screen.findByText(/Koklo propose… 2 \/ 6/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Relire/ })).toBeNull();
  });

  it("says why in Koklo's words when there is no AI key, links to the Settings, and leaves the deliverable as it was", async () => {
    // With proposals to review, the sidebar's button opens the Review; once none, it proposes.
    const reviewing = open("/tables", {
      permissions: ["data.read", "data.write"],
      proposable: true,
      answers: { "data.proposal": () => ({ run: null }) },
    });
    await reviewing.user.click(
      await screen.findByRole("button", { name: "Relire 2 propositions" }),
    );
    expect(openApp).toHaveBeenCalledWith("review", "/deliverable/data");
    cleanup();
    const reader = open("/tables", {
      permissions: ["data.read", "data.write"],
      proposable: true,
      answers: {
        "data.overview": () => ({
          version: "0.1.0",
          state: "open",
          frozenAt: null,
          signed: false,
          sections: [
            {
              id: "tables",
              kind: "list",
              flat: false,
              unit: "table",
              items: 1,
              groups: 1,
              toReview: 0,
            },
          ],
          measures: [],
          items: 1,
          toReview: 0,
          canWrite: true,
          proposable: true,
        }),
        "data.groups": () => ({ section: "tables", groups: [], ungrouped: 1, total: 1 }),
        "data.proposal": () => ({ run: null }),
        "data.propose": () => {
          throw Object.assign(new Error("no key"), {
            key: "kit.error.agentUnavailable",
            text: "Koklo ne peut pas encore proposer ici : aucune IA n'est configurée pour cette organisation.",
          });
        },
      },
    });
    await reader.user.click(await screen.findByRole("button", { name: "Proposer avec Koklo" }));
    await reader.user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Lancer" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("aucune IA n'est configurée");
    expect(alert.textContent).toContain("Données reste tel qu’il était.");
    await reader.user.click(within(alert).getByRole("button", { name: "Ajouter une clé d’IA" }));
    expect(openApp).toHaveBeenCalledWith("settings");
    expect(reader.calls.filter((call) => call.id === "data.propose")).toHaveLength(1);
  });
});

describe("a deliverable's address", () => {
  it("reads and writes the section, the group, the item and the page's own", () => {
    expect(readDeliverableAddress("/tables/reservations/rendez_vous?page=2&view=yaml")).toEqual({
      section: "tables",
      group: "reservations",
      item: "rendez_vous",
      page: 2,
      query: "",
      found: 1,
      yaml: true,
    });
    expect(readDeliverableAddress("/?page=0&q=rdv&found=x")).toMatchObject({
      section: undefined,
      page: 1,
      query: "rdv",
      found: 1,
    });
    expect(readDeliverableAddress("/%E0%A4%A")).toMatchObject({ section: undefined });
    expect(
      deliverablePath({ section: "tables", group: "-", item: "a b", query: "x", found: 2 }),
    ).toBe("/tables/-/a%20b?q=x&found=2");
    expect(deliverablePath({ group: "ignored" })).toBe("/");
    expect(deliverablePath({ section: "tables", item: "lonely" })).toBe("/tables");
  });
});

const catalog = {
  "data.app.title": (_: unknown, { locale }: { locale: string }) =>
    locale === "en" ? "Data" : "Données",
};

function Words() {
  const words = useDeliverableTranslate(catalog);
  return <p>{`${words("data.app.title")} / ${words("data.unknown")}`}</p>;
}

describe("a module's words in the window", () => {
  it("binds the module's catalog to the reader's language, an unknown key coming back as is", () => {
    render(
      <FormatProvider locale="en-GB" timeZone="Europe/London">
        <Words />
      </FormatProvider>,
    );
    expect(screen.getByText("Data / data.unknown")).toBeTruthy();
  });
});

/** The overview of a deliverable whose version is `state`, with `toReview` proposals left (KO-1306). */
const settledOverview = (state: "open" | "frozen", toReview = 0) => ({
  version: "0.1.0",
  state,
  frozenAt: state === "frozen" ? "2027-02-06T10:00:00.000Z" : null,
  signed: false,
  sections: [
    { id: "tables", kind: "list", flat: false, unit: "table", items: 6, groups: 1, toReview },
  ],
  measures: [],
  items: 6,
  toReview,
  canWrite: state === "open",
  proposable: false,
});

/** The Tables section's lists, empty: the freezing tests read only the header. */
const SETTLED_LISTS = {
  "data.groups": () => ({ section: "tables", groups: [], ungrouped: 6, total: 6 }),
  "data.items": () => ({
    section: "tables",
    group: null,
    items: [],
    total: 0,
    page: 1,
    pageSize: 8,
  }),
};

describe("freezing and reopening a deliverable from its window (KO-1306)", () => {
  it("freezes it for the version through the Framing once nothing is left to review, then reopens it", async () => {
    let state: "open" | "frozen" = "open";
    const changed = vi.fn();
    const made = host({
      permissions: ["data.read", "data.write", "framing.manage"],
      answers: {
        "data.overview": () => settledOverview(state),
        ...SETTLED_LISTS,
        "framing.freeze": () => {
          state = "frozen";
          return { deliverable: "data", version: "0.1.0", state: "frozen", changed: true };
        },
        "framing.reopen": () => {
          state = "open";
          return { deliverable: "data", version: "0.1.0", state: "open", changed: true };
        },
      },
    });
    render(
      <ModuleHostProvider host={{ ...made.module, changed }}>
        <Window start="/tables" />
      </ModuleHostProvider>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Figer pour v0.1.0" }));
    expect(made.calls).toContainEqual({
      id: "framing.freeze",
      input: { projectId: PROJECT, deliverable: "data" },
    });
    const said = await screen.findByText(/^Données est figé pour v0.1.0/);
    expect(said.getAttribute("role")).toBe("status");
    expect(await screen.findByText("Figé le 6 févr. · dans v0.1.0")).toBeTruthy();
    expect(changed).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Figer pour v0.1.0" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Rouvrir" }));
    expect(await screen.findByText("Données est rouvert pour v0.1.0.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Figer pour v0.1.0" })).toBeTruthy();
  });
});

describe("what the window offers to freeze (KO-1306)", () => {
  it("offers nothing while proposals are to review or to whoever does not manage the framing, and says a refusal", async () => {
    const reviewing = open("/tables", {
      permissions: ["data.read", "data.write", "framing.manage"],
      answers: {
        "data.overview": () => settledOverview("open", 2),
        ...SETTLED_LISTS,
      },
    });
    await screen.findByRole("heading", { name: /Tables/ });
    expect(screen.queryByRole("button", { name: "Figer pour v0.1.0" })).toBeNull();
    reviewing.view.unmount();
    const writer = open("/tables", {
      permissions: ["data.read", "data.write"],
      answers: {
        "data.overview": () => settledOverview("frozen"),
        ...SETTLED_LISTS,
      },
    });
    await screen.findByText("Figé le 6 févr. · dans v0.1.0");
    expect(screen.queryByRole("button", { name: "Rouvrir" })).toBeNull();
    writer.view.unmount();
    const refused = open("/tables", {
      permissions: ["data.read", "data.write", "framing.manage"],
      answers: {
        "data.overview": () => settledOverview("open"),
        ...SETTLED_LISTS,
        "framing.freeze": () => {
          throw Object.assign(new Error("writing"), { text: "Koklo écrit encore Données." });
        },
      },
    });
    await refused.user.click(await screen.findByRole("button", { name: "Figer pour v0.1.0" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Koklo écrit encore Données.");
  });
});

/** What the test drawing shows and its buttons (not the module's words: the test's own). */
const MOVES = { select: "select", yaml: "yaml", domain: "domain", close: "close", drawn: "drawn" };

/** A drawing that says where it is and moves within its section (boards DaDonnees, DaDonneesDomaine). */
function Drawing({ place, go, actions }: DeliverableKindProps) {
  const where = `group ${place.group ?? "none"} · item ${place.item ?? "none"} · ${place.yaml ? "yaml" : "sheet"}`;
  return (
    <div>
      <p>{where}</p>
      <button type="button" onClick={() => go({ item: "rendez_vous" })}>
        {MOVES.select}
      </button>
      <button type="button" onClick={() => go({ yaml: true }, { replace: true })}>
        {MOVES.yaml}
      </button>
      <button type="button" onClick={() => go({ group: "reservations", item: null })}>
        {MOVES.domain}
      </button>
      <button type="button" onClick={() => go({ item: null })}>
        {MOVES.close}
      </button>
      <div data-testid="actions">{actions}</div>
    </div>
  );
}

/** An item's page the module draws itself (a decision, a flow). */
function Drawn({ item }: DeliverableItemPageProps) {
  const title = `${MOVES.drawn} ${item.item.id}`;
  return <h2>{title}</h2>;
}

const drawnView = defineDeliverableView({
  ...view,
  sections: view.sections.map((section) =>
    section.id === "diagram"
      ? { ...section, canvas: true, groupsFrom: "tables" }
      : section.id === "samples"
        ? { ...section, listItems: true, itemPage: Drawn }
        : section,
  ),
});

function DrawnWindow({ start }: { start: string }) {
  const [path, setPath] = useState(start);
  at = path;
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <DeliverableWindow
        appKey="data"
        path={path}
        params={{}}
        navigate={setPath}
        view={drawnView}
        t={t}
        kinds={{ diagram: Drawing }}
      />
    </FormatProvider>
  );
}

describe("a section the module draws whole (boards Da*)", () => {
  it("fills the page, keeps its title for screen readers, and moves between domain, item and file", async () => {
    made = host();
    render(
      <ModuleHostProvider host={made.module}>
        <DrawnWindow start="/diagram" />
      </ModuleHostProvider>,
    );
    expect(await screen.findByText("group none · item none · sheet")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Diagramme" }).className).toBe(
      "ko-visually-hidden",
    );
    expect(screen.getByTestId("actions").textContent).toMatch(/Figé le/);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "select" }));
    expect(at).toBe("/diagram/-/rendez_vous");
    expect(await screen.findByText("group none · item rendez_vous · sheet")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "yaml" }));
    expect(at).toBe("/diagram/-/rendez_vous?view=yaml");
    await user.click(screen.getByRole("button", { name: "domain" }));
    expect(at).toBe("/diagram/reservations");
    expect(await screen.findByText("group reservations · item none · sheet")).toBeTruthy();
    // The domains of the drawn section are under it in the sidebar.
    const sidebar = screen.getByRole("list", { name: "Sections de Données" });
    expect(within(sidebar).getByRole("button", { name: /Réservations/ })).toBeTruthy();
  });

  it("lists a section's items in the sidebar and opens the page the module draws for one", async () => {
    made = host();
    render(
      <ModuleHostProvider host={made.module}>
        <DrawnWindow start="/samples/-/demo" />
      </ModuleHostProvider>,
    );
    expect(await screen.findByRole("heading", { name: "drawn demo" })).toBeTruthy();
    const sidebar = screen.getByRole("list", { name: "Sections de Données" });
    await userEvent.setup().click(within(sidebar).getByRole("button", { name: /Semaine chargée/ }));
    expect(await screen.findByRole("heading", { name: "drawn charge" })).toBeTruthy();
  });
});
