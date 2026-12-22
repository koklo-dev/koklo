import { useModuleHost, useShell } from "@koklo/shell";
import { Button, Icon, IconButton, Layer } from "@koklo/ui";
import {
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { type InvitationProposal, type InvitationRow, rowsOfProposal } from "../../domain/team.ts";
import type { Messages } from "./labels.ts";
import { VISUALLY_HIDDEN } from "./styles.ts";

const PANEL: CSSProperties = {
  position: "fixed",
  insetBlock: "76px 100px",
  insetInlineEnd: 20,
  zIndex: 75,
  inlineSize: "min(380px, calc(100vw - 32px))",
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
  border: "1px solid var(--ko-border)",
  borderRadius: 24,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  boxShadow: "0 24px 64px rgb(40 30 90 / 22%), 0 2px 4px rgb(40 30 90 / 8%)",
};

type Phase =
  | { readonly name: "idle" }
  | { readonly name: "working" }
  | { readonly name: "failed"; readonly text: string }
  | { readonly name: "answered"; readonly proposal: InvitationProposal };

/**
 * Koklo prepares the invitations from a sentence (board FinEquipeKoklo): the answer, then one card of what it prepared
 * ("rien n'est parti"), which the manager sends as it is, or edits in the form. The sentence goes to
 * `team.proposeInvitations`, which only proposes; the invitations leave with `team.invite`, on the click on "Envoyer".
 */
export function KokloPanel({
  m,
  open,
  onClose,
  onEdit,
  onSent,
}: {
  m: Messages;
  open: boolean;
  onClose(): void;
  /** Opens the form with what Koklo prepared, to change it before sending. */
  onEdit(rows: readonly InvitationRow[]): void;
  /** The invitations went out: the number of people invited. */
  onSent(count: number): void;
}) {
  const host = useModuleHost();
  const { layer } = useShell();
  const [sentence, setSentence] = useState("");
  const [asked, setAsked] = useState("");
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [sending, setSending] = useState(false);
  const [sendFailure, setSendFailure] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const result = useRef<HTMLElement>(null);

  // A new opening starts a new conversation; focus goes to the field.
  useEffect(() => {
    if (!open) return;
    setSentence("");
    setAsked("");
    setPhase({ name: "idle" });
    setSendFailure("");
    input.current?.focus();
  }, [open]);

  // Once Koklo has answered, the answer is where a screen reader should be.
  const answered = phase.name === "answered";
  useEffect(() => {
    if (answered) result.current?.focus();
  }, [answered]);

  if (!open) return null;

  async function ask(event?: FormEvent) {
    event?.preventDefault();
    const request = sentence.trim();
    if (request === "" || phase.name === "working") return;
    setAsked(request);
    setSendFailure("");
    setPhase({ name: "working" });
    try {
      const proposal = await host.call<InvitationProposal>("team.proposeInvitations", { request });
      setPhase({ name: "answered", proposal });
      setSentence("");
    } catch (error) {
      setPhase({
        name: "failed",
        text: host.proposalErrorText(error) ?? m["team.koklo.error"](),
      });
    }
  }

  const rows = phase.name === "answered" ? rowsOfProposal(phase.proposal) : [];
  async function send() {
    if (rows.length === 0 || sending) return;
    setSending(true);
    setSendFailure("");
    try {
      await host.call("team.invite", { invitations: rows });
      onSent(rows.length);
    } catch (error) {
      setSendFailure(host.proposalErrorText(error) ?? m["team.invite.errorFailed"]());
    } finally {
      setSending(false);
    }
  }

  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape") onClose();
  };
  const busy = phase.name === "working";
  const panel = (
    <aside aria-label={m["team.koklo.title"]()} style={PANEL} onKeyDown={keys}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "16px 16px 12px",
          borderBlockEnd: "1px solid var(--ko-border)",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            inlineSize: 32,
            blockSize: 32,
            borderRadius: 16,
            background: "var(--ko-koklo)",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 700,
            fontSize: 17,
          }}
        >
          {m["team.koklo.letter"]()}
        </span>
        <span style={{ flex: 1, display: "flex", flexDirection: "column", lineHeight: 1.3 }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{m["team.koklo.title"]()}</span>
          <span style={{ fontSize: 13, color: "var(--ko-muted)" }}>{m["team.koklo.where"]()}</span>
        </span>
        <IconButton icon="close" label={m["team.koklo.close"]()} onClick={onClose} />
      </div>
      <div
        style={{
          flex: 1,
          minBlockSize: 0,
          overflow: "auto",
          padding: "16px 16px 4px",
          display: "flex",
          flexDirection: "column",
          gap: 14,
          fontSize: 15,
          lineHeight: 1.55,
        }}
      >
        {asked === "" ? (
          <>
            <p style={{ margin: 0 }}>{m["team.koklo.intro"]()}</p>
            <div>
              <Button
                variant="secondary"
                size="sm"
                // A long example wraps inside Koklo's panel instead of running past its edge.
                style={{
                  whiteSpace: "normal",
                  blockSize: "auto",
                  minBlockSize: 32,
                  paddingBlock: 8,
                  lineHeight: 1.4,
                  textAlign: "start",
                  maxInlineSize: "100%",
                }}
                onClick={() => {
                  setSentence(m["team.koklo.example"]());
                  input.current?.focus();
                }}
              >
                {m["team.koklo.example"]()}
              </Button>
            </div>
          </>
        ) : (
          <div
            style={{
              alignSelf: "flex-end",
              maxInlineSize: "85%",
              padding: "10px 14px",
              borderRadius: "18px 18px 6px 18px",
              background: "var(--ko-chip)",
            }}
          >
            {asked}
          </div>
        )}
        {busy ? (
          <p role="status" style={{ margin: 0, color: "var(--ko-muted)" }}>
            {m["team.koklo.working"]()}
          </p>
        ) : null}
        {phase.name === "failed" ? (
          <div role="alert" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <p style={{ margin: 0, color: "var(--ko-red-text)" }}>{phase.text}</p>
            <div>
              <Button size="sm" onClick={() => void ask()}>
                {m["team.koklo.retry"]()}
              </Button>
            </div>
          </div>
        ) : null}
        {phase.name === "answered" ? (
          <section
            ref={result}
            tabIndex={-1}
            aria-label={m["team.koklo.title"]()}
            style={{ outline: "none", display: "flex", flexDirection: "column", gap: 14 }}
          >
            <Answer
              m={m}
              proposal={phase.proposal}
              rows={rows}
              sending={sending}
              failure={sendFailure}
              onSend={() => void send()}
              onEdit={() => onEdit(rows)}
            />
          </section>
        ) : null}
      </div>
      <form
        onSubmit={(event) => void ask(event)}
        style={{
          margin: 16,
          padding: "6px 6px 6px 16px",
          display: "flex",
          alignItems: "flex-end",
          gap: 8,
          border: "1px solid var(--ko-border-strong)",
          borderRadius: 24,
          background: "var(--ko-raised)",
        }}
      >
        <label htmlFor="team-koklo-input" style={VISUALLY_HIDDEN}>
          {m["team.koklo.input"]()}
        </label>
        <textarea
          id="team-koklo-input"
          ref={input}
          rows={1}
          value={sentence}
          disabled={busy}
          placeholder={m["team.koklo.input"]()}
          onChange={(event) => setSentence(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void ask();
            }
          }}
          style={{
            flex: 1,
            minInlineSize: 0,
            resize: "none",
            border: 0,
            outline: "none",
            background: "transparent",
            font: "inherit",
            fontSize: 15,
            color: "inherit",
            padding: "6px 0",
          }}
        />
        <button
          type="submit"
          aria-disabled={busy || sentence.trim() === "" ? true : undefined}
          aria-label={m["team.koklo.submit"]()}
          style={{
            inlineSize: 32,
            blockSize: 32,
            border: 0,
            borderRadius: 16,
            background: "var(--ko-koklo)",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: busy || sentence.trim() === "" ? 0.5 : 1,
          }}
        >
          <Icon name="arrow_upward" size={18} />
        </button>
      </form>
    </aside>
  );
  return <Layer container={layer}>{panel}</Layer>;
}

