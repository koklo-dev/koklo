// @vitest-environment jsdom
import { bindMessages, type DeliverableOverview } from "@koklo/kit";
import { type DeliverablePlace, deliverableTranslate } from "@koklo/shell";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SALON_DOMAINS, SALON_TABLES } from "../src/demo/salon.ts";
import { linksOf } from "../src/domain/tables.ts";
import { dataMessages } from "../src/messages.ts";
import type { DataDiagram as Diagram } from "../src/operations/diagram.ts";
import { DataDiagram, typeText } from "../src/ui/app/diagram.tsx";
import { layoutData } from "../src/ui/app/layout.ts";
import { relationsOf } from "../src/ui/app/table-panel.tsx";
import { dataView } from "../src/ui/app/view.ts";

afterEach(cleanup);

const t = deliverableTranslate(bindMessages(dataMessages, "fr"));

const tableOf = (table: (typeof SALON_TABLES)[number]) => ({
  id: table.id,
  title: table.title,
  role: table.role,
  sources: [...table.sources],
  fields: table.fields.map((field) => ({
    name: field.name,
    type: field.type,
    primary: field.primary === true,
    required: field.required === true,
    reference: field.reference ?? null,
    personal: field.personal === true,
    note: field.note ?? "",
  })),
});

/** `data.diagram` for the salon, as the module answers it (board DaDonnees). */
const SALON: Diagram = {
  domains: SALON_DOMAINS.map((domain) => ({
    ...domain,
    tables: SALON_TABLES.filter((table) => table.group === domain.id).map(tableOf),
  })),
  ungrouped: [],
  links: linksOf(SALON_TABLES),
  tables: 12,
};

const FILE = {
  item: { id: "rendez_vous", title: "Rendez-vous" },
  file: { path: "data/tables/rendez_vous.yaml", content: "id: rendez_vous\ntitle: Rendez-vous\n" },
};

function draw(answer: () => Promise<Diagram>, place: Partial<DeliverablePlace> = {}) {
  const call = vi.fn(async (operation: string) => (operation === "item" ? FILE : answer()));
  const go = vi.fn();
  const view = render(
    <DataDiagram
      module="data"
      section={dataView.sections[0]}
      overview={{} as DeliverableOverview}
      version="0.1.0"
      t={t}
      call={call as never}
      openItem={vi.fn()}
      openSection={vi.fn()}
      place={{ group: undefined, item: undefined, yaml: false, ...place }}
      go={go}
      openApp={vi.fn()}
      hasApp={() => false}
    />,
  );
  return { call, go, view, user: userEvent.setup() };
}

