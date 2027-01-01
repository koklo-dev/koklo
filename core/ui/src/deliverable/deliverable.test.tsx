import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { DeliverableGroups } from "./groups.tsx";
import { DeliverableHeader, DeliverableStatus } from "./header.tsx";
import { DeliverableItems, type DeliverableItemsColumn } from "./items.tsx";
import {
  DeliverableCode,
  DeliverableSectionPicker,
  DeliverableSheet,
  DeliverableViewSwitch,
  isReference,
} from "./sheet.tsx";
import { DeliverableClientSummary, DeliverableSummaryCards } from "./summary.tsx";

const pagination = {
  navigation: "Pages de la liste",
  previous: "Page précédente",
  next: "Page suivante",
  page: (page: number) => `Page ${page}`,
};
const range = ({ from, to, total }: { from: number; to: number; total: number }) =>
  `${from}–${to} sur ${total}`;

const groups = [
  { id: "reservations", title: "Réservations", description: "Les rendez-vous", count: 2 },
  { id: "clientes", title: "Clientes", description: "Les personnes qui réservent", count: 1 },
  { id: "salon", title: "Salon", description: "Ce que le salon propose", count: 2 },
  { id: "paiements", title: "Paiements", description: "Les acomptes payés en ligne", count: 1 },
];

interface Row {
  id: string;
  title: string;
  summary: string;
  cells: string[];
}

const columns: DeliverableItemsColumn<Row>[] = [
  { id: "table", header: "Table", kind: "mono", width: "180px", cell: (row) => row.id },
  { id: "role", header: "Rôle", cell: (row) => row.summary },
  { id: "fields", header: "Champs", width: "100px", cell: (row) => row.cells[0] ?? "" },
];

const rows: Row[] = [
  { id: "rendez_vous", title: "Rendez-vous", summary: "Un rendez-vous pris", cells: ["8 champs"] },
  { id: "creneaux", title: "Créneaux", summary: "Les plages ouvertes", cells: ["4 champs"] },
];

