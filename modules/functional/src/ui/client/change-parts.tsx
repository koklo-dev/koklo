import { MAX_CLIENT_CHANGE_LENGTH } from "@koklo/kit";
import { Button, Modal, useFormat } from "@koklo/ui";
import { type CSSProperties, type FormEvent, useId, useRef, useState } from "react";
import { BOX, H2, type Messages, MUTED, STRONG } from "./parts.tsx";
import type { ClientChange, ClientSpec, LaterFeature } from "./use-client-spec.ts";

// The boards' tokens (FinMarieChangement, FinMarieReponse); a module ships no stylesheet.
// The board leaves a line between what the request is about and the question; the shared Modal puts its body right
// under the subtitle.
const FORM: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 16,
  marginBlockStart: 16,
};
const FIELD: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  padding: "12px 14px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 14,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 15,
  lineHeight: 1.5,
  resize: "none",
};
const NOTE: CSSProperties = { margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--ko-muted)" };
const ACTIONS: CSSProperties = { display: "flex", justifyContent: "flex-end", gap: 8 };
/** "Annuler": the board's text button, in medium weight. */
const CANCEL: CSSProperties = { paddingInline: 14, fontWeight: 500 };
const EXCHANGE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
  margin: 0,
  padding: "16px 18px",
  borderRadius: 18,
  background: "var(--ko-blue-bg)",
};
const LINE: CSSProperties = { display: "flex", gap: 10, margin: 0, lineHeight: 1.5 };
const MARK: CSSProperties = {
  flex: "0 0 auto",
  inlineSize: 28,
  blockSize: 28,
  borderRadius: 14,
  fontSize: 13,
  fontWeight: 600,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};
/** The client's mark (the board's teal) and the agency's (amber, dark letters), whatever the theme. */
const MARKS = {
  client: { background: "#0e7490", color: "#fff" },
  team: { background: "#f59e0b", color: "#16141f" },
} as const;
// The text is shown as written: line breaks kept, nothing read as markup (React puts it in as text).
const WORDS: CSSProperties = {
  margin: 0,
  fontSize: 15,
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
};

/** Two letters of a name ("Marie Lefèvre": ML, "Awa": AW); none for nobody. */
export function initialsOf(name: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const [first = "", second = ""] = words;
  if (!first) return "";
  return (second ? `${first[0]}${second[0]}` : first.slice(0, 2)).toUpperCase();
}

/**
 * "Demander un changement" (board FinMarieChangement): what it is about, "Qu'aimeriez-vous changer ?", her words, the note
 * that the team answers here, "Annuler" and "Envoyer à l'équipe", which waits for words. The dialog stays open with what
 * she typed when it fails, and says why.
 */
