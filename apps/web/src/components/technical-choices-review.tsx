"use client";

import {
  Button,
  InlineAlert,
  ProposalDetail,
  ProposalReview,
  type ProposalReviewItem,
  Skeleton,
} from "@koklo/ui";
import { useEffect, useState } from "react";
import { acceptableOf, type ChoiceRow, choiceOperationsOf } from "../lib/choices-review.ts";
import { technicalSubtitleOf, technicalTitleOf } from "../lib/proposal-technical.ts";
import { bulkBlockOf } from "../lib/stack-bulk.ts";
import {
  acceptChoicesText,
  BULK_BEHIND,
  BULK_EMPTY_TEXT,
  BULK_EMPTY_TITLE,
  BULK_ERROR,
  BULK_LOADING,
  CHOICES_HINT,
  CHOICES_NO_OPTION,
  choicesSummary,
  STACK_LAYER_LABELS,
  STACK_LAYERS,
} from "../lib/technical-labels.ts";
import { type ChoicesReviewModel, useChoicesReview } from "../lib/use-choices-review.ts";
import { WRITTEN_PHASES } from "../lib/use-feature-submit.ts";
import { BULK_OWNER } from "../lib/use-stack-bulk.ts";
import { useOpenStackChoices } from "../lib/use-technical-data.ts";
import type { TechnicalPageModel } from "../lib/use-technical-page.ts";
import { VALIDATED_WARNING } from "./domain-form-sheet.tsx";
import { ErrorNotice } from "./error-notice.tsx";
import { WriteFailure } from "./saved-notice.tsx";
import { ReviewStackChoice } from "./technical-review-choice.tsx";
import { TechnicalProposalContent } from "./technical-review-content.tsx";

type Head = NonNullable<TechnicalPageModel["head"]>;

const itemOf = ({ choice, proposal }: ChoiceRow): ProposalReviewItem => ({
  id: choice.specId,
  ref: choice.specId,
  title: technicalTitleOf(proposal),
  subtitle: technicalSubtitleOf(proposal),
  status: proposal.status,
});

const countsOf = (rows: readonly ChoiceRow[]) => {
  const count = (status: string) => rows.filter((row) => row.proposal.status === status).length;
  return {
    total: rows.length,
    accepted: count("accepted"),
    rejected: count("rejected"),
    pending: count("pending"),
  };
};

/** Un groupe par couche ; en volume, le filtre « À relire » masque les choix décidés. */
function groupsOf(rows: readonly ChoiceRow[], pendingOnly: boolean) {
  return STACK_LAYERS.flatMap((layer) => {
    const own = rows.filter((row) => row.choice.layer === layer);
    if (own.length === 0) return [];
    const shown = pendingOnly ? own.filter((row) => row.proposal.status === "pending") : own;
    return [
      {
        key: layer,
        label: STACK_LAYER_LABELS[layer],
        counts: countsOf(own),
        matching: shown.length,
        items: shown.map(itemOf),
      },
    ];
  });
}

/** Envoi d'un seul lot, comme la sélection groupée ; la relecture se ferme dès qu'il est écrit. */
function useChoicesSave(page: TechnicalPageModel, head: Head, rows: readonly ChoiceRow[]) {
  const { write, bulk, url } = page;
  const [sent, setSent] = useState(false);
  const operations = choiceOperationsOf(rows);
  const mine = sent && write.meta?.owner === BULK_OWNER;
  const written = mine && WRITTEN_PHASES.includes(write.phase);
  const { closeChoices } = url;
  useEffect(() => {
    if (written) closeChoices();
  }, [written, closeChoices]);
  const saving = mine && write.busy;
  const behind = head.status === "ready" ? bulk.blocked : BULK_BEHIND;
  const over = operations.length > 0 ? bulkBlockOf(operations.length) : null;
  const reason = saving ? null : (behind ?? over);
  const ready = operations.length > 0 && !reason && write.phase !== "failed";
  return {
    saving,
    reason,
    onSave: ready
      ? () => {
          setSent(true);
          bulk.submit(head, operations);
        }
      : undefined,
  };
}

