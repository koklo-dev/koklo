import { DELIVERABLE_LOOKS, type ReviewableDeliverable, type ReviewGroups } from "@koklo/kit";
import { ModuleTile } from "@koklo/shell";
import {
  Button,
  DEFAULT_PER_PAGE,
  EmptyState,
  Icon,
  Pagination,
  paginate,
  SkeletonList,
  Table,
  useFormat,
} from "@koklo/ui";
import type { ReactNode } from "react";
import type { ReviewLine } from "../../operations/overview.ts";
import { leadOf, type Messages, nameOf, paginationLabels } from "./labels.ts";
import {
  chevronColumn,
  LoadFailed,
  NoResults,
  PageHeader,
  Progress,
  ProposalsTable,
  type ReviewItem,
} from "./parts.tsx";
import { DONE_BANNER, ELLIPSIS, FIT, MUTED, PAGE, STRONG } from "./styles.ts";

export type ReviewGroup = ReviewGroups["groups"][number];

/** "Relu" (green), "En cours", "À relire" (amber): a group's state in the Review. */
const GROUP_STATES = {
  reviewed: { label: "review.groupState.reviewed", color: "var(--ko-green-text)" },
  inProgress: { label: "review.groupState.inProgress", color: "var(--ko-text)" },
  toReview: { label: "review.groupState.toReview", color: "var(--ko-amber-text)" },
} as const;

export const groupStateOf = (group: ReviewGroup): keyof typeof GROUP_STATES =>
  group.toReview === 0 ? "reviewed" : group.reviewed > 0 ? "inProgress" : "toReview";

const HALF_LOWER = { position: "relative", insetBlockStart: 0.5 } as const;

/** Everything is reviewed: how, and the deliverable can be frozen (board FinRelectureFin). */
function DoneBanner({
  id,
  review,
  version,
  onOpen,
  m,
}: {
  id: ReviewableDeliverable;
  review: ReviewGroups;
  version: string;
  onOpen: (() => void) | undefined;
  m: Messages;
}) {
  return (
    <div role="status" style={DONE_BANNER}>
      {/* The icon and the text half a pixel lower than the button, where the board draws them. */}
      <span style={{ ...HALF_LOWER, display: "flex", color: "var(--ko-green-text)" }}>
        <Icon name="task_alt" size={22} />
      </span>
      <span style={{ ...HALF_LOWER, flex: "1 1 240px", display: "flex", flexDirection: "column" }}>
        <strong style={{ ...STRONG, fontSize: 15 }}>
          {m["review.done.title"]({
            total: review.total,
            accepted: review.accepted,
            modified: review.modified,
          })}
        </strong>
        <span style={{ ...MUTED, fontSize: 14 }}>
          {m["review.done.text"]({ deliverable: id, version })}
        </span>
      </span>
      {onOpen ? (
        <Button variant="primary" trailingIcon="arrow_forward" onClick={onOpen}>
          {m["review.done.open"]({ deliverable: id })}
        </Button>
      ) : null}
    </div>
  );
}

/** The groups holding a proposal, ten a page, each with what is reviewed and its state. */
function GroupsTable({
  groups,
  page,
  onPage,
  onOpen,
  m,
}: {
  groups: readonly ReviewGroup[];
  page: number;
  onPage(page: number): void;
  onOpen(group: string): void;
  m: Messages;
}) {
  const view = paginate(groups.length, page);
  return (
    <>
      <div style={FIT}>
        <Table
          className="ko-table--list ko-table--stack"
          label={m["review.groups.table"]()}
          rows={groups.slice((view.page - 1) * DEFAULT_PER_PAGE, view.page * DEFAULT_PER_PAGE)}
          rowKey={(group) => group.id}
          onRowClick={(group) => onOpen(group.id)}
          columns={[
            {
              id: "group",
              header: m["review.groups.colGroup"](),
              cell: (group) => (
                <span
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    lineHeight: 1.35,
                    paddingBlock: "1px",
                  }}
                >
                  <strong style={{ ...ELLIPSIS, ...STRONG }}>{group.title}</strong>
                  <span style={{ ...MUTED, ...ELLIPSIS, fontSize: 14 }}>{group.description}</span>
                </span>
              ),
            },
            {
              id: "reviewed",
              header: m["review.groups.colReviewed"](),
              width: "166px",
              cell: (group) => (
                <span style={{ ...MUTED, fontSize: 14 }}>
                  {m["review.groups.reviewedOf"]({ reviewed: group.reviewed, total: group.total })}
                </span>
              ),
            },
            {
              id: "state",
              header: m["review.groups.colState"](),
              width: "146px",
              cell: (group) => {
                const state = GROUP_STATES[groupStateOf(group)];
                return (
                  <strong style={{ ...STRONG, fontSize: 14, color: state.color }}>
                    {m[state.label]()}
                  </strong>
                );
              },
            },
            chevronColumn<ReviewGroup>(m),
          ]}
        />
      </div>
      {/* Closer to the table than the page's gap, where the boards draw it. */}
      <div style={{ marginBlockStart: -2 }}>
        <Pagination
          total={view.total}
          page={view.page}
          onPageChange={onPage}
          labels={paginationLabels(m, m["review.groups.pages"]())}
          formatRange={(range) => m["review.page.range"](range)}
        />
      </div>
    </>
  );
}