/** Koklo's answer: what it says, what it prepared (nothing has gone out), what it left aside and what it asks. */
function Answer({
  m,
  proposal,
  rows,
  sending,
  failure,
  onSend,
  onEdit,
}: {
  m: Messages;
  proposal: InvitationProposal;
  rows: readonly InvitationRow[];
  sending: boolean;
  failure: string;
  onSend(): void;
  onEdit(): void;
}) {
  const busy = useId();
  if (proposal.status === "refused") {
    return <p style={{ margin: 0 }}>{proposal.message ?? m["team.koklo.error"]()}</p>;
  }
  return (
    <>
      <p style={{ margin: 0 }}>
        {rows.length > 0
          ? m["team.koklo.answer"]({ count: rows.length })
          : m["team.koklo.nothing"]()}
      </p>
      {rows.length > 0 ? (
        <div
          style={{
            border: "1px solid var(--ko-border)",
            borderRadius: 16,
            overflow: "hidden",
            background: "var(--ko-raised)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 14px",
              borderBlockEnd: "1px solid var(--ko-border)",
              fontSize: 13,
              color: "var(--ko-muted)",
            }}
          >
            <Icon name="auto_awesome" size={16} style={{ color: "var(--ko-koklo-text)" }} />
            {m["team.koklo.prepared"]()}
          </div>
          <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {rows.map((row) => (
              <li
                key={row.email}
                aria-label={m["team.koklo.row"]({
                  email: row.email,
                  role: m[`team.role.${row.role}`](),
                })}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 14px",
                  borderBlockEnd: "1px solid var(--ko-border)",
                  fontSize: 14,
                }}
              >
                <span
                  style={{
                    flex: 1,
                    minInlineSize: 0,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {row.email}
                </span>
                <span style={{ color: "var(--ko-muted)" }}>{m[`team.role.${row.role}`]()}</span>
              </li>
            ))}
          </ul>
          <div style={{ display: "flex", gap: 8, padding: "12px 14px" }}>
            <Button
              variant="primary"
              size="sm"
              aria-disabled={sending ? true : undefined}
              aria-describedby={sending ? busy : undefined}
              aria-busy={sending}
              onClick={() => {
                if (!sending) onSend();
              }}
            >
              {sending ? m["team.invite.sending"]() : m["team.koklo.send"]({ count: rows.length })}
            </Button>
            <Button
              variant="quiet"
              size="sm"
              aria-disabled={sending ? true : undefined}
              aria-describedby={sending ? busy : undefined}
              onClick={() => {
                if (!sending) onEdit();
              }}
            >
              {m["team.koklo.edit"]()}
            </Button>
            {sending ? (
              <span id={busy} style={VISUALLY_HIDDEN}>
                {m["team.invite.busy"]()}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
      {failure ? (
        <p role="alert" style={{ margin: 0, color: "var(--ko-red-text)" }}>
          {failure}
        </p>
      ) : null}
      {proposal.questions.map((question) => (
        <p key={question} style={{ margin: 0 }}>
          {question}
        </p>
      ))}
      {proposal.leftOut.length > 0 ? (
        <section style={{ fontSize: 14, color: "var(--ko-muted)" }}>
          <h3 style={{ margin: "0 0 4px", fontSize: 13, fontWeight: 600 }}>
            {m["team.koklo.leftOut"]()}
          </h3>
          <ul style={{ margin: 0, paddingInlineStart: 18 }}>
            {proposal.leftOut.map((entry) => (
              <li key={`${entry.title}-${entry.reason}`}>
                {entry.title} · {entry.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {proposal.notices.map((notice) => (
        <p key={notice} style={{ margin: 0, color: "var(--ko-muted)" }}>
          {notice}
        </p>
      ))}
    </>
  );
}