/** Sous le bandeau : validation annulée, échec, raison d'un enregistrement impossible, acceptation d'un coup. */
function Notice({
  page,
  review,
  reason,
}: {
  page: TechnicalPageModel;
  review: ChoicesReviewModel;
  reason: string | null;
}) {
  const acceptable = acceptableOf(review.rows).length;
  return (
    <div className="flex flex-col items-start gap-2 px-4 pt-3 empty:hidden md:px-7">
      {page.deliverable === "validated" ? (
        <InlineAlert variant="warning" icon="info" role="note">
          {VALIDATED_WARNING}
        </InlineAlert>
      ) : null}
      <WriteFailure write={page.write} role={page.role} onReopen={() => undefined} />
      {reason ? <p className="text-caption text-muted-foreground">{reason}</p> : null}
      {acceptable > 1 ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          icon="done_all"
          className="max-md:h-11"
          onClick={() => review.acceptAll()}
        >
          {acceptChoicesText(acceptable)}
        </Button>
      ) : null}
    </div>
  );
}

function Detail({ review }: { review: ChoicesReviewModel }) {
  const row = review.selected;
  if (!row) return null;
  const { choice, proposal, option } = row;
  return (
    <ProposalDetail
      key={choice.specId}
      item={itemOf(row)}
      why={choice.why}
      onDecide={review.decide}
    >
      <TechnicalProposalContent
        proposal={proposal}
        review={{
          pick: option,
          choice:
            proposal.status === "rejected" ? null : (
              <ReviewStackChoice
                proposal={proposal}
                pick={option}
                onPick={(value) => review.pick(choice.specId, value)}
                later={false}
                hint={CHOICES_HINT}
              />
            ),
        }}
      />
      {review.refused === choice.specId ? (
        <InlineAlert variant="warning" icon="info" role="alert">
          {CHOICES_NO_OPTION}
        </InlineAlert>
      ) : null}
    </ProposalDetail>
  );
}

function Review({ page, head }: { page: TechnicalPageModel; head: Head }) {
  const list = useOpenStackChoices(page.projectId, head.commitSha);
  const review = useChoicesReview(list.choices);
  const [filter, setFilter] = useState<"pending" | "all">("pending");
  const { saving, reason, onSave } = useChoicesSave(page, head, review.rows);
  const counts = countsOf(review.rows);
  const leave = () => {
    page.write.dismiss();
    page.url.closeChoices();
  };
  if (list.failed) {
    return (
      <div className="p-4 md:px-7">
        <ErrorNotice onRetry={list.retry}>{BULK_ERROR}</ErrorNotice>
      </div>
    );
  }
  if (counts.total === 0) {
    if (!list.complete) {
      return (
        <div role="status" aria-busy="true" className="p-4 md:p-7">
          <span className="sr-only">{BULK_LOADING}</span>
          <Skeleton className="h-40 rounded-xl" />
        </div>
      );
    }
    return (
      <div className="flex flex-col items-start gap-3 p-4 md:p-7">
        <p className="text-section-title">{BULK_EMPTY_TITLE}</p>
        <p className="text-meta text-muted-foreground">{BULK_EMPTY_TEXT}</p>
        <Button type="button" variant="outline" onClick={leave}>
          Quitter la relecture
        </Button>
      </div>
    );
  }
  const grouped = counts.total > 30;
  return (
    <ProposalReview
      counts={counts}
      groups={groupsOf(review.rows, grouped && filter === "pending")}
      filter={filter}
      onFilterChange={setFilter}
      selectedId={review.selected?.choice.specId}
      onSelect={review.select}
      onDecide={review.decide}
      onAcceptGroup={(key) =>
        review.acceptAll(review.rows.filter((row) => row.choice.layer === key))
      }
      {...(onSave ? { onSave } : {})}
      saving={saving}
      onLeave={leave}
      summaryText={choicesSummary(counts)}
      groupNote="Groupés par couche"
      notice={<Notice page={page} review={review} reason={reason} />}
    >
      <Detail review={review} />
    </ProposalReview>
  );
}

/** « Relire N choix à trancher » (TK-115f) : la vue de relecture, appliquée aux choix enregistrés. */
export function TechnicalChoicesReview({ page }: { page: TechnicalPageModel }) {
  return page.head ? <Review page={page} head={page.head} /> : null;
}
