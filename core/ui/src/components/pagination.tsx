import { cx } from "../class-names.ts";
import { DEFAULT_PER_PAGE, paginate } from "../pagination/paginate.ts";
import { Icon } from "./icon.tsx";

export interface PaginationRange {
  from: number;
  to: number;
  total: number;
}

export interface PaginationLabels {
  /** Name of the navigation landmark, such as "Pagination des critères". */
  navigation: string;
  previous: string;
  next: string;
  /** Accessible name of a page button, such as "Page 3". */
  page: (page: number) => string;
}

export interface PaginationProps {
  total: number;
  page: number;
  onPageChange: (page: number) => void;
  perPage?: number;
  /** Text of the position on the left, from the message catalog: "11–20 sur 24". */
  formatRange: (range: PaginationRange) => string;
  labels: PaginationLabels;
  className?: string;
}

/**
 * Pagination at the bottom of a table: the position on the left; previous, at most 7 page numbers and next on the
 * right. The current page is ink, never purple. No infinite scroll anywhere.
 */
export function Pagination({
  total,
  page,
  onPageChange,
  perPage = DEFAULT_PER_PAGE,
  formatRange,
  labels,
  className,
}: PaginationProps) {
  const view = paginate(total, page, perPage);
  return (
    <nav aria-label={labels.navigation} className={cx("ko-pagination", className)}>
      <span className="ko-pagination__range" aria-live="polite">
        {formatRange({ from: view.from, to: view.to, total: view.total })}
      </span>
      <span className="ko-pagination__pages">
        <button
          type="button"
          className="ko-pagination__step"
          aria-label={labels.previous}
          aria-disabled={!view.hasPrevious}
          onClick={() => view.hasPrevious && onPageChange(view.page - 1)}
        >
          <Icon name="chevron_left" directional />
        </button>
        {view.items.map((item) =>
          item.kind === "gap" ? (
            <span key={item.key} className="ko-pagination__gap" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={item.page}
              type="button"
              className="ko-pagination__page"
              aria-label={labels.page(item.page)}
              aria-current={item.page === view.page ? "page" : undefined}
              onClick={() => item.page !== view.page && onPageChange(item.page)}
            >
              {item.page}
            </button>
          ),
        )}
        <button
          type="button"
          className="ko-pagination__step"
          aria-label={labels.next}
          aria-disabled={!view.hasNext}
          onClick={() => view.hasNext && onPageChange(view.page + 1)}
        >
          <Icon name="chevron_right" directional />
        </button>
      </span>
    </nav>
  );
}
