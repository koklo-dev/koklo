import type { ReactNode } from "react";
import { cx } from "../class-names.ts";

/**
 * text: plain text, cut with an ellipsis. version: a version number in the mono face ("v0.1.0").
 * id: an identifier in the mono face ("F-003"). Cells take text, not icons: what a person creates has no icon.
 */
export type ColumnKind = "text" | "version" | "id" | "number";

export interface TableColumn<Row> {
  id: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  kind?: ColumnKind;
  /** CSS width, such as "120px" or "20%". */
  width?: string;
}

export interface TableProps<Row> {
  /** Accessible name of the table. */
  label: string;
  columns: TableColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /**
   * Makes each row open its item. The first column becomes a button that covers the whole row, so the row is
   * reachable with the keyboard and announced as a button by screen readers.
   */
  onRowClick?: (row: Row) => void;
  /** Shown instead of the table when there is no row: a table is never shown with its headers alone. */
  empty?: ReactNode;
  className?: string;
}

export function Table<Row>({
  label,
  columns,
  rows,
  rowKey,
  onRowClick,
  empty,
  className,
}: TableProps<Row>) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div className={cx("ko-table", className)}>
      <table aria-label={label}>
        <colgroup>
          {columns.map((column) => (
            <col key={column.id} style={column.width ? { width: column.width } : undefined} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.id} scope="col">
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className={onRowClick ? "ko-table__row--clickable" : undefined}>
              {columns.map((column, index) => (
                <td key={column.id} className={`ko-table__cell--${column.kind ?? "text"}`}>
                  {onRowClick && index === 0 ? (
                    <button
                      type="button"
                      className="ko-table__row-action"
                      onClick={() => onRowClick(row)}
                    >
                      {column.cell(row)}
                    </button>
                  ) : (
                    column.cell(row)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
