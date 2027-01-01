import { Icon } from "../components/icon.tsx";
import {
  Pagination,
  type PaginationLabels,
  type PaginationRange,
} from "../components/pagination.tsx";
import { Table, type TableColumn } from "../components/table.tsx";
import { usePagination } from "../pagination/use-pagination.ts";

export interface DeliverableGroupRow {
  id: string;
  title: string;
  description: string;
  count: number;
}

export interface DeliverableGroupsLabels {
  /** The table's accessible name (`Groupes de Tables`). */
  table: string;
  /** Column headers: `Groupe`, `Contenu`, `Éléments`. */
  group: string;
  content: string;
  count: string;
  /** The hidden header of the chevron's column (`Ouvrir`). */
  open: string;
  /** `1–4 sur 4`. */
  range: (range: PaginationRange) => string;
  pagination: PaginationLabels;
}

export interface DeliverableGroupsProps {
  groups: readonly DeliverableGroupRow[];
  labels: DeliverableGroupsLabels;
  onOpen: (id: string) => void;
  /** Groups a page shows; 10 by default, as every list (ux-rules.md). */
  perPage?: number;
}

/**
 * A section's groups (board FinDonneesTables): name, description and count, each row opening its items. One page says
 * only where it stands (`1–4 sur 4`); more pages bring the pager.
 */
export function DeliverableGroups({ groups, labels, onOpen, perPage }: DeliverableGroupsProps) {
  const { rows, pagination } = usePagination(groups, perPage);
  const columns: TableColumn<DeliverableGroupRow>[] = [
    {
      id: "group",
      header: labels.group,
      width: "32%",
      cell: (row) => <span className="ko-deliverable-cell--name">{row.title}</span>,
    },
    {
      id: "content",
      header: labels.content,
      cell: (row) => <span className="ko-deliverable-cell--secondary">{row.description}</span>,
    },
    {
      id: "count",
      header: labels.count,
      width: "120px",
      cell: (row) => <span className="ko-deliverable-cell--secondary">{row.count}</span>,
    },
    chevronColumn(labels.open),
  ];
  return (
    <div className="ko-deliverable-list ko-deliverable-list--groups">
      <Table
        className="ko-table--stack"
        label={labels.table}
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        onRowClick={(row) => onOpen(row.id)}
      />
      {pagination.total > pagination.perPage ? (
        <Pagination {...pagination} formatRange={labels.range} labels={labels.pagination} />
      ) : (
        <span className="ko-pagination__range">
          {labels.range({ from: rows.length ? 1 : 0, to: rows.length, total: rows.length })}
        </span>
      )}
    </div>
  );
}

/** The last column of a list whose rows open a page: a chevron, for the eye only. */
export function chevronColumn<Row>(header: string): TableColumn<Row> {
  return {
    id: "open",
    header: <span className="ko-visually-hidden">{header}</span>,
    width: "48px",
    cell: () => <Icon name="chevron_right" directional className="ko-deliverable-cell__chevron" />,
  };
}
