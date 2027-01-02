import { WindowBreadcrumb } from "@koklo/shell";
import { Button, Icon, IconButton, SkeletonList, useFormat } from "@koklo/ui";
import { type CSSProperties, useEffect } from "react";
import type { TrialRead } from "../../operations/trial.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { ReturnClass } from "./classify.tsx";
import { usePageRead } from "./read.ts";
import { ALERT, CENTER, H1, LEAD, NOTICE_TITLE, SECTION_TITLE } from "./styles.ts";
import { clientName } from "./words.ts";

/** The board stops the trial's cards at 960 px. */
const COLUMN: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 18,
  maxInlineSize: 960,
};
const HEAD_ROW: CSSProperties = { display: "flex", alignItems: "center", gap: 14 };
const TITLES: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  minInlineSize: 0,
};
const ANSWER: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 12,
  boxSizing: "border-box",
  padding: "15px 16px 13px",
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
};
const AVATAR: CSSProperties = {
  flex: "none",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  inlineSize: 32,
  blockSize: 32,
  borderRadius: 16,
  // The client's avatar tone, as her own in the top bar (teal).
  background: "var(--ko-app-cyan-to)",
  color: "#ffffff",
  fontSize: 12,
  fontWeight: 600,
};
const LINE: CSSProperties = {
  display: "flex",
  alignItems: "baseline",
  gap: 10,
  margin: 0,
  fontSize: 15,
  lineHeight: "28px",
};

/**
 * One trial of the client, as the team reads it (board FinRecetteAnomalie, KO-1006): its key, group and when she played
 * it; what she answered, her words and her capture; the return's class with its ticket or Koklo's card to classify it
 * (KO-1007); what should happen.
 */
export function TrialView({
  trial,
  campaignLabel,
  onCampaign,
  onGroup,
  onReturns,
  onRead,
  m,
}: {
  trial: string;
  campaignLabel: string;
  onCampaign(): void;
  onGroup(id: string): void;
  /** Opened from the returns (board FinRecetteClasser): the trail and the back button lead there; null otherwise. */
  onReturns: (() => void) | null;
  /** Tells the window the trial's group once read, so its line stays current in the sidebar. */
  onRead(group: string): void;
  m: Messages;
}) {
  const format = useFormat();
  const { state, reload } = usePageRead<TrialRead>("acceptance.trial", { trial, capture: true });
  const data = state.kind === "read" ? state.data : undefined;
  useEffect(() => {
    if (data) onRead(data.group.id);
  }, [data, onRead]);
  const trail = (
    <WindowBreadcrumb
      label={m["acceptance.trail.label"]()}
      items={[
        ...(onReturns
          ? [{ id: "returns", label: m["acceptance.trail.returns"](), onSelect: onReturns }]
          : [
              { id: "campaign", label: campaignLabel, onSelect: onCampaign },
              ...(data
                ? [{ id: "group", label: data.group.title, onSelect: () => onGroup(data.group.id) }]
                : []),
            ]),
        { id: "trial", label: data?.trial.key ?? trial },
      ]}
    />
  );
  if (state.kind === "loading") {
    return (
      <>
        {trail}
        <SkeletonList label={m["acceptance.load.loading"]()} />
      </>
    );
  }
  if (state.kind === "failed" || !data) {
    return (
      <>
        {trail}
        {state.kind === "failed" && state.key === "acceptance.error.noTrial" ? (
          <div style={CENTER}>
            <h1 style={NOTICE_TITLE}>{m["acceptance.trial.notFound"]()}</h1>
            <Button variant="primary" onClick={onCampaign}>
              {m["acceptance.group.back"]()}
            </Button>
          </div>
        ) : (
          <div role="alert" style={ALERT}>
            <span>{m["acceptance.trial.failed"]()}</span>
            <Button onClick={reload}>{m["acceptance.load.retry"]()}</Button>
          </div>
        )}
      </>
    );
  }
  const client = clientName(m, data.client);
  const played = data.trial.playedAt
    ? m["acceptance.trial.played"]({
        client,
        date: format.date(data.trial.playedAt, { day: "numeric", month: "short" }),
      })
    : m["acceptance.trial.notPlayed"]({ client });
  const answer = data.return && data.trial.state !== "works" ? data.return : null;
  return (
    <div style={COLUMN}>
      {trail}
      <div style={HEAD_ROW}>
        <IconButton
          icon="chevron_left"
          directional
          variant="outline"
          label={
            onReturns
              ? m["acceptance.returns.back"]()
              : m["acceptance.trial.back"]({ group: data.group.title })
          }
          onClick={() => (onReturns ? onReturns() : onGroup(data.group.id))}
        />
        <div style={TITLES}>
          <h1 style={H1}>{m["acceptance.group.trial"]({ client, title: data.trial.title })}</h1>
          <p style={LEAD}>{[data.trial.key, data.group.title, played].join(" · ")}</p>
        </div>
      </div>
      {data.trial.state === "works" ? (
        <div style={ANSWER}>
          <p style={{ margin: 0, fontSize: 15 }}>{m["acceptance.trial.works"]({ client })}</p>
        </div>
      ) : answer ? (
        <div style={ANSWER}>
          {answer.by ? (
            <span aria-hidden="true" style={AVATAR}>
              {answer.by.initials}
            </span>
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", minInlineSize: 0 }}>
            <p style={{ ...LEAD, fontSize: 14, lineHeight: "19px" }}>
              {m["acceptance.trial.wrote"]({ client })}
            </p>
            <p
              style={{ margin: 0, fontSize: 16, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
            >
              {answer.words}
            </p>
            {answer.capture ? (
              <img
                src={`data:${answer.capture.type};base64,${answer.capture.data}`}
                alt={m["acceptance.trial.capture"]({ client })}
                style={{
                  maxInlineSize: "100%",
                  maxBlockSize: 360,
                  marginBlockStart: 10,
                  borderRadius: 10,
                }}
              />
            ) : null}
          </div>
        </div>
      ) : null}
      {answer && data.classification ? (
        <ReturnClass detail={data.classification} client={client} onDone={reload} m={m} />
      ) : null}
      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        <h2 style={SECTION_TITLE}>{m["acceptance.trial.expected"]()}</h2>
        <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
          {data.trial.expected.map((text, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of lines
            <li key={at} style={LINE}>
              <Icon name="check" size={16} style={{ flex: "none", color: "var(--ko-muted)" }} />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
