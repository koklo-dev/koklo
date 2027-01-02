import { Button, Icon } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useEffect } from "react";
import {
  BOX,
  type ClientTrial,
  H1,
  H2,
  type Messages,
  MUTED,
  NARROW,
  ROW,
  RoundButton,
  type TrialsGroup,
  typing,
  UnclearButton,
} from "./trials-parts.tsx";

const STEP: CSSProperties = {
  display: "flex",
  alignItems: "baseline",
  gap: 20,
  minBlockSize: 45.5,
  boxSizing: "border-box",
  padding: "11.25px 18px",
  borderBlockEnd: "1px solid var(--ko-border)",
  marginBlockEnd: -1,
  fontSize: 15,
  lineHeight: 1.45,
};
const ANSWER: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
  boxSizing: "border-box",
  marginBlockStart: 17.5,
  padding: "15px 18px",
  borderRadius: 16,
  background: "var(--ko-blue-bg)",
  fontSize: 15,
  lineHeight: 1.45,
};
/** Her two answers: their words sit a pixel higher than the shared button's (board FinMarieEssai). */
const ANSWER_BUTTON: CSSProperties = { paddingBlockEnd: 2 };
const EXPECTED: CSSProperties = {
  display: "flex",
  alignItems: "baseline",
  gap: 10,
  margin: 0,
  fontSize: 15,
  lineHeight: "28px",
};

/**
 * Her words once she sent a return, and the answer that follows its class (board FinMarieEssaiReponse, KO-1006): the
 * team looks at it, corrects it, noted it for the next version, or fixed it; and the team's note when it wrote one.
 */
export function AnswerBox({
  answer,
  m,
}: {
  answer: NonNullable<ClientTrial["answer"]>;
  m: Messages;
}) {
  return (
    <div style={ANSWER}>
      <p style={{ margin: 0, overflowWrap: "anywhere" }}>
        <strong style={{ fontWeight: 600 }}>{m["acceptance.client.wrote"]()}</strong>{" "}
        {m["acceptance.client.wroteWords"]({ words: answer.words })}
      </p>
      <p style={MUTED}>{m["acceptance.client.answer"]({ kind: answer.kind })}</p>
      {answer.note ? <p style={{ ...MUTED, overflowWrap: "anywhere" }}>{answer.note}</p> : null}
    </div>
  );
}

/**
 * A trial (board FinMarieEssai): its place in its group and its state, the previous and next trials (keys k and j), its
 * title and minutes, her words and the team's answer once she sent a return (KO-1006), "Comment faire" numbered from 1,
 * "Ce qui doit se passer" checked, then `Ça marche`, `Ça ne marche pas` (KO-1006) and `Un mot pas clair ?`. `before`
 * holds what comes above the steps (that the answers no longer change).
 */
export function TrialPage({
  group,
  index,
  canTry,
  busy,
  onBack,
  onOpen,
  onAsk,
  onWorks,
  onNotWorks,
  before,
  m,
}: {
  group: TrialsGroup;
  /** Its place in the group, from 0. */
  index: number;
  /** She may answer now: `acceptance.clientTry` and the campaign still open. */
  canTry: boolean;
  /** Her answer is being saved. */
  busy: boolean;
  onBack(): void;
  onOpen(index: number): void;
  onAsk(): void;
  onWorks(): void;
  /** Opens "Ça ne marche pas" (KO-1006). */
  onNotWorks(): void;
  before?: ReactNode;
  m: Messages;
}) {
  const trial = group.trials[index];
  const previous = index > 0 ? index - 1 : null;
  const next = index < group.trials.length - 1 ? index + 1 : null;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typing(event)) return;
      if (event.key === "k" && previous !== null) onOpen(previous);
      if (event.key === "j" && next !== null) onOpen(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previous, next, onOpen]);
  if (!trial) return null;
  return (
    <div style={{ ...NARROW, display: "flex", flexDirection: "column" }}>
      <div style={{ ...ROW, marginBlockStart: -2 }}>
        <RoundButton
          icon="chevron_left"
          directional
          label={m["acceptance.client.backTo"]({ group: group.title })}
          onClick={onBack}
        />
        <span
          style={{
            ...MUTED,
            fontSize: 14,
            flex: "1 1 200px",
            marginInlineStart: -2,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {m["acceptance.client.position"]({
            index: index + 1,
            total: group.trials.length,
            group: group.title,
          })}
          {` · ${m["acceptance.client.trialState"]({ state: trial.state })}`}
        </span>
        <RoundButton
          icon="keyboard_arrow_up"
          label={m["acceptance.client.previous"]()}
          shortcut="k"
          disabled={previous === null}
          onClick={() => previous !== null && onOpen(previous)}
        />
        <RoundButton
          icon="keyboard_arrow_down"
          label={m["acceptance.client.next"]()}
          shortcut="j"
          disabled={next === null}
          onClick={() => next !== null && onOpen(next)}
        />
      </div>
      <h1 style={{ ...H1, fontSize: 30, marginBlockStart: 23 }}>{trial.title}</h1>
      <p style={{ ...MUTED, fontSize: 17, lineHeight: 1.5, marginBlockStart: 10 }}>
        {m["acceptance.client.duration"]({ minutes: trial.minutes })}
      </p>
      {before}
      {trial.answer ? <AnswerBox answer={trial.answer} m={m} /> : null}
      {trial.steps.length > 0 ? (
        <>
          <h2 style={{ ...H2, marginBlockStart: 18 }}>{m["acceptance.client.how"]()}</h2>
          <ol style={{ ...BOX, marginBlockStart: 10 }}>
            {trial.steps.map((text, at) => (
              // Two steps may read the same: the place is the key, and the list never reorders here.
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of steps
              <li key={at} style={STEP}>
                <span aria-hidden="true" style={{ ...MUTED, fontSize: 14, minInlineSize: 12 }}>
                  {at + 1}
                </span>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <h2 style={{ ...H2, marginBlockStart: 18 }}>{m["acceptance.client.expected"]()}</h2>
      <ul style={{ margin: "5px 0 0", padding: 0, listStyle: "none" }}>
        {trial.expected.map((text, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of lines
          <li key={at} style={EXPECTED}>
            <Icon name="check" size={16} style={{ flex: "none", color: "var(--ko-muted)" }} />
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <div style={{ ...ROW, gap: 8, flexWrap: "wrap", marginBlockStart: 15, paddingInlineEnd: 10 }}>
        {canTry ? (
          <>
            <Button
              variant="primary"
              icon="check"
              disabled={busy}
              onClick={onWorks}
              style={ANSWER_BUTTON}
            >
              {m["acceptance.client.works"]()}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={onNotWorks}
              style={{ ...ANSWER_BUTTON, fontWeight: 500 }}
            >
              {m["acceptance.client.notWorks"]()}
            </Button>
          </>
        ) : null}
        <span style={{ marginInlineStart: "auto" }}>
          <UnclearButton m={m} onAsk={onAsk} />
        </span>
      </div>
    </div>
  );
}
