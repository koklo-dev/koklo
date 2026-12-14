import type { ReactNode } from "react";
import { cx } from "../class-names.ts";
import { Button } from "./button.tsx";

export interface EmptyStateProps {
  /** The app's tile: an empty list shows the icon of its app, never one of its own. */
  visual?: ReactNode;
  title: ReactNode;
  /** Why the list is empty and what comes next, in one sentence. */
  description?: ReactNode;
  /** One or two actions. */
  actions?: ReactNode;
  className?: string;
}

/** An empty list says why and offers the next step. Never a table with its headers alone. */
export function EmptyState({ visual, title, description, actions, className }: EmptyStateProps) {
  return (
    <section className={cx("ko-empty", className)}>
      {visual ? <div className="ko-empty__visual">{visual}</div> : null}
      <h2 className="ko-empty__title">{title}</h2>
      {description ? <p className="ko-empty__description">{description}</p> : null}
      {actions ? <div className="ko-empty__actions">{actions}</div> : null}
    </section>
  );
}

export interface SearchNoResultsProps {
  title: ReactNode;
  description?: ReactNode;
  /** "Demander à Koklo". */
  askLabel: string;
  onAsk: () => void;
  /** "Effacer la recherche". */
  clearLabel: string;
  onClear: () => void;
  className?: string;
}

/** A search with no result keeps the search, offers to ask Koklo and to clear it. */
export function SearchNoResults({
  title,
  description,
  askLabel,
  onAsk,
  clearLabel,
  onClear,
  className,
}: SearchNoResultsProps) {
  return (
    <EmptyState
      className={cx("ko-empty--search", className)}
      title={title}
      description={description}
      actions={
        <>
          <Button
            variant="quiet"
            className="ko-button--koklo-text"
            icon="auto_awesome"
            onClick={onAsk}
          >
            {askLabel}
          </Button>
          <Button variant="quiet" onClick={onClear}>
            {clearLabel}
          </Button>
        </>
      }
    />
  );
}
