import { useModuleHost } from "@koklo/shell";
import { Button, Icon, IconButton, Segmented, useFormat } from "@koklo/ui";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import type { ClassificationRead } from "../../operations/returns-list.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { ERROR, INPUT } from "./styles.ts";

type Detail = ClassificationRead;
type FollowUp = Detail["return"]["followUp"];

/** Koklo's card (board FinRecetteClasser): violet, its sparkle, its proposal, the three classes and the one action. */
const CARD: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
  boxSizing: "border-box",
  padding: "16px 18px 16px 18px",
  borderRadius: 16,
  background: "var(--ko-koklo-bg)",
};
const CARD_HEAD: CSSProperties = { display: "flex", alignItems: "center", gap: 8 };
const CARD_TITLE: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600 };
const CARD_LEAD: CSSProperties = {
  margin: "2px 0 0",
  fontSize: 14,
  lineHeight: 1.5,
  color: "var(--ko-muted)",
};
const ACTIONS: CSSProperties = {
  marginBlockStart: 2,
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 10,
};
const BANNER: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 15,
  boxSizing: "border-box",
  minBlockSize: 69,
  padding: "13px 18px 11px 19px",
  borderRadius: 16,
};

/** The class's banner: its tone and its glyph (board FinRecetteAnomalie: a blocking defect, red, the bug). */
const LOOK = {
  to_classify: { background: "var(--ko-sunken)", color: "var(--ko-text)", icon: "help" },
  blocking: { background: "var(--ko-red-bg)", color: "var(--ko-red-text)", icon: "bug_report" },
  minor: { background: "var(--ko-amber-bg)", color: "var(--ko-amber-text)", icon: "bug_report" },
  change: { background: "var(--ko-blue-bg)", color: "var(--ko-blue-text)", icon: "lightbulb" },
} as const;

/** What follows a classified return, as the banner says it: `TK-115, Moussa, en cours`, `dans v0.2.0`. */
function followUpText(m: Messages, followUp: FollowUp, date: (at: string) => string): string {
  switch (followUp.kind) {
    case "ticket":
      if (followUp.state === "done" && followUp.doneAt) {
        return m["acceptance.banner.fixed"]({ key: followUp.key, date: date(followUp.doneAt) });
      }
      return followUp.assignee
        ? m["acceptance.banner.ticket"]({
            key: followUp.key,
            name: followUp.assignee,
            state: followUp.state,
          })
        : m["acceptance.banner.ticketNobody"]({ key: followUp.key, state: followUp.state });
    case "planned":
      return followUp.version
        ? m["acceptance.banner.planned"]({ version: followUp.version })
        : m["acceptance.banner.later"]();
    default:
      return "";
  }
}

/**
 * The return's class once chosen (board FinRecetteAnomalie): `Anomalie bloquante · TK-115, Moussa, en cours` and why
 * (Koklo's reason when the team followed it, else what the class means); `Changer le type` while its ticket is to do.
 */
function ClassBanner({
  detail,
  onChange,
  m,
}: {
  detail: Detail;
  onChange: (() => void) | null;
  m: Messages;
}) {
  const format = useFormat();
  const row = detail.return;
  const look = LOOK[row.class];
  const follow = followUpText(m, row.followUp, (at) =>
    format.date(at, { day: "numeric", month: "short" }),
  );
  const title = [m["acceptance.trial.class"]({ class: row.class }), follow]
    .filter(Boolean)
    .join(" · ");
  const lead =
    row.proposal && row.proposal.class === row.class
      ? row.proposal.reason
      : m["acceptance.trial.classLead"]({ class: row.class });
  return (
    <div role="note" style={{ ...BANNER, background: look.background }}>
      <Icon name={look.icon} size={20} style={{ color: look.color, flex: "none" }} />
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minInlineSize: 0 }}>
        <strong style={{ fontSize: 15, fontWeight: 600, lineHeight: "19px" }}>{title}</strong>
        <span style={{ fontSize: 14, lineHeight: "19px", color: "var(--ko-muted)" }}>{lead}</span>
        {row.note ? (
          <span style={{ fontSize: 14, color: "var(--ko-muted)" }}>{row.note}</span>
        ) : null}
      </div>
      {onChange ? <Button onClick={onChange}>{m["acceptance.classify.change"]()}</Button> : null}
    </div>
  );
}

/**
 * Classifying (board FinRecetteClasser): Koklo's proposal (asked once when the page opens; without AI the card says
 * the return is to classify), the three classes with Koklo's choice preselected, and the button that follows the
 * choice: create the ticket, put the change in the next unsigned version (or in Later without one), or save for a
 * defect whose ticket exists; an optional word for the client.
 */