describe("the Data diagram's layout (board DaDonnees)", () => {
  it("places the 5 domains in 3 columns, every table with its fields, and a wire for each link", () => {
    const drawing = layoutData(SALON, { detail: "fields", ungrouped: "Sans domaine" });
    expect(drawing.zones.map((zone) => [zone.id, zone.x])).toEqual([
      ["clientes", 24],
      ["paiements", 24],
      ["reservations", 340],
      ["salon", 656],
      ["messages", 656],
    ]);
    expect(drawing.cards).toHaveLength(12);
    const rendezVous = drawing.cards.find((card) => card.table.id === "rendez_vous");
    // A head of 38 px, 9 rows of 21 px, 6 px under them.
    expect(rendezVous).toMatchObject({ x: 356, w: 236, h: 233 });
    expect(drawing.wires).toHaveLength(13);
    const employee = drawing.wires.find((wire) => wire.id.startsWith("rendez_vous.employee_id>"));
    // From the row of employee_id to the key of employees, in the corridor between the columns.
    expect(employee?.ends.map((end) => end.text)).toEqual(["n", "0..1"]);
    expect(employee?.points).toHaveLength(4);
    const many = drawing.wires.find(
      (wire) => wire.from === "employees" && wire.to === "prestations",
    );
    expect(many?.many).not.toBeNull();
    // Names only: every card is one head high.
    const names = layoutData(SALON, { detail: "names", ungrouped: "Sans domaine" });
    expect(new Set(names.cards.map((card) => card.h))).toEqual(new Set([50]));
    expect(names.height).toBeLessThan(drawing.height);
  });

  it("draws one domain with its neighbours of other domains, dashed, on their side", () => {
    const drawing = layoutData(SALON, {
      detail: "fields",
      domain: "reservations",
      ungrouped: "Sans domaine",
    });
    expect(drawing.zones.map((zone) => zone.id)).toEqual(["reservations"]);
    const neighbours = drawing.cards.filter((card) => card.neighbour);
    expect(neighbours.map((card) => card.table.id).sort()).toEqual(
      ["acomptes", "clientes", "employees", "prestations", "rappels_sms"].sort(),
    );
    const left = neighbours
      .filter((card) => card.x < (drawing.zones[0]?.x ?? 0))
      .map((card) => card.table.id);
    expect(left.sort()).toEqual(["acomptes", "clientes"]);
  });

  it("puts the tables in no domain in a zone of their own, and routes a link within a column along its right", () => {
    const lone: Diagram = {
      domains: [],
      ungrouped: [
        { ...tableOf(SALON_TABLES[0]), id: "a" },
        {
          ...tableOf(SALON_TABLES[0]),
          id: "b",
          fields: [
            { ...tableOf(SALON_TABLES[1]).fields[1], name: "a_id", reference: "a" },
          ] as never,
        },
      ],
      links: [{ from: "b", field: "a_id", to: "a", cardinality: "n-1", optional: false }],
      tables: 2,
    };
    const drawing = layoutData(lone, { detail: "fields", ungrouped: "Sans domaine" });
    expect(drawing.zones).toEqual([
      expect.objectContaining({ id: "-", title: "Sans domaine", count: 2 }),
    ]);
    expect(drawing.wires[0]?.points[1]?.[0]).toBeGreaterThan(24 + 16 + 236);
  });
});