export function ChangeDialog({
  open,
  about,
  agency,
  onOpenChange,
  onSend,
  errorText,
  m,
}: {
  open: boolean;
  /** The group, or the feature and its group. */
  about: string;
  agency: ClientSpec["agency"];
  onOpenChange(open: boolean): void;
  /** Resolves once the request is recorded; rejects with what went wrong. */
  onSend(text: string): Promise<void>;
  errorText(error: unknown): string | undefined;
  m: Messages;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const ids = { field: useId(), note: useId(), error: useId() };
  const empty = text.trim() === "";
  const change = (next: boolean) => {
    if (busy) return;
    if (!next) {
      setText("");
      setFailure(null);
    }
    onOpenChange(next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || empty) return;
    setBusy(true);
    setFailure(null);
    onSend(text).then(
      () => {
        setBusy(false);
        setText("");
        onOpenChange(false);
      },
      (error: unknown) => {
        setBusy(false);
        setFailure(errorText(error) ?? m["functional.change.failed"]());
        field.current?.focus();
      },
    );
  };
  return (
    <Modal
      open={open}
      onOpenChange={change}
      title={m["functional.change.title"]()}
      subtitle={about}
      closeLabel={m["functional.change.close"]()}
      width={540}
      initialFocus={field}
    >
      <form onSubmit={submit} style={FORM}>
        <label htmlFor={ids.field} style={{ ...STRONG, fontSize: 15 }}>
          {m["functional.change.label"]()}
        </label>
        <textarea
          id={ids.field}
          ref={field}
          rows={4}
          maxLength={MAX_CLIENT_CHANGE_LENGTH}
          value={text}
          readOnly={busy}
          aria-invalid={failure !== null}
          aria-describedby={`${ids.note}${failure ? ` ${ids.error}` : ""}`}
          onChange={(event) => setText(event.target.value)}
          style={FIELD}
        />
        <p id={ids.note} style={NOTE}>
          {agency.name
            ? m["functional.change.note"]({ agency: agency.name, elide: agency.elide })
            : m["functional.change.noteNoAgency"]()}
        </p>
        {failure ? (
          <p
            id={ids.error}
            role="alert"
            style={{ margin: 0, fontSize: 14, color: "var(--ko-danger-text)" }}
          >
            {failure}
          </p>
        ) : null}
        <div style={ACTIONS}>
          <Button variant="quiet" onClick={() => change(false)} disabled={busy} style={CANCEL}>
            {m["functional.change.cancel"]()}
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon="send"
            disabled={empty || busy}
            aria-busy={busy || undefined}
          >
            {busy ? m["functional.change.sending"]() : m["functional.change.send"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** One line of the exchange: a round mark, who and when in bold, then the words in quotes. */
function Said({
  side,
  who,
  initials,
  about,
  text,
  m,
}: {
  side: keyof typeof MARKS;
  who: string;
  initials: string;
  about?: string | null;
  text: string;
  m: Messages;
}) {
  return (
    <div style={LINE}>
      <span aria-hidden="true" style={{ ...MARK, ...MARKS[side] }}>
        {initials}
      </span>
      <p dir="auto" style={WORDS}>
        <b style={STRONG}>{who}</b>
        {about ? ` · ${m["functional.change.onFeature"]({ feature: about })}` : null}
        {" · "}
        {m["functional.change.quote"]({ text })}
      </p>
    </div>
  );
}

/**
 * The changes asked on a group and the team's answers (board FinMarieReponse): her words (`Vous, le 8 févr.`), then the
 * answer signed with the team member's name; while the last one waits, a line says the team will answer here.
 */
export function Exchange({ changes, m }: { changes: readonly ClientChange[]; m: Messages }) {
  const format = useFormat();
  const dateOf = (at: string) => format.date(at, { day: "numeric", month: "short" });
  const waiting = changes.some((change) => change.answer === null);
  return (
    <section style={EXCHANGE} aria-label={m["functional.change.exchange"]()}>
      {changes.map((change) => (
        <div key={change.id} style={{ display: "contents" }}>
          <Said
            side="client"
            who={
              change.mine
                ? m["functional.change.mine"]({ date: dateOf(change.at) })
                : change.author
                  ? m["functional.change.by"]({ person: change.author, date: dateOf(change.at) })
                  : m["functional.change.client"]({ date: dateOf(change.at) })
            }
            initials={initialsOf(change.author)}
            about={change.item}
            text={change.text}
            m={m}
          />
          {change.answer ? (
            <Said
              side="team"
              who={
                change.answer.by
                  ? m["functional.change.by"]({
                      person: change.answer.by.split(/\s+/)[0] ?? change.answer.by,
                      date: dateOf(change.answer.at),
                    })
                  : m["functional.change.team"]({ date: dateOf(change.answer.at) })
              }
              initials={initialsOf(change.answer.by)}
              text={change.answer.text}
              m={m}
            />
          ) : null}
        </div>
      ))}
      {waiting ? (
        <p style={{ ...MUTED, fontSize: 14 }}>{m["functional.change.waiting"]()}</p>
      ) : null}
    </section>
  );
}

const LATER_LINE: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 170px",
  gap: 16,
  alignItems: "center",
  padding: "12px 18px",
  borderBlockEnd: "1px solid var(--ko-border)",
  marginBlockEnd: -1,
};

/** "Prévu plus tard": the group's features planned after her version, nothing for her to do today. */
export function LaterList({ later, m }: { later: readonly LaterFeature[]; m: Messages }) {
  const titleId = useId();
  if (later.length === 0) return null;
  return (
    <section
      style={{ display: "flex", flexDirection: "column", gap: 10 }}
      aria-labelledby={titleId}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <h2 id={titleId} style={H2}>
          {m["functional.client.later"]()}
        </h2>
        <p style={{ ...MUTED, fontSize: 15 }}>{m["functional.client.laterNote"]()}</p>
      </div>
      <ul style={BOX}>
        {later.map((feature, at) => (
          // Two features may share a title: the place is the key, and the list never reorders here.
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
          <li key={at} style={LATER_LINE}>
            <span
              style={{
                minInlineSize: 0,
                display: "flex",
                flexDirection: "column",
                lineHeight: 1.4,
              }}
            >
              <span style={{ ...STRONG, fontSize: 15 }}>{feature.title}</span>
              {feature.summary ? (
                <span style={{ ...MUTED, fontSize: 14 }}>{feature.summary}</span>
              ) : null}
            </span>
            <span style={{ ...MUTED, fontSize: 14, whiteSpace: "nowrap" }}>
              {feature.when === "next"
                ? m["functional.client.laterNext"]()
                : m["functional.client.laterLater"]()}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
