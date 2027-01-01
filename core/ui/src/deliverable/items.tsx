import {
  Pagination,
  type PaginationLabels,
  type PaginationRange,
} from "../components/pagination.tsx";
import { Table, type TableColumn } from "../components/table.tsx";
import { chevronColumn } from "./groups.tsx";

/** How a cell reads: the item's name (semibold), a key or an address (mono), or a second line (muted). */
export type DeliverableCellKind = "name" | "mono" | "text";

export interface DeliverableItemsColumn<Row> {
  id: string;
  header: string;
  kind?: DeliverableCellKind;
  /** CSS width (`180px`, `30%`); the column shares what is left when left out. */
  width?: string;
  cell: (row: Row) => string;
}

export interface DeliverableItemsLabels {
  /** The table's accessible name (`Tables de Réservations`). */
  table: string;
  /** The hidden header of the chevron's column (`Ouvrir`). */
  open: string;
  /** `1–2 sur 2`. */
  range: (range: PaginationRange) => string;
  pagination: PaginationLabels;
}

export interface DeliverableItemsProps<Row> {
  columns: readonly DeliverableItemsColumn<Row>[];
  /** The rows of the page shown (the operation pages them, 8 a page). */
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  onOpen: (row: Row) => void;
  total: number;
  page: number;
  perPage: number;
  onPage: (page: number) => void;
  labels: DeliverableItemsLabels;
}

/**
 * A page of a group's items (boards FinDonneesGroupe, FinTechniqueEnv): the section's columns, every cell on one line
 * cut with an ellipsis, a row opening the item's page, and the pager under it.
 */
export function DeliverableItems<Row>({
  columns,
  rows,
  rowKey,
  onOpen,
  total,
  page,
  perPage,
  onPage,
  labels,
}: DeliverableItemsProps<Row>) {
  const table: TableColumn<Row>[] = [
    ...columns.map(
      (column): TableColumn<Row> => ({
        id: column.id,
        header: column.header,
        ...(column.width ? { width: column.width } : {}),
        cell: (row) => (
          <span className={`ko-deliverable-cell--${cellClass(column.kind)}`}>
            {column.cell(row)}
          </span>
        ),
      }),
    ),
    chevronColumn(labels.open),
  ];
  return (
    <div className="ko-deliverable-list">
      <Table
        className="ko-table--stack"
        label={labels.table}
        columns={table}
        rows={rows}
        rowKey={rowKey}
        onRowClick={onOpen}
      />
      <Pagination
        total={total}
        page={page}
        perPage={perPage}
        onPageChange={onPage}
        formatRange={labels.range}
        labels={labels.pagination}
      />
    </div>
  );
}

const cellClass = (kind: DeliverableCellKind | undefined) =>
  kind === "name" ? "name" : kind === "mono" ? "mono" : "secondary";
