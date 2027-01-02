import { Button, Icon, Modal } from "@koklo/ui";
import {
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
  useId,
  useRef,
  useState,
} from "react";
import { CAPTURE_MAX_BYTES, WORDS_MAX } from "../../domain/returns.ts";
import type { Messages } from "./trials-parts.tsx";

const FORM: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 14,
  marginBlockStart: 14,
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
const ATTACH: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  alignSelf: "flex-start",
  // The board draws it two pixels closer to the words above and the note below.
  marginBlock: -2,
  padding: "6px 12px",
  borderRadius: 999,
  fontSize: 14,
  fontWeight: 500,
  cursor: "pointer",
};

/** The capture she joins, read as base64 with its type. */
export interface Capture {
  readonly type: "image/png" | "image/jpeg";
  readonly data: string;
  readonly name: string;
}

/** `d’Atelier Lumière` but `de Koklo`: French elides before a vowel or a mute h. */
const elides = (name: string): boolean => /^[aeiouyhàâäéèêëîïôöûüœ]/i.test(name.trim());

/** A file's bytes as base64, without the data URL's head. */
function base64Of(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * "Ça ne marche pas" (board FinMarieEssaiRetour): what she saw, in her words, and a capture if she wants (PNG or JPEG,
 * 2 MB at most, refused here before it is sent). The dialog stays open with her words when sending fails, and says why.
 */
export function ReturnDialog({
  title,
  agency,
  onClose,
  onSend,
  errorText,
  m,
}: {
  /** The trial's title. */
  title: string;
  /** The agency's name (`Atelier Lumière`). */
  agency: string;
  onClose(): void;
  /** Resolves once the return is sent; rejects with what went wrong. */
  onSend(words: string, capture: Capture | null): Promise<void>;
  errorText(error: unknown): string | undefined;
  m: Messages;
}) {
  const [words, setWords] = useState("");
  const [capture, setCapture] = useState<Capture | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const ids = { field: useId(), note: useId(), error: useId(), file: useId() };
  const empty = words.trim() === "";
  const close = () => {
    if (!busy) onClose();
  };
  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.type !== "image/png" && file.type !== "image/jpeg") {
      setFailure(m["acceptance.error.captureNotImage"]());
      return;
    }
    if (file.size > CAPTURE_MAX_BYTES) {
      setFailure(m["acceptance.error.captureTooLarge"]({ limit: "2" }));
      return;
    }
    setFailure(null);
    setCapture({ type: file.type, data: await base64Of(file), name: file.name });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || empty) return;
    setBusy(true);
    setFailure(null);
    onSend(words, capture).then(
      () => setBusy(false),
      (error: unknown) => {
        setBusy(false);
        setFailure(errorText(error) ?? m["acceptance.client.returnFailed"]());
        field.current?.focus();
      },
    );
  };
  return (
    <Modal
      open
      onOpenChange={(open) => !open && close()}
      // The board sets her dialog's title without the shared title's tighter spacing.
      title={<span style={{ letterSpacing: 0 }}>{m["acceptance.client.notWorks"]()}</span>}
      subtitle={title}
      closeLabel={m["acceptance.client.returnClose"]()}
      width={560}
      initialFocus={field}
    >
      <form onSubmit={submit} style={FORM}>
        <label htmlFor={ids.field} style={{ fontWeight: 600, fontSize: 15 }}>
          {m["acceptance.client.returnLabel"]()}
        </label>
        <textarea
          id={ids.field}
          ref={field}
          rows={3}
          maxLength={WORDS_MAX}
          value={words}
          readOnly={busy}
          aria-invalid={failure !== null}
          aria-describedby={`${ids.note}${failure ? ` ${ids.error}` : ""}`}
          onChange={(event) => setWords(event.target.value)}
          style={FIELD}
        />
        <input
          id={ids.file}
          ref={picker}
          type="file"
          accept="image/png,image/jpeg"
          className="ko-visually-hidden"
          aria-label={m["acceptance.client.captureAdd"]()}
          tabIndex={-1}
          onChange={(event) => void pick(event)}
        />
        {capture ? (
          <p
            style={{
              ...NOTE,
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: "var(--ko-text)",
            }}
          >
            <Icon name="image" size={18} />
            <span style={{ overflowWrap: "anywhere" }}>{capture.name}</span>
            <Button size="sm" variant="quiet" onClick={() => setCapture(null)} disabled={busy}>
              {m["acceptance.client.captureRemove"]()}
            </Button>
          </p>
        ) : (
          <Button
            variant="quiet"
            style={ATTACH}
            disabled={busy}
            onClick={() => picker.current?.click()}
          >
            <Icon name="add_photo_alternate" size={18} />
            {m["acceptance.client.captureAdd"]()}
          </Button>
        )}
        <p id={ids.note} style={NOTE}>
          {agency
            ? m["acceptance.client.returnNote"]({ agency, elided: elides(agency) ? "yes" : "no" })
            : m["acceptance.client.returnNoteTeam"]()}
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
            style={{ paddingInline: 16, fontWeight: 500 }}
          >
            {m["acceptance.client.returnCancel"]()}
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon="send"
            disabled={empty || busy}
            aria-busy={busy || undefined}
          >
            {busy ? m["acceptance.client.returnSending"]() : m["acceptance.client.returnSend"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
