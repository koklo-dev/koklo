/** Rows per page by default; dense tables may offer 25 or 50 (docs/guides/ux-rules.md). */
export const DEFAULT_PER_PAGE = 10;

/** At most this many entries (numbers and gaps) between "previous" and "next". */
export const MAX_PAGE_ITEMS = 7;

export type PageItem = { kind: "page"; page: number } | { kind: "gap"; key: string };

export interface PageWindow {
  /** The current page, clamped between 1 and `pageCount`. */
  page: number;
  pageCount: number;
  /** 1-based index of the first row shown, 0 when there is no row. */
  from: number;
  /** 1-based index of the last row shown. */
  to: number;
  total: number;
  hasPrevious: boolean;
  hasNext: boolean;
  items: PageItem[];
}

/** Page numbers to show: all of them up to 7, otherwise the first, the last and the neighbours of the current one. */
export function pageItems(page: number, pageCount: number): PageItem[] {
  if (pageCount <= MAX_PAGE_ITEMS) {
    return Array.from({ length: pageCount }, (_, i) => ({ kind: "page", page: i + 1 }));
  }
  const first = Math.max(2, Math.min(page - 1, pageCount - 4));
  const last = Math.min(pageCount - 1, Math.max(page + 1, 5));
  const items: PageItem[] = [{ kind: "page", page: 1 }];
  if (first > 2) items.push({ kind: "gap", key: "gap-start" });
  for (let n = first; n <= last; n++) items.push({ kind: "page", page: n });
  if (last < pageCount - 1) items.push({ kind: "gap", key: "gap-end" });
  items.push({ kind: "page", page: pageCount });
  return items;
}

/** Everything a pagination bar needs, from the number of rows and the requested page. */
export function paginate(total: number, page: number, perPage = DEFAULT_PER_PAGE): PageWindow {
  const safeTotal = Math.max(0, Math.floor(total));
  const size = Math.max(1, Math.floor(perPage));
  const pageCount = Math.max(1, Math.ceil(safeTotal / size));
  const current = Math.min(pageCount, Math.max(1, Math.floor(page) || 1));
  const from = safeTotal === 0 ? 0 : (current - 1) * size + 1;
  return {
    page: current,
    pageCount,
    from,
    to: Math.min(safeTotal, current * size),
    total: safeTotal,
    hasPrevious: current > 1,
    hasNext: current < pageCount,
    items: pageItems(current, pageCount),
  };
}
