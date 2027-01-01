import type { ReviewGroups } from "@koklo/kit";
import { Button, Icon, Pagination, SearchField, SearchNoResults, Table } from "@koklo/ui";
import type { ReactNode } from "react";
import { type Messages, paginationLabels, shownId } from "./labels.ts";
import {
  ACTIONS,
  ELLIPSIS,
  FIT,
  H1,
  HEADING,
  LEAD,
  MUTED,
  NUMBER,
  ROUND_BUTTON,
  STRONG,
  TITLE_ROW,
  TRACK,
} from "./styles.ts";

export type ReviewItem = ReviewGroups["items"][number];

/** Back, the title and the line under it; the actions and the search on the right (boards FinRelecture*). */
export function PageHeader({
  title,
  lead,
  back,
  onBack,
  actions,
  search,
}: {
  title: string;
  lead: string;
  /** The back button's name. */
  back: string;
  onBack(): void;
  actions?: ReactNode;
  search?: ReactNode;
}) {
  return (
    <div style={TITLE_ROW}>
      <button
        type="button"
        style={{ ...ROUND_BUTTON, position: "relative", insetBlockStart: -1 }}
        aria-label={back}
        title={back}
        onClick={onBack}
      >
        <Icon name="chevron_left" directional />
      </button>
      <div style={{ ...HEADING, flex: "1 1 280px", minInlineSize: 0 }}>
        <h1 style={H1}>{title}</h1>
        <p style={LEAD}>{lead}</p>
      </div>
      {actions || search ? (
        <div style={ACTIONS}>
          {actions}
          {search}
        </div>
      ) : null}
    </div>
  );
}

/** The green bar of what is reviewed. */
export function Progress({
  reviewed,
  total,
  label,
}: {
  reviewed: number;
  total: number;
  label: string;
}) {
  const share = total > 0 ? reviewed / total : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={reviewed}
      style={TRACK}
    >
      <div
        style={{
          blockSize: "100%",
          inlineSize: `${share * 100}%`,
          borderRadius: 3,
          background: "var(--ko-green)",
        }}
      />
    </div>
  );
}

/** "Rechercher" in the page's header; "/" focuses it. It finds proposals only. */
export function ReviewSearch({
  value,
  onChange,
  focusOnMount,
  m,
}: {
  value: string;
  onChange(value: string): void;
  focusOnMount: boolean;
  m: Messages;
}) {
  return (
    <SearchField
      value={value}
      onChange={(next) => onChange(next.slice(0, 200))}
      focusOnMount={focusOnMount}
      label={m["review.search.label"]()}
      placeholder={m["review.search.label"]()}
      clearLabel={m["review.search.clear"]()}
    />
  );
}

/** The last column of a list: the row opens. */
export const chevronColumn = <Row,>(m: Messages) => ({
  id: "open",
  header: <span className="ko-visually-hidden">{m["review.group.colOpen"]()}</span>,
  width: "50px",
  cell: (_: Row) => (
    <Icon name="chevron_right" size={20} directional className="ko-table__chevron" />
  ),
});

/** "À relire" (amber), "Acceptée", "Modifiée" (green): a proposal's state, its word and colour. */
const STATES = {
  to_review: { label: "review.state.toReview", color: "var(--ko-amber-text)" },
  accepted: { label: "review.state.accepted", color: "var(--ko-green-text)" },
  modified: { label: "review.state.modified", color: "var(--ko-green-text)" },
} as const satisfies Record<ReviewItem["state"], { label: keyof Messages; color: string }>;

/**
 * The number column: as wide as the boards draw it for `F-004`, wider for an engine deliverable's keys (`rendez_vous`,
 * KO-1306) so that none is cut.
 */
const numberWidth = (items: readonly ReviewItem[]): string => {
  const keys = items.filter((item) => item.id.includes(".")).map((item) => shownId(item.id));
  if (keys.length === 0) return "102px";
  return `${Math.max(102, Math.ceil(60 + 8.5 * Math.max(...keys.map((key) => key.length))))}px`;
};

/** The proposals of a group, or those the words found (board FinRelectureGroupe), ten a page. */
export function ProposalsTable({
  items,
  total,
  page,
  onPage,
  onOpen,
  offset = 0,
  pagesOffset = 0,
  m,
}: {
  /** Pixels between the table and its pages, beyond the page's gap (negative: closer). */
  pagesOffset?: number;
  /** Pixels between what stands above and the table, beyond the page's gap. */
  offset?: number;
  items: readonly ReviewItem[];
  total: number;
  page: number;
  onPage(page: number): void;
  onOpen(item: ReviewItem): void;
  m: Messages;
}) {
  return (
    <>
      <div style={{ ...FIT, marginBlockStart: offset }}>
        <Table
          className="ko-table--list ko-table--stack"
          label={m["review.group.table"]()}
          rows={items}
          rowKey={(item) => item.id}
          onRowClick={onOpen}
          columns={[
            {
              id: "number",
              header: m["review.group.colNumber"](),
              width: numberWidth(items),
              cell: (item) => <span style={NUMBER}>{shownId(item.id)}</span>,
            },
            {
              id: "proposal",
              header: m["review.group.colProposal"](),
              cell: (item) => (
                <span
                  title={[item.title, item.summary].filter(Boolean).join(" · ")}
                  style={{ ...ELLIPSIS, display: "block" }}
                >
                  <strong style={STRONG}>{item.title}</strong>
                  {item.summary ? (
                    <span style={{ ...MUTED, fontSize: 14 }}> · {item.summary}</span>
                  ) : null}
                </span>
              ),
            },
            {
              id: "type",
              header: m["review.group.colType"](),
              width: "126px",
              cell: () => <span style={{ ...MUTED, fontSize: 14 }}>{m["review.kind.new"]()}</span>,
            },
            {
              id: "state",
              header: m["review.group.colState"](),
              width: "126px",
              cell: (item) => (
                <strong style={{ ...STRONG, fontSize: 14, color: STATES[item.state].color }}>
                  {m[STATES[item.state].label]()}
                </strong>
              ),
            },
            chevronColumn<ReviewItem>(m),
          ]}
        />
      </div>
      <div style={{ marginBlockStart: pagesOffset }}>
        <Pagination
          total={total}
          page={page}
          onPageChange={onPage}
          labels={paginationLabels(m, m["review.group.pages"]())}
          formatRange={(range) => m["review.page.range"](range)}
        />
      </div>
    </>
  );
}

/** Nothing the words find, with the search kept: clear it, or ask Koklo. */
export function NoResults({
  query,
  onClear,
  onAsk,
  m,
}: {
  query: string;
  onClear(): void;
  onAsk(): void;
  m: Messages;
}) {
  return (
    <div role="status" style={{ flex: 1, display: "grid", placeContent: "center" }}>
      <SearchNoResults
        title={m["review.search.none"]({ query })}
        description={m["review.search.noneLead"]()}
        askLabel={m["review.search.ask"]()}
        onAsk={onAsk}
        clearLabel={m["review.search.clear"]()}
        onClear={onClear}
      />
    </div>
  );
}

/** What was asked could not be read, with a retry. */
export function LoadFailed({ onRetry, m }: { onRetry(): void; m: Messages }) {
  return (
    <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span>{m["review.load.failed"]()}</span>
      <Button size="sm" onClick={onRetry}>
        {m["review.load.retry"]()}
      </Button>
    </div>
  );
}
