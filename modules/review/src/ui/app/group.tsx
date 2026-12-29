import type { ReviewGroups } from "@koklo/kit";
import { Button, SkeletonList } from "@koklo/ui";
import type { ReactNode } from "react";
import type { ReviewGroup } from "./deliverable.tsx";
import type { Messages } from "./labels.ts";
import { LoadFailed, NoResults, PageHeader, ProposalsTable, type ReviewItem } from "./parts.tsx";
import { PAGE } from "./styles.ts";

/**
 * A group's page in the Review (board FinRelectureGroupe): its title, description and what is reviewed, its proposals
 * ten a page, and `Accepter les N` for the N still to review, absent when none is left or for who may not accept.
 */
export function GroupPage({
  group,
  review,
  loading,
  failed,
  onRetry,
  query,
  onClear,
  onAsk,
  onPage,
  onBack,
  back,
  onItem,
  onAccept,
  accepting,
  said,
  search,
  m,
}: {
  group: ReviewGroup;
  /** The proposals read for this group; undefined while they are. */
  review: ReviewGroups | undefined;
  /** The proposals shown are another group's, or another page's: they are being read. */
  loading: boolean;
  failed: boolean;
  onRetry(): void;
  query: string;
  onClear(): void;
  onAsk(): void;
  onPage(page: number): void;
  onBack(): void;
  /** The back button's name. */
  back: string;
  onItem(item: ReviewItem): void;
  /** Absent for who may not accept. */
  onAccept: (() => void) | undefined;
  accepting: boolean;
  /** What accepting gave: done, or refused and why. */
  said: { readonly text: string; readonly refused: boolean } | null;
  search: ReactNode;
  m: Messages;
}) {
  const counts = m["review.page.counts"]({ reviewed: group.reviewed, total: group.total });
  const lead = group.description ? `${group.description} · ${counts}` : counts;
  const body = () => {
    if (failed && !review) return <LoadFailed onRetry={onRetry} m={m} />;
    if (!review || loading) return <SkeletonList label={m["review.load.loading"]()} />;
    if (query && review.itemTotal === 0) {
      return <NoResults query={query} onClear={onClear} onAsk={onAsk} m={m} />;
    }
    return (
      <ProposalsTable
        items={review.items}
        total={review.itemTotal}
        page={review.page}
        onPage={onPage}
        onOpen={onItem}
        offset={0.7}
        pagesOffset={-0.7}
        m={m}
      />
    );
  };
  return (
    <div style={{ ...PAGE, gap: 16 }}>
      <PageHeader
        title={group.title}
        lead={lead}
        back={back}
        onBack={onBack}
        actions={
          onAccept && group.toReview > 0 ? (
            <Button variant="primary" disabled={accepting} onClick={onAccept}>
              {m["review.group.accept"]({ count: group.toReview })}
            </Button>
          ) : null
        }
        search={search}
      />
      {said?.refused ? (
        <p role="alert" style={{ margin: 0 }}>
          {said.text}
        </p>
      ) : null}
      <p role="status" className="ko-visually-hidden">
        {said && !said.refused ? said.text : ""}
      </p>
      {failed && review ? <LoadFailed onRetry={onRetry} m={m} /> : null}
      {body()}
    </div>
  );
}
