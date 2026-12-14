import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Badge } from "./badge.tsx";
import { Table, type TableColumn } from "./table.tsx";

interface Feature {
  id: string;
  name: string;
  version: string;
  change: "new" | "changed";
}

const rows: Feature[] = [
  { id: "F-001", name: "Réserver un créneau", version: "v0.1.0", change: "new" },
  { id: "F-004", name: "Recevoir un rappel par SMS", version: "v0.1.0", change: "changed" },
];

const columns: TableColumn<Feature>[] = [
  { id: "name", header: "Fonctionnalité", cell: (row) => row.name },
  { id: "id", header: "Id", kind: "id", cell: (row) => row.id, width: "96px" },
  { id: "version", header: "Version", kind: "version", cell: (row) => row.version },
  {
    id: "change",
    header: "Changement",
    cell: (row) => <Badge tone={row.change}>{row.change}</Badge>,
  },
];

describe("Table", () => {
  it("renders headers, a Version column in the mono face and badges", () => {
    render(
      <Table label="Fonctionnalités" columns={columns} rows={rows} rowKey={(row) => row.id} />,
    );
    const table = screen.getByRole("table", { name: "Fonctionnalités" });
    expect(screen.getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Fonctionnalité",
      "Id",
      "Version",
      "Changement",
    ]);
    expect(table.querySelector(".ko-table__cell--version")?.textContent).toBe("v0.1.0");
    expect(screen.getByText("changed").className).toContain("ko-badge--changed");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("opens a row by click or keyboard through one button per row", async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    render(
      <Table
        label="Fonctionnalités"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        onRowClick={open}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Réserver un créneau" }));
    expect(open).toHaveBeenCalledWith(rows[0]);
    await user.tab();
    expect(document.activeElement?.textContent).toBe("Recevoir un rappel par SMS");
    await user.keyboard("{Enter}");
    expect(open).toHaveBeenLastCalledWith(rows[1]);
  });

  it("shows the empty state instead of headers alone", () => {
    render(
      <Table
        label="Fonctionnalités"
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        empty={<p>Pas encore de fonctionnalités</p>}
      />,
    );
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("Pas encore de fonctionnalités")).toBeTruthy();
  });
});