describe("the Data diagram (boards DaDonnees, DaDonneesTable, DaDonneesYaml)", () => {
  it("draws the whole base, with the summary, the legend and every table's fields", async () => {
    const { call, view } = draw(async () => SALON);
    await screen.findByRole("region", { name: "Diagramme de toute la base" });
    expect(call).toHaveBeenCalledWith("diagram", { version: "0.1.0" });
    expect(screen.getByText("12 tables · 5 domaines · 13 relations")).toBeTruthy();
    const head = screen.getByRole("button", { name: "rendez_vous 9 champs" });
    const card = head.closest("[data-diagram-node]") as HTMLElement;
    expect(within(card).getByText("→ clientes")).toBeTruthy();
    expect(within(card).getByText("uuid · clé")).toBeTruthy();
    expect(within(card).getAllByText("date-heure")).toHaveLength(2);
    expect(screen.getByText("plusieurs vers plusieurs")).toBeTruthy();
    expect(view.container.querySelectorAll("path.ko-diagram__line")).toHaveLength(13);
    expect(screen.getByRole("button", { name: "Fiche" }).hasAttribute("disabled")).toBe(true);
    const results = await axe.run(view.container, { rules: { region: { enabled: false } } });
    expect(results.violations).toEqual([]);
  });

  it("selects a table, opens a domain, and goes to a table by its name", async () => {
    const { go, user } = draw(async () => SALON);
    await user.click(await screen.findByRole("button", { name: "clientes 6 champs" }));
    expect(go).toHaveBeenLastCalledWith({ item: "clientes" });
    await user.click(screen.getByRole("button", { name: "Salon 4 tables" }));
    expect(go).toHaveBeenLastCalledWith({ group: "salon", item: null });
    fireEvent.change(screen.getByRole("combobox", { name: "Aller à une table" }), {
      target: { value: "horaires" },
    });
    expect(go).toHaveBeenLastCalledWith({ item: "horaires" });
    await user.click(screen.getByRole("radio", { name: "Noms seuls" }));
    expect(screen.queryByText("→ clientes")).toBeNull();
  });

  it("shows the domain alone, with its neighbours that open their own domain", async () => {
    const { go, user } = draw(async () => SALON, { group: "reservations", item: "rendez_vous" });
    await screen.findByRole("region", { name: "Diagramme du domaine Réservations" });
    expect(
      screen.getByText("3 tables · 9 liens · tables d’autres domaines en pointillés"),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "clientes Clientes ›" }));
    expect(go).toHaveBeenLastCalledWith({ group: "clientes", item: "clientes" });
    // A table of another domain, chosen from the sheet: the whole base again.
    await user.click(screen.getAllByRole("button", { name: "→ employees" })[0] as HTMLElement);
    expect(go).toHaveBeenLastCalledWith({ item: "employees", group: null });
  });

  it("opens the sheet of the table selected, its relations in sentences, then its file", async () => {
    const { go, user, view } = draw(async () => SALON, { item: "rendez_vous" });
    const sheet = await screen.findByRole("region", { name: "Fiche de la table rendez_vous" });
    expect(
      within(sheet).getByText(
        "Un rendez-vous pris par une cliente, pour une prestation, sur un créneau.",
      ),
    ).toBeTruthy();
    expect(within(sheet).getByText("Plusieurs rendez_vous pour un clientes")).toBeTruthy();
    expect(
      within(sheet).getByText("Un rendez_vous peut avoir un employees, ou aucun"),
    ).toBeTruthy();
    expect(within(sheet).getByText("Facultatif. Si la cliente a choisi")).toBeTruthy();
    expect(within(sheet).getByText("R-002")).toBeTruthy();
    await user.click(within(sheet).getByRole("button", { name: "Réservations ›" }));
    expect(go).toHaveBeenLastCalledWith({ group: "reservations" });
    await user.click(within(sheet).getByRole("radio", { name: "YAML" }));
    expect(go).toHaveBeenLastCalledWith({ yaml: true }, { replace: true });
    await user.click(screen.getByRole("button", { name: "Fiche" }));
    expect(screen.queryByRole("region", { name: "Fiche de la table rendez_vous" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Fiche" }));
    await user.click(screen.getByRole("button", { name: "Fermer la fiche" }));
    expect(go).toHaveBeenLastCalledWith({ item: null });
    view.unmount();

    draw(async () => SALON, { item: "rendez_vous", yaml: true });
    expect(await screen.findByText("data/tables/rendez_vous.yaml")).toBeTruthy();
    expect(screen.getByText("Source de vérité")).toBeTruthy();
  });

  it("says the relations of a table in words, those it holds and those that cite it", () => {
    expect(relationsOf(t, "acomptes", SALON)).toEqual([
      { ends: "1 → 1", table: "rendez_vous", sentence: "Un acomptes pour un rendez_vous" },
      {
        ends: "1 ← n",
        table: "remboursements",
        sentence: "Plusieurs remboursements pour un acomptes",
      },
    ]);
    expect(relationsOf(t, "prestations", SALON)).toContainEqual({
      ends: "n ← n",
      table: "employees",
      sentence: "Plusieurs employees pour plusieurs prestations",
    });
    const one = {
      ...SALON,
      links: [{ from: "a", field: null, to: "b", cardinality: "1-n" as const, optional: false }],
    };
    expect(relationsOf(t, "a", one)[0]?.sentence).toBe("Un a pour plusieurs b");
    const most = {
      ...SALON,
      links: [
        { from: "a", field: "b_id", to: "b", cardinality: "1-0..1" as const, optional: false },
      ],
    };
    expect(relationsOf(t, "a", most)[0]?.sentence).toBe("Un a peut avoir un b, ou aucun");
    const field = tableOf(SALON_TABLES[0]).fields[3];
    if (!field) throw new Error("clientes has a fourth field");
    expect(typeText(t, field)).toBe("texte");
  });

  it("says when there is no table yet, and offers to read again after a failure", async () => {
    draw(async () => ({ domains: [], ungrouped: [], links: [], tables: 0 }));
    expect(await screen.findByText("Aucune table pour l’instant")).toBeTruthy();
    cleanup();
    let fail = true;
    const { call, user } = draw(async () => {
      if (fail) throw new Error("down");
      return SALON;
    });
    expect(await screen.findByRole("alert")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await screen.findByRole("region", { name: "Diagramme de toute la base" });
    expect(call).toHaveBeenCalledTimes(2);
  });
});
