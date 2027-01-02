import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Button } from "./button.tsx";
import { Modal } from "./modal.tsx";

export interface ReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** The field's label: a short reason is asked. */
  label: string;
  confirmLabel: string;
  cancelLabel: string;
  closeLabel: string;
  /** The longest reason, in characters; 200 when left out. */
  maxLength?: number;
  /** Rejects when nothing was done: the dialog stays, with what was typed, and says `failed(error)`. */
  onConfirm(reason: string): Promise<void>;
  failed(error: unknown): string;
  /** Where the dialog is mounted; document.body by default. */
  container?: HTMLElement | null;
}

/** A decision that needs a short reason, typed before confirming. */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  label,
  maxLength = 200,
  confirmLabel,
  cancelLabel,
  closeLabel,
  onConfirm,
  failed,
  container,
}: ReasonDialogProps) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setReason("");
    setError(null);
  }, [open]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!reason.trim() || busy) return;
    setBusy(true);
    setError(null);
    onConfirm(reason.trim())
      .then(
        () => onOpenChange(false),
        (cause: unknown) => setError(failed(cause)),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      glyph="block"
      closeLabel={closeLabel}
      initialFocus={input}
      container={container}
    >
      <form onSubmit={submit} className="ko-reason">
        <label htmlFor={field}>{label}</label>
        <input
          ref={input}
          id={field}
          className="ko-reason__input"
          required
          maxLength={maxLength}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {error ? <p role="alert">{error}</p> : null}
        <div className="ko-reason__actions">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !reason.trim()}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
