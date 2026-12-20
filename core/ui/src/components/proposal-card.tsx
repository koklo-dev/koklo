import { type ReactNode, type Ref, useId, useState } from "react";
import { cx } from "../class-names.ts";
import { Button } from "./button.tsx";
import { Icon } from "./icon.tsx";

export interface ProposalCardLabels {
  dismiss: string;
  edit: string;
  accept: string;
  /** "Pourquoi Koklo le propose". */
  why: string;
}

export interface ProposalCardProps {
  /** Where it applies: "Fonctionnel › F-003 · Annuler un rendez-vous". */
  context: ReactNode;
  /** The kind of change, in purple: "Nouveau critère". */
  kind: ReactNode;
  /** The proposed content, in neutral text. */
  children: ReactNode;
  /** Koklo's reasons, shown on request. */
  reason: ReactNode;
  /** The reminder in the footer: "Rien ne change sans votre accord". */
  note?: ReactNode;
  labels: ProposalCardLabels;
  onDismiss: () => void;
  onEdit: () => void;
  onAccept: () => void;
  /** This card is being saved: its three actions wait. */
  busy?: boolean;
  /** Another call is running: accepting waits, so two accepts never run at once. */
  acceptDisabled?: boolean;
  /** To move focus to the card once the one before it is gone. */
  ref?: Ref<HTMLElement>;
  className?: string;
}

/**
 * Everything Koklo proposes takes this form. Koklo proposes, the person decides: accept is ink (a person's action),
 * never purple, and nothing changes without it.
 */
export function ProposalCard({
  context,
  kind,
  children,
  reason,
  note,
  labels,
  onDismiss,
  onEdit,
  onAccept,
  busy = false,
  acceptDisabled = false,
  ref,
  className,
}: ProposalCardProps) {
  const [open, setOpen] = useState(false);
  const reasonId = useId();
  return (
    <article ref={ref} tabIndex={-1} className={cx("ko-proposal", className)}>
      <header className="ko-proposal__header">
        <span className="ko-proposal__context">{context}</span>
        <span className="ko-proposal__kind">{kind}</span>
      </header>
      <div className="ko-proposal__body">{children}</div>
      <div className="ko-proposal__why">
        <button
          type="button"
          className="ko-proposal__why-toggle"
          aria-expanded={open}
          aria-controls={reasonId}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon name={open ? "expand_less" : "expand_more"} size={18} />
          {labels.why}
        </button>
        <div id={reasonId} className="ko-proposal__reason" hidden={!open}>
          {reason}
        </div>
      </div>
      <footer className="ko-proposal__footer">
        <span className="ko-proposal__note">{note}</span>
        <Button size="sm" variant="quiet" disabled={busy} onClick={onEdit}>
          {labels.edit}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onDismiss}>
          {labels.dismiss}
        </Button>
        <Button size="sm" variant="primary" disabled={busy || acceptDisabled} onClick={onAccept}>
          {labels.accept}
        </Button>
      </footer>
    </article>
  );
}
