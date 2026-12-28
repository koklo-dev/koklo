import { useShell } from "@koklo/shell";
import { Button } from "@koklo/ui";
import { useState } from "react";
import { callOperation } from "../lib/api.ts";
import { useMessages } from "../lib/i18n.tsx";
import { useProposalErrorText } from "../lib/proposal-labels.ts";

/** What tells an open Functional window that a run started (`modules/functional`, same name). */
const PROPOSAL_EVENT = "koklo:functional-proposal";

/** `functional.propose` from Koklo's panel: what to carry on, on the project the panel is about. */
function useCarryOn() {
  const { openApp } = useShell();
  const errorText = useProposalErrorText();
  const m = useMessages();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<string>();
  const carryOn = async (projectId: string, input: object): Promise<boolean> => {
    setBusy(true);
    setFailure(undefined);
    try {
      await callOperation("functional.propose", { projectId, ...input });
      setSent(true);
      window.dispatchEvent(new Event(PROPOSAL_EVENT));
      openApp("functional");
      return true;
    } catch (error) {
      setFailure(errorText(error) ?? m["web.koklo.functional.failed"]());
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, sent, failure, carryOn };
}

/** "Aller plus loin" and "C'est suffisant" under Koklo's message (board FinCadrageEssentiel). */
export function FunctionalNext({
  projectId,
  runId,
  onNote,
}: {
  projectId: string;
  runId: string;
  onNote(text: string): void;
}) {
  const m = useMessages();
  const { busy, sent, failure, carryOn } = useCarryOn();
  const [enough, setEnough] = useState(false);
  if (sent || enough) return null;
  return (
    <>
      <div className="ko-chat-suggestions">
        <button
          type="button"
          className="ko-chat-chip"
          disabled={busy}
          onClick={() => void carryOn(projectId, { mode: "further", runId })}
        >
          {m["web.koklo.functional.further"]()}
        </button>
        <button
          type="button"
          className="ko-chat-chip"
          disabled={busy}
          onClick={() => {
            setEnough(true);
            onNote(m["web.koklo.functional.enoughNote"]());
          }}
        >
          {m["web.koklo.functional.enough"]()}
        </button>
      </div>
      {failure ? <p role="alert">{failure}</p> : null}
    </>
  );
}

/** Koklo's two or three questions, each answered if the person wants, then the proposal. */
export function FunctionalQuestions({
  projectId,
  runId,
  questions,
  onNote,
}: {
  projectId: string;
  runId: string;
  questions: readonly string[];
  onNote(text: string): void;
}) {
  const m = useMessages();
  const { busy, sent, failure, carryOn } = useCarryOn();
  const [answers, setAnswers] = useState<readonly string[]>(() => questions.map(() => ""));
  if (sent) return null;
  return (
    <form
      className="ko-chat-questions"
      onSubmit={(event) => {
        event.preventDefault();
        void carryOn(projectId, { mode: "resume", runId, answers }).then((started) => {
          if (started) onNote(m["web.koklo.functional.answerSent"]());
        });
      }}
    >
      {questions.map((question, index) => (
        <label key={question}>
          <span>{question}</span>
          <input
            value={answers[index] ?? ""}
            maxLength={1000}
            autoComplete="off"
            onChange={(event) =>
              setAnswers((all) => all.map((one, at) => (at === index ? event.target.value : one)))
            }
          />
        </label>
      ))}
      <Button type="submit" variant="koklo" size="sm" disabled={busy}>
        {m["web.koklo.functional.answer"]()}
      </Button>
      {failure ? <p role="alert">{failure}</p> : null}
    </form>
  );
}