function ClassifyCard({
  detail,
  client,
  onDone,
  onCancel,
  m,
}: {
  detail: Detail;
  client: string;
  onDone(): void;
  onCancel: (() => void) | null;
  m: Messages;
}) {
  const { projectId, call, proposalErrorText } = useModuleHost();
  const row = detail.return;
  const noteId = useId();
  const asked = useRef(false);
  const [proposing, setProposing] = useState(!row.proposed);
  const [picked, setPicked] = useState<string>(
    row.class !== "to_classify" ? row.class : (row.proposal?.class ?? ""),
  );
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState(row.note ?? "");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (row.proposed || asked.current) return;
    asked.current = true;
    call("acceptance.proposeClass", { projectId, return: row.id }).then(
      () => setProposing(false),
      () => setProposing(false),
    );
  }, [call, projectId, row.id, row.proposed]);
  useEffect(() => {
    if (row.proposal && picked === "") setPicked(row.proposal.class);
  }, [row.proposal, picked]);
  const hasTicket = row.followUp.kind === "ticket";
  const action =
    picked === "change"
      ? detail.nextVersion
        ? m["acceptance.classify.planIn"]({ version: detail.nextVersion })
        : m["acceptance.classify.planLater"]()
      : hasTicket
        ? m["acceptance.classify.save"]()
        : m["acceptance.classify.createTicket"]();
  const save = () => {
    setSaving(true);
    setFailure(null);
    call("acceptance.classify", {
      projectId,
      return: row.id,
      class: picked,
      ...(writing || note !== (row.note ?? "") ? { note: note.trim() } : {}),
    }).then(
      () => {
        setSaving(false);
        onDone();
      },
      (error: unknown) => {
        setSaving(false);
        setFailure(proposalErrorText(error) ?? m["acceptance.classify.failed"]());
      },
    );
  };
  const title =
    proposing && !row.proposal
      ? m["acceptance.classify.proposing"]()
      : row.proposal
        ? m["acceptance.classify.proposes"]({ class: row.proposal.class })
        : m["acceptance.classify.toClassify"]();
  return (
    <section style={CARD} aria-busy={proposing && !row.proposal}>
      <div style={CARD_HEAD}>
        <Icon name="auto_awesome" size={20} style={{ color: "var(--ko-koklo-text)" }} />
        <h2 style={CARD_TITLE}>{title}</h2>
      </div>
      <p style={CARD_LEAD}>{row.proposal?.reason ?? m["acceptance.classify.noProposal"]()}</p>
      <div style={ACTIONS}>
        <Segmented
          className="ko-segmented--spaced ko-segmented--raised"
          label={m["acceptance.classify.choice"]()}
          value={picked}
          onValueChange={setPicked}
          options={(["blocking", "minor", "change"] as const).map((value) => ({
            value,
            label: m["acceptance.classify.option"]({ class: value }),
          }))}
        />
        <span style={{ flex: 1 }} />
        <IconButton
          icon="chat"
          variant="outline"
          label={m["acceptance.classify.note"]({ client })}
          onClick={() => setWriting((open) => !open)}
        />
        {onCancel ? <Button onClick={onCancel}>{m["acceptance.addReturn.cancel"]()}</Button> : null}
        <Button variant="primary" disabled={picked === "" || saving} onClick={save}>
          {action}
        </Button>
      </div>
      {writing ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label htmlFor={noteId} style={{ fontSize: 14, fontWeight: 600 }}>
            {m["acceptance.classify.note"]({ client })}
          </label>
          <textarea
            id={noteId}
            style={INPUT}
            rows={2}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      ) : null}
      {failure ? (
        <p role="alert" style={ERROR}>
          {failure}
        </p>
      ) : null}
    </section>
  );
}

/**
 * A return's classification on its page and on the client's trial (KO-1007): the card while it is to classify (for who
 * classifies), else the banner of its class; a defect whose ticket is still to do may change kind.
 */
export function ReturnClass({
  detail,
  client,
  onDone,
  m,
}: {
  detail: Detail;
  client: string;
  onDone(): void;
  m: Messages;
}) {
  const [changing, setChanging] = useState(false);
  const row = detail.return;
  const follow = row.followUp;
  const mayChange =
    detail.canClassify &&
    (row.class === "blocking" || row.class === "minor") &&
    follow.kind === "ticket" &&
    follow.state === "to_do";
  if ((row.class === "to_classify" || changing) && detail.canClassify) {
    return (
      <ClassifyCard
        detail={detail}
        client={client}
        onDone={() => {
          setChanging(false);
          onDone();
        }}
        onCancel={changing ? () => setChanging(false) : null}
        m={m}
      />
    );
  }
  return (
    <ClassBanner detail={detail} onChange={mayChange ? () => setChanging(true) : null} m={m} />
  );
}