/**
 * A deliverable's page in the Review (boards FinRelectureFonctionnel, FinRelectureFin): back to every review, its title,
 * how much is reviewed and when Koklo proposed, the green bar, the search, then the groups (or what the words found)
 * and, once nothing is left, the banner that says how it was reviewed. A deliverable whose module gives no groups shows
 * its counts only.
 */
export function DeliverablePage({
  id,
  line,
  version,
  review,
  failed,
  onRetry,
  page,
  onPage,
  query,
  onClear,
  onAsk,
  onBack,
  onGroup,
  onItem,
  onOpenDeliverable,
  search,
  m,
}: {
  id: ReviewableDeliverable;
  line: ReviewLine;
  version: string;
  /** What the module gives of its groups; undefined while it is read, or when it gives none. */
  review: ReviewGroups | undefined;
  failed: boolean;
  onRetry(): void;
  page: number;
  onPage(page: number): void;
  query: string;
  onClear(): void;
  onAsk(): void;
  onBack(): void;
  onGroup(group: string): void;
  onItem(item: ReviewItem): void;
  /** Opens the deliverable's own app; absent when the person cannot. */
  onOpenDeliverable: (() => void) | undefined;
  search: ReactNode;
  m: Messages;
}) {
  const format = useFormat();
  const counts = review ?? line;
  const header = (
    <PageHeader
      title={nameOf(m, id)}
      lead={leadOf(m, counts, counts.proposedAt, format)}
      back={m["review.page.back"]()}
      onBack={onBack}
      search={line.groups ? search : undefined}
    />
  );
  if (!line.groups) return <div style={PAGE}>{header}</div>;
  const body = () => {
    if (failed && !review) return <LoadFailed onRetry={onRetry} m={m} />;
    if (!review) return <SkeletonList label={m["review.load.loading"]()} />;
    if (query) {
      if (review.itemTotal === 0)
        return <NoResults query={query} onClear={onClear} onAsk={onAsk} m={m} />;
      return (
        <>
          <p role="status" style={{ ...MUTED, fontSize: 15 }}>
            {m["review.search.found"]({ count: review.itemTotal, query })}
          </p>
          <ProposalsTable
            items={review.items}
            total={review.itemTotal}
            page={review.page}
            onPage={onPage}
            onOpen={onItem}
            m={m}
          />
        </>
      );
    }
    if (review.total === 0) {
      const look = DELIVERABLE_LOOKS[id];
      return (
        <EmptyState
          visual={<ModuleTile color={look.color} icon={look.icon} size={56} iconSize={30} />}
          title={m["review.empty.title"]()}
          description={m["review.empty.text"]()}
        />
      );
    }
    return (
      <>
        {review.toReview === 0 ? (
          <DoneBanner id={id} review={review} version={version} onOpen={onOpenDeliverable} m={m} />
        ) : null}
        <GroupsTable groups={review.groups} page={page} onPage={onPage} onOpen={onGroup} m={m} />
      </>
    );
  };
  return (
    <div style={{ ...PAGE, gap: 16 }}>
      {header}
      {review && review.total > 0 ? (
        <Progress
          reviewed={review.reviewed}
          total={review.total}
          label={m["review.page.progress"]()}
        />
      ) : null}
      {failed && review ? <LoadFailed onRetry={onRetry} m={m} /> : null}
      {body()}
    </div>
  );
}
