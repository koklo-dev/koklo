import { Button } from "@koklo/ui";
import { type CSSProperties, useId, useRef, useState } from "react";
import { MAX_COMMENT_LENGTH } from "../../domain/comments.ts";
import type { Messages } from "../app/labels.ts";

const FIELD: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  padding: "12px 14px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 14,
  background: "var(--ko-raised)",
  color: "inherit",
  font: "inherit",
  fontSize: 15,
  lineHeight: 1.5,
  resize: "vertical",
};
const NOTE: CSSProperties = { margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--ko-muted)" };

/** The words a form needs; the client's and the team's differ. */
export interface CommentFormLabels {
  readonly label: string;
  readonly help: string;
  readonly send: string;
  readonly sending: string;
  readonly cancel: string;
}

/**
 * The form of a comment or an answer: one text, a counter against the limit, and the failure of the last try above
 * the buttons (the text is kept). While it is sent the button is `aria-disabled`, not `disabled`, so the focus stays.
 * `submit` rejects with the message of what went wrong; it resolves when the message is sent.
 */
export function CommentForm({
  labels,
  m,
  submit,
  errorOf,
  onDone,
  onCancel,
  autoFocus = true,
}: {
  labels: CommentFormLabels;
  m: Messages;
  submit(body: string): Promise<void>;
  /** The text of a failure, in the person's language. */
  errorOf(error: unknown): string;
  onDone(): void;
  onCancel(): void;
  autoFocus?: boolean;
}) {
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const ids = { field: useId(), help: useId(), error: useId() };
  const empty = body.trim() === "";
  const send = async () => {
    if (sending) return;
    if (empty) {
      setFailure(m["idea.error.commentEmpty"]());
      field.current?.focus();
      return;
    }
    setSending(true);
    setFailure(null);
    try {
      await submit(body);
      onDone();
    } catch (error) {
      setFailure(errorOf(error));
      field.current?.focus();
    } finally {
      setSending(false);
    }
  };
  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <label htmlFor={ids.field} style={{ fontSize: 15, fontWeight: 600 }}>
        {labels.label}
      </label>
      <textarea
        id={ids.field}
        ref={field}
        // biome-ignore lint/a11y/noAutofocus: the form opens on a person's own click, and the field is what she came for
        autoFocus={autoFocus}
        rows={4}
        maxLength={MAX_COMMENT_LENGTH}
        value={body}
        readOnly={sending}
        aria-invalid={failure !== null}
        aria-describedby={`${ids.help}${failure ? ` ${ids.error}` : ""}`}
        onChange={(event) => setBody(event.target.value)}
        style={FIELD}
      />
      <div style={{ display: "flex", gap: 12, alignItems: "baseline" }}>
        <p id={ids.help} style={{ ...NOTE, flex: 1 }}>
          {labels.help}
        </p>
        <span aria-hidden="true" style={{ ...NOTE, flex: "0 0 auto" }}>
          {m["idea.client.count"]({ count: body.length, max: MAX_COMMENT_LENGTH })}
        </span>
      </div>
      {failure ? (
        <p
          id={ids.error}
          role="alert"
          style={{ margin: 0, fontSize: 14, color: "var(--ko-red-text, inherit)" }}
        >
          {failure}
        </p>
      ) : null}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <Button variant="quiet" onClick={onCancel}>
          {labels.cancel}
        </Button>
        <Button
          type="submit"
          variant="primary"
          icon="send"
          aria-disabled={sending}
          aria-busy={sending}
        >
          {sending ? labels.sending : labels.send}
        </Button>
      </div>
    </form>
  );
}
