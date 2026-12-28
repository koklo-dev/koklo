import { DELIVERABLE_LOOKS, type ReviewableDeliverable } from "@koklo/kit";
import { ModuleTile } from "@koklo/shell";
import { Icon } from "@koklo/ui";
import { type CSSProperties, useId } from "react";
import { type CardState, cardStateOf, opensPage } from "../../domain/cards.ts";
import type { ReviewLine, ReviewOverview } from "../../operations/overview.ts";
import { type Messages, nameOf } from "./labels.ts";
import { CARD, CARD_HEAD, CARD_LINES, CARD_NAME, GRID, H1, HEADING, LEAD, PAGE } from "./styles.ts";

const STATE_LINE: CSSProperties = { fontSize: 15, fontWeight: 600 };
const DETAIL: CSSProperties = { fontSize: 14, color: "var(--ko-muted)" };

/** What a card says on its two lines, from its state. */
function linesOf(m: Messages, line: ReviewLine, state: CardState, version: string) {
  switch (state) {
    case "to_review":
      return [
        m["review.card.toReview"]({ count: line.toReview }),
        m["review.card.proposed"]({ total: line.total, reviewed: line.reviewed }),
      ] as const;
    case "reviewed":
      return [
        m["review.card.allReviewed"](),
        m["review.card.allReviewedDetail"]({ total: line.total }),
      ] as const;
    case "dismissed":
      return [m["review.card.dismissed"]({ version }), m["review.card.dismissedDetail"]()] as const;
    default:
      return [m["review.card.nothing"](), m["review.card.nothingDetail"]()] as const;
  }
}

function Card({
  line,
  version,
  onOpen,
  m,
}: {
  line: ReviewLine;
  version: string;
  onOpen: (id: ReviewableDeliverable) => void;
  m: Messages;
}) {
  const state = cardStateOf(line);
  const [first, second] = linesOf(m, line, state, version);
  const opens = opensPage(line);
  const look = DELIVERABLE_LOOKS[line.id];
  return (
    <li>
      <button
        type="button"
        style={{ ...CARD, cursor: opens ? "pointer" : "default" }}
        // A deliverable that does not take part yet opens nothing.
        aria-disabled={opens ? undefined : true}
        onClick={opens ? () => onOpen(line.id) : undefined}
      >
        <span style={CARD_HEAD}>
          <ModuleTile color={look.color} icon={look.icon} size={44} iconSize={24} />
          <span style={CARD_NAME}>{nameOf(m, line.id)}</span>
          {opens ? (
            <Icon name="chevron_right" size={20} directional style={{ color: "var(--ko-muted)" }} />
          ) : null}
        </span>
        <span style={CARD_LINES}>
          <span
            style={{
              ...STATE_LINE,
              color: state === "to_review" ? "var(--ko-amber-text)" : "var(--ko-muted)",
            }}
          >
            {first}
          </span>
          <span style={DETAIL}>{second}</span>
        </span>
      </button>
    </li>
  );
}

/** The Review's home (boards FinRelecture, FinRelectureAccueilMilieu): the sentence, then one card per deliverable. */
export function ReviewHome({
  overview,
  onOpen,
  m,
}: {
  overview: ReviewOverview;
  onOpen: (id: ReviewableDeliverable) => void;
  m: Messages;
}) {
  const titleId = useId();
  return (
    <div style={PAGE}>
      <div style={HEADING}>
        <h1 id={titleId} style={H1}>
          {m["review.home.title"]()}
        </h1>
        <p style={LEAD}>
          {overview.toReview > 0
            ? m["review.home.waiting"]({ count: overview.toReview })
            : m["review.home.nothing"]()}
        </p>
      </div>
      <ul style={GRID} aria-labelledby={titleId}>
        {overview.deliverables.map((line) => (
          <Card key={line.id} line={line} version={overview.version.number} onOpen={onOpen} m={m} />
        ))}
      </ul>
    </div>
  );
}
