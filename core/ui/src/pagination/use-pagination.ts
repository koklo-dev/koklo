import { useEffect, useMemo, useState } from "react";
import { DEFAULT_PER_PAGE, paginate } from "./paginate.ts";

/**
 * Slices `rows` into pages. Changing the rows (a filter, a search) brings the list back to page 1, as the rules ask.
 * Spread `pagination` into <Pagination> with the labels and the range formatter.
 */
export function usePagination<Row>(rows: readonly Row[], perPage = DEFAULT_PER_PAGE) {
  const [page, setPage] = useState(1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new list of rows means a new search or filter.
  useEffect(() => setPage(1), [rows]);
  const view = paginate(rows.length, page, perPage);
  const pageRows = useMemo(
    () => rows.slice((view.page - 1) * perPage, view.page * perPage),
    [rows, view.page, perPage],
  );
  return {
    rows: pageRows,
    pagination: { total: rows.length, page: view.page, perPage, onPageChange: setPage },
  };
}
