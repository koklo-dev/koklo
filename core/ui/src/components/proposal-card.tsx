import { type ReactNode, useId, useState } from "react";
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
  className,
}: ProposalCardProps) {
  const [open, setOpen] = useState(false);
  const reasonId = useId();
  return (
    <article className={cx("ko-proposal", className)}>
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
        <Button size="sm" variant="quiet" onClick={onEdit}>
          {labels.edit}
        </Button>
        <Button size="sm" variant="secondary" onClick={onDismiss}>
          {labels.dismiss}
        </Button>
        <Button size="sm" variant="primary" onClick={onAccept}>
          {labels.accept}
        </Button>
      </footer>
    </article>
  );
}
