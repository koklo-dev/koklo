import { WindowBreadcrumb } from "@koklo/shell";
import { Button, Icon, IconButton, SkeletonList, useFormat } from "@koklo/ui";
import { type CSSProperties, useEffect } from "react";
import type { TrialRead } from "../../operations/trial.ts";
import type { Messages } from "./acceptance-screen.tsx";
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
const BANNER: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  boxSizing: "border-box",
  minBlockSize: 69,
  padding: "12px 18px",
  borderRadius: 16,
};
const LINE: CSSProperties = {
  display: "flex",
  alignItems: "baseline",
  gap: 10,
  margin: 0,
  fontSize: 15,
  lineHeight: "28px",
};

/** The class's banner: its words, its tone and its glyph (board FinRecetteAnomalie: a blocking defect, red, the bug). */
const LOOK = {
  to_classify: { background: "var(--ko-sunken)", color: "var(--ko-text)", icon: "help" },
  blocking: { background: "var(--ko-red-bg)", color: "var(--ko-red-text)", icon: "bug_report" },
  minor: { background: "var(--ko-amber-bg)", color: "var(--ko-amber-text)", icon: "bug_report" },
  change: { background: "var(--ko-blue-bg)", color: "var(--ko-blue-text)", icon: "lightbulb" },
} as const;

/**
 * One trial of the client, as the team reads it (board FinRecetteAnomalie, KO-1006): its key, group and when she played
 * it; what she answered, her words and her capture; the return's class (its ticket and reason come with KO-1007); what
 * should happen.
 */
export function TrialView({
  trial,
  campaignLabel,
  onCampaign,
  onGroup,
  onRead,
  m,
}: {
  trial: string;
  campaignLabel: string;
  onCampaign(): void;
  onGroup(id: string): void;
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
        { id: "campaign", label: campaignLabel, onSelect: onCampaign },
        ...(data
          ? [{ id: "group", label: data.group.title, onSelect: () => onGroup(data.group.id) }]
          : []),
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
  const look = answer ? LOOK[answer.class] : null;
  return (
    <div style={COLUMN}>
      {trail}
      <div style={HEAD_ROW}>
        <IconButton
          icon="chevron_left"
          directional
          variant="outline"
          label={m["acceptance.trial.back"]({ group: data.group.title })}
          onClick={() => onGroup(data.group.id)}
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
      {answer && look ? (
        <div role="note" style={{ ...BANNER, background: look.background }}>
          <Icon name={look.icon} size={20} style={{ color: look.color, flex: "none" }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <strong style={{ fontSize: 15, fontWeight: 600 }}>
              {m["acceptance.trial.class"]({ class: answer.class })}
            </strong>
            <span style={{ fontSize: 14 }}>
              {m["acceptance.trial.classLead"]({ class: answer.class })}
            </span>
          </div>
        </div>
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
