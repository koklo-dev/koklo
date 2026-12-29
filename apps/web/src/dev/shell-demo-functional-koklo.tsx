import { Thread } from "../koklo/thread.tsx";
import "../koklo/koklo.css";
import { type DemoSpec, demoProposalMessages } from "./shell-demo-functional.ts";

export const demoSpecOf = (value: string | null): DemoSpec =>
  value === "written" || value === "writing" || value === "reviewed" || value === "frozen"
    ? value
    : "empty";

const noop = () => undefined;

/** Koklo's panel once its proposal is written (board FinCadrageEssentiel): the real thread and its field. */
function DemoThread() {
  return (
    <div className="ko-koklo-chat" data-koklo-chat>
      <Thread
        projectId="portail"
        conversationId={undefined}
        initialMessages={demoProposalMessages}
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
