import type { KokloSuggestion } from "@koklo/contract";
import { Thread } from "../koklo/thread.tsx";
import type { ChatMessage } from "../koklo/use-koklo-chat.ts";
import { useMessages } from "../lib/i18n.tsx";
import "../koklo/koklo.css";
import { type DemoSpec, demoProposalMessages } from "./shell-demo-functional.ts";

export const demoSpecOf = (value: string | null): DemoSpec =>
  value === "written" || value === "writing" || value === "reviewed" || value === "frozen"
    ? value
    : "empty";

const noop = () => undefined;

/** Koklo's panel once its proposal is written (board FinCadrageEssentiel): the real thread and its field. */
function DemoThread({ messages = demoProposalMessages }: { messages?: ChatMessage[] }) {
  return (
    <div className="ko-koklo-chat" data-koklo-chat>
      <Thread
        projectId="portail"
        conversationId={undefined}
        initialMessages={messages}
        context={() => undefined}
        expanded={false}
        onStarted={noop}
        onFinished={noop}
        hasPage={false}
        focusRequest={0}
      />
    </div>
  );
}

/** The `koklo` prop of the demo's shell, on the written Functional spec only. */
export const demoFunctionalKoklo = (open: string | null, spec: string | null) =>
  open === "functional" && spec === "written" ? { koklo: <DemoThread /> } : {};

/**
 * Koklo beside the Review (board FinKokloACoteRelecture, KO-505): Awa asked why Koklo proposed these features; the
 * answer comes from the reasons, with its two chips, one a reply and one a change prepared as a card.
 */
function DemoReviewThread() {
  const m = useMessages();
  const suggestions: KokloSuggestion[] = [
    {
      label: m["web.devShell.koklo.review.show"](),
      say: m["web.devShell.koklo.review.show"](),
      operation: null,
    },
    {
      label: m["web.devShell.koklo.review.accept"](),
      say: null,
      operation: {
        id: "functional.acceptGroup",
        summary: m["web.devShell.koklo.review.acceptSummary"](),
        effect: "write",
        input: { projectId: "portail", group: "reservation" },
      },
    },
  ];
  const messages = [
    {
      id: "demo-why",
      role: "user",
      parts: [{ type: "text", text: m["web.devShell.koklo.review.question"]() }],
    },
    {
      id: "demo-because",
      role: "assistant",
      parts: [
        { type: "text", text: m["web.devShell.koklo.review.answer"]() },
        {
          type: "tool-koklo_suggest",
          toolCallId: "demo-suggest",
          state: "output-available",
          output: { status: "done", output: { suggestions, dropped: 0 } },
        },
      ],
    },
  ] as ChatMessage[];
  return <DemoThread messages={messages} />;
}

/** The `koklo` prop of the demo's shell on the Review with `koklo=why` (FinKokloACoteRelecture). */
export const demoReviewKoklo = (open: string | null, koklo: string | null) =>
  open === "review" && koklo === "why" ? { koklo: <DemoReviewThread /> } : {};
