import type { ReactNode } from "react";
import { cx } from "../class-names.ts";
import { Icon } from "./icon.tsx";

export interface ErrorStateProps {
  /** What happened, in a few words: "GitHub ne répond pas." */
  title: ReactNode;
  /** What Koklo already does and what the person can do. Never a raw error code. */
  description?: ReactNode;
  /** Usually one secondary button ("Réessayer"). */
  action?: ReactNode;
  icon?: string;
  className?: string;
}

/** A light red banner at the top of the area concerned, not a blocking window. */
export function ErrorState({
  title,
  description,
  action,
  icon = "error",
  className,
}: ErrorStateProps) {
  return (
    <div role="alert" className={cx("ko-error", className)}>
      <Icon name={icon} className="ko-error__icon" />
      <p className="ko-error__text">
        <strong>{title}</strong> {description}
      </p>
      {action ? <div className="ko-error__action">{action}</div> : null}
    </div>
  );
}