describe("deliverable pieces (KO-1303)", () => {
  it("lists a section's groups, says where it stands and opens a group", async () => {
    const onOpen = vi.fn();
    render(
      <DeliverableGroups
        groups={groups}
        onOpen={onOpen}
        labels={{
          table: "Groupes de Tables",
          group: "Groupe",
          content: "Contenu",
          count: "Éléments",
          open: "Ouvrir",
          range,
          pagination,
        }}
      />,
    );
    const table = screen.getByRole("table", { name: "Groupes de Tables" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Groupe", "Contenu", "Éléments", "Ouvrir"]);
    // One page: the position alone, no pager (board FinDonneesTables).
    expect(screen.getByText("1–4 sur 4")).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Salon" }));
    expect(onOpen).toHaveBeenCalledWith("salon");
  });

  it("pages more than ten groups", () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      id: `g${index + 1}`,
      title: `Groupe ${index + 1}`,
      description: "",
      count: 1,
    }));
    render(
      <DeliverableGroups
        groups={many}
        onOpen={() => {}}
        labels={{
          table: "Groupes",
          group: "Groupe",
          content: "Contenu",
          count: "Éléments",
          open: "Ouvrir",
          range,
          pagination,
        }}
      />,
    );
    expect(screen.getByText("1–10 sur 12")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Pages de la liste" })).toBeTruthy();
  });

  it("shows a page of items with the section's columns and the pager", async () => {
    const onOpen = vi.fn();
    const onPage = vi.fn();
    render(
      <DeliverableItems
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        onOpen={onOpen}
        total={9}
        page={1}
        perPage={8}
        onPage={onPage}
        labels={{ table: "Éléments de Réservations", open: "Ouvrir", range, pagination }}
      />,
    );
    const table = screen.getByRole("table", { name: "Éléments de Réservations" });
    const [first] = within(table).getAllByRole("row").slice(1);
    expect(first?.textContent).toBe("rendez_vousUn rendez-vous pris8 champschevron_right");
    expect(within(table).getByText("rendez_vous").className).toBe("ko-deliverable-cell--mono");
    expect(within(table).getByText("8 champs").className).toBe("ko-deliverable-cell--secondary");
    expect(screen.getByText("1–8 sur 9")).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(onPage).toHaveBeenCalledWith(2);
    await user.click(screen.getByRole("button", { name: "creneaux" }));
    expect(onOpen).toHaveBeenCalledWith(rows[1]);
  });

  it("draws the head: back, title, key, line, state and what comes at the end", async () => {
    const onBack = vi.fn();
    render(
      <DeliverableHeader
        title="Rendez-vous"
        code="rendez_vous"
        subtitle="Un rendez-vous pris par une cliente"
        back={{ label: "Retour au groupe", onBack }}
        status={<DeliverableStatus tone="frozen" label="Figé le 6 févr. · dans v0.1.0" />}
        search={<input aria-label="Rechercher dans Données" />}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Rendez-vous" })).toBeTruthy();
    expect(screen.getByText("rendez_vous")).toBeTruthy();
    expect(screen.getByText("Figé le 6 févr. · dans v0.1.0").className).toContain(
      "ko-deliverable-status--frozen",
    );
    // No padlock (ux-rules.md): a frozen deliverable is `verified`.
    expect(screen.getByText("verified")).toBeTruthy();
    expect(screen.queryByText("lock")).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Retour au groupe" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("shows a sheet's rows and its table, a reference in the accent", async () => {
    const { container } = render(
      <DeliverableSheet
        label="Fiche de Rendez-vous"
        rows={[
          { label: "Domaine", value: "Réservations" },
          { label: "Rôle", value: "Un rendez-vous pris par une cliente" },
        ]}
        table={{
          title: "Champs",
          columns: ["Champ", "Type", "Obligatoire", "Note"],
          rows: [
            ["id", "uuid", "Oui", "Clé"],
            ["cliente_id", "→ clientes", "Oui", ""],
          ],
        }}
      />,
    );
    expect(screen.getByText("Domaine").tagName).toBe("DT");
    expect(screen.getByText("Réservations").tagName).toBe("DD");
    expect(screen.getByRole("heading", { name: "Champs" })).toBeTruthy();
    expect(screen.getByText("cliente_id").className).toBe("ko-deliverable-sheet__key");
    expect(screen.getByText("→ clientes").className).toBe("ko-deliverable-sheet__reference");
    expect(screen.getByText("uuid").className).toBe("");
    expect(isReference("  → creneaux")).toBe(true);
    expect(isReference("texte")).toBe(false);
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

  it("leaves out an empty sheet's parts", () => {
    const { container } = render(<DeliverableSheet label="Fiche" rows={[]} table={null} />);
    expect(container.querySelector("dl")).toBeNull();
    expect(container.querySelector("table")).toBeNull();
  });

  it("shows the exact file, or says it is not in the repository yet", () => {
    const { rerender } = render(
      <DeliverableCode
        title="YAML · ce qui est dans le dépôt"
        code={"id: rendez_vous\ntitle: Rendez-vous\n"}
        missing="Pas encore dans le dépôt."
      />,
    );
    expect(screen.getByRole("heading", { name: "YAML · ce qui est dans le dépôt" })).toBeTruthy();
    expect(document.querySelector("pre code")?.textContent).toBe(
      "id: rendez_vous\ntitle: Rendez-vous\n",
    );
    rerender(<DeliverableCode title="YAML" code={null} missing="Pas encore dans le dépôt." />);
    expect(screen.getByText("Pas encore dans le dépôt.")).toBeTruthy();
    expect(document.querySelector("pre")).toBeNull();
  });

  it("switches between the sheet and the YAML", async () => {
    const onChange = vi.fn();
    render(
      <DeliverableViewSwitch
        label="Affichage"
        sheet="Fiche"
        yaml="YAML"
        value="sheet"
        onChange={onChange}
      />,
    );
    const choice = screen.getByRole("radiogroup", { name: "Affichage" });
    expect(choice.className).toContain("ko-segmented--bar");
    await userEvent.setup().click(screen.getByRole("radio", { name: "YAML" }));
    expect(onChange).toHaveBeenCalledWith("yaml");
  });

  it("picks a section from the narrow window's picker", async () => {
    const onChange = vi.fn();
    render(
      <DeliverableSectionPicker
        label="Section"
        value="tables"
        options={[
          { value: "diagram", label: "Diagramme" },
          { value: "tables", label: "Tables" },
        ]}
        onChange={onChange}
      />,
    );
    const picker = screen.getByRole("combobox", { name: "Section" });
    expect((picker as HTMLSelectElement).value).toBe("tables");
    await userEvent.setup().selectOptions(picker, "diagram");
    expect(onChange).toHaveBeenCalledWith("diagram");
  });
});

describe("a deliverable's summary (KO-1307)", () => {
  const points = [
    { title: "Ce qui est gardé", text: "Le nom et les rendez-vous de chaque cliente." },
    { title: "Où", text: "Sur des serveurs en France." },
  ];

  it("shows the client its title, lead, the information line, the points as terms, and the footer", async () => {
    const { container } = render(
      <DeliverableClientSummary
        title="Vos données"
        lead="Ce que le site garde sur vos clientes."
        info="Pour information : vous n’avez rien à valider ici."
        label="Les points du résumé"
        points={points}
        footer="Résumé en clair écrit par Koklo."
        actions={<button type="button">Voir le document complet</button>}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Vos données" })).toBeTruthy();
    expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual([
      "Ce qui est gardé",
      "Où",
    ]);
    expect(screen.getByText("Pour information : vous n’avez rien à valider ici.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voir le document complet" })).toBeTruthy();
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
  });

  it("shows the team one card a point", () => {
    render(<DeliverableSummaryCards label="Les points du résumé" points={points} />);
    const list = screen.getByRole("list", { name: "Les points du résumé" });
    expect(
      within(list)
        .getAllByRole("heading")
        .map((heading) => heading.textContent),
    ).toEqual(["Ce qui est gardé", "Où"]);
  });
});

describe("deliverable stylesheet", () => {
  it("shows the section picker only in a window too narrow for the sidebar's words", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const css = readFileSync(join(import.meta.dirname, "../styles/deliverable.css"), "utf8");
    expect(css).toMatch(/\.ko-deliverable-picker \{\s*display: none;/);
    const narrow = css.slice(css.indexOf("@container (inline-size < 620px)"));
    expect(narrow).toMatch(/\.ko-deliverable-picker \{\s*display: block;/);
  });
});
