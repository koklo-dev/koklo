// @vitest-environment jsdom
import { bindMessages, type DeliverableOverview } from "@koklo/kit";
import { deliverableTranslate } from "@koklo/shell";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SALON_DOMAINS, SALON_TABLES } from "../src/demo/salon.ts";
import { linksOf } from "../src/domain/tables.ts";
import { dataMessages } from "../src/messages.ts";
import type { DataDiagram as Diagram } from "../src/operations/diagram.ts";
import { DataDiagram } from "../src/ui/app/diagram.tsx";
import { dataView } from "../src/ui/app/view.ts";

afterEach(cleanup);

const t = deliverableTranslate(bindMessages(dataMessages, "fr"));

/** `data.diagram` for the salon, as the module answers it (board FinDonnees). */
const SALON: Diagram = {
  domains: SALON_DOMAINS.map((domain) => ({
    ...domain,
    tables: SALON_TABLES.filter((table) => table.group === domain.id).map(({ id, title }) => ({
      id,
      title,
    })),
  })),
  ungrouped: [],
  links: linksOf(SALON_TABLES),
  tables: 6,
};

function draw(answer: () => Promise<Diagram>) {
  const call = vi.fn(async () => answer());
  const openItem = vi.fn();
  render(
    <DataDiagram
      module="data"
      section={dataView.sections[0]}
      overview={{} as DeliverableOverview}
      version="0.1.0"
      t={t}
      call={call as never}
      openItem={openItem}
      openSection={vi.fn()}
    />,
  );
  return { call, openItem, user: userEvent.setup() };
}

describe("the Data diagram (KO-1304, board FinDonnees)", () => {
  it("shows the 4 domains with their tables, and a click on creneaux opens its sheet", async () => {
    const { call, openItem, user } = draw(async () => SALON);
    const boxes = await screen.findByRole("list", { name: "Les domaines et leurs tables" });
    expect(call).toHaveBeenCalledWith("diagram", { version: "0.1.0" });
    const domains = within(boxes).getAllByRole("listitem");
    expect(domains.map((box) => within(box).getByRole("heading").textContent)).toEqual([
      "Réservations",
      "Clientes",
      "Salon",
      "Paiements",
    ]);
    expect(within(domains[0] as HTMLElement).getByText("2 tables")).toBeTruthy();
    expect(within(domains[1] as HTMLElement).getByText("1 table")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ouvrir la table creneaux" }));
    expect(openItem).toHaveBeenCalledWith("tables", "reservations", "creneaux");
  });

  it("lists the links with their cardinality, optional ones said so", async () => {
    draw(async () => SALON);
    const links = await screen.findByRole("table", { name: "Liens entre les tables" });
    const rows = within(links)
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.textContent);
    expect(rows).toHaveLength(6);
    expect(rows).toContain("rendez_vous→employeesn → 1, facultatif");
    expect(rows).toContain("acomptes→rendez_vous1 → 1");
    const results = await axe.run(document.body, { rules: { region: { enabled: false } } });
    expect(results.violations).toEqual([]);
  });

  it("puts tables in no domain in their own box, and says when there are no links", async () => {
    const { openItem, user } = draw(async () => ({
      domains: [],
      ungrouped: [{ id: "avis", title: "Avis" }],
      links: [],
      tables: 1,
    }));
    expect(await screen.findByRole("heading", { name: "Sans domaine" })).toBeTruthy();
    expect(screen.getByText("Aucun lien entre les tables pour l’instant.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ouvrir la table avis" }));
    expect(openItem).toHaveBeenCalledWith("tables", null, "avis");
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
    expect(await screen.findByText("Le diagramme ne s’est pas chargé.")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("list", { name: "Les domaines et leurs tables" })).toBeTruthy();
    expect(call).toHaveBeenCalledTimes(2);
  });
});
