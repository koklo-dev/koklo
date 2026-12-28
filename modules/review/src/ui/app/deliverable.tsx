import type { ReviewableDeliverable } from "@koklo/kit";
import { Icon } from "@koklo/ui";
import type { ReviewLine } from "../../operations/overview.ts";
import { type Messages, nameOf } from "./labels.ts";
import { H1, HEADING, LEAD, PAGE, ROUND_BUTTON } from "./styles.ts";

/**
 * A deliverable's page in the Review: back to every review, its title and how much is reviewed. KO-502 adds the progress
 * bar, the search and the groups of the Functional spec.
 */
export function DeliverablePage({
  id,
  line,
  onBack,
  m,
}: {
  id: ReviewableDeliverable;
  line: ReviewLine;
  onBack: () => void;
  m: Messages;
}) {
  const counts = { reviewed: line.reviewed, total: line.total };
  return (
    <div style={PAGE}>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <button
          type="button"
          style={ROUND_BUTTON}
          aria-label={m["review.page.back"]()}
          title={m["review.page.back"]()}
          onClick={onBack}
        >
          <Icon name="chevron_left" directional />
        </button>
        <div style={{ ...HEADING, minInlineSize: 0 }}>
          <h1 style={H1}>{nameOf(m, id)}</h1>
          <p style={LEAD}>
            {line.total > 0 && line.toReview === 0
              ? m["review.page.allReviewed"](counts)
              : m["review.page.counts"](counts)}
          </p>
        </div>
      </div>
    </div>
  );
}
