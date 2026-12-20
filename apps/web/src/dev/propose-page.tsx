import { PROPOSAL_OVER_LIMIT_REASON, type ProposalOutput } from "@koklo/kit";
import { ProposalDialog } from "@koklo/ui";
import { useState } from "react";
import { useMessages } from "../lib/i18n.tsx";
import { useProposalLabels } from "../lib/proposal-labels.ts";

/**
 * /dev/propose, development only: the shared "Propose with Koklo" dialog without an API, as FinIdeeProposition shows
 * it. `?theme=dark` forces the dark variant, otherwise the browser's scheme decides. The run answers with a fixed proposal (three cards, a question, what Koklo
 * left aside, and the notice of a source left out); accepting a card does nothing.
 */
export function ProposePage() {
  const m = useMessages();
  // The dialog mounts inside the page so that it takes its theme.
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const labels = useProposalLabels();
  const theme =
    new URLSearchParams(window.location.search).get("theme") === "dark" ? "dark" : "system";
  const card = (n: 1 | 2 | 3) => ({
    id: String(n),
    title: m[`web.devPropose.card${n}.title`](),
    body: m[`web.devPropose.card${n}.body`](),
    why: m[`web.devPropose.card${n}.why`](),
    accept: { operation: "idea.updatePage", input: {} },
  });
  const answer: ProposalOutput = {
    status: "proposal",
    message: null,
    depth: "essential",
    items: [card(1), card(2), card(3)],
    questions: [m["web.devPropose.question1"]()],
    leftOut: [
      { title: m["web.devPropose.leftOut1"](), reason: PROPOSAL_OVER_LIMIT_REASON },
      { title: m["web.devPropose.leftOut2"](), reason: m["web.devPropose.leftOut2.reason"]() },
    ],
    notices: [m["web.devPropose.notice"]()],
  };
  return (
    <main
      ref={setContainer}
      className="ko-surface"
      data-theme={theme}
      style={{ minHeight: "100dvh" }}
    >
      <ProposalDialog
        open
        container={container}
        onOpenChange={() => {}}
        labels={labels}
        context={m["web.devPropose.context"]()}
        sources={[
          { id: "need", label: m["web.devPropose.source.need"](), text: "need" },
          { id: "audience", label: m["web.devPropose.source.audience"](), text: "audience" },
        ]}
        run={() => Promise.resolve(answer)}
        accept={() => Promise.resolve()}
      />
    </main>
  );
}
