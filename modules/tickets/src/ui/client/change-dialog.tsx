import { MAX_CLIENT_CHANGE_LENGTH } from "@koklo/kit";
import { Button, Modal } from "@koklo/ui";
import { type CSSProperties, type FormEvent, useId, useRef, useState } from "react";
import type { Messages } from "./progress-parts.tsx";

// The Functional spec's dialog (board FinMarieChangement), in this module's words: a module never imports another's UI.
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

/**
 * `Demander un changement` on a feature of the version being built: her words go to the team as a change request of the
 * Functional spec (`functional.requestChange`), for a later version since she signed this one. The dialog stays open
 * with what she typed when it fails, and says why.
 */
export function ChangeDialog({
  about,
  onClose,
  onSend,
  errorText,
  m,
}: {
  /** The feature and its group. */
  about: string;
  onClose(): void;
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
  const close = () => {
    if (!busy) onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || empty) return;
    setBusy(true);
    setFailure(null);
    onSend(text).then(
      () => setBusy(false),
      (error: unknown) => {
        setBusy(false);
        setFailure(errorText(error) ?? m["tickets.change.failed"]());
        field.current?.focus();
      },
    );
  };
  return (
    <Modal
      open
      onOpenChange={(open) => !open && close()}
      title={m["tickets.change.title"]()}
      subtitle={about}
      closeLabel={m["tickets.change.close"]()}
      width={540}
      initialFocus={field}
    >
      <form onSubmit={submit} style={FORM}>
        <label htmlFor={ids.field} style={{ fontWeight: 600, fontSize: 15 }}>
          {m["tickets.change.label"]()}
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
          {m["tickets.change.note"]()}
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
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button
            variant="quiet"
            onClick={close}
            disabled={busy}
            style={{ paddingInline: 14, fontWeight: 500 }}
          >
            {m["tickets.change.cancel"]()}
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon="send"
            disabled={empty || busy}
            aria-busy={busy || undefined}
          >
            {busy ? m["tickets.change.sending"]() : m["tickets.change.send"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
