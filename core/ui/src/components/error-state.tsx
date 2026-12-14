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
  /**
   * The support code of the failed request ("Code : 7F3A-21C9", KO-028), shown apart from the text so it can be read
   * out or copied; support finds the request's logs and trace with it.
   */
  code?: ReactNode;
  /**
   * `banner` (default): a light red banner at the top of the area concerned. `panel`: the whole area, centred, for an
   * app that could not be shown (FinComposants).
   */
  layout?: "banner" | "panel";
  icon?: string;
  className?: string;
}

/** A light red banner at the top of the area concerned, or the area itself for an app that failed; never a window. */
export function ErrorState({
  title,
  description,
  action,
  code,
  layout = "banner",
  icon,
  className,
}: ErrorStateProps) {
  const codeChip = code ? <span className="ko-error__code">{code}</span> : null;
  if (layout === "panel") {
    return (
      <div role="alert" className={cx("ko-error-panel", className)}>
        <span className="ko-error-panel__visual">
          <Icon name={icon ?? "extension_off"} size={32} />
        </span>
        <h2 className="ko-error-panel__title">{title}</h2>
        {description ? <p className="ko-error-panel__description">{description}</p> : null}
        {codeChip}
        {action ? <div className="ko-error-panel__action">{action}</div> : null}
      </div>
    );
  }
  return (
    <div role="alert" className={cx("ko-error", className)}>
      <Icon name={icon ?? "error"} className="ko-error__icon" />
      <p className="ko-error__text">
        <strong>{title}</strong> {description}
      </p>
      {codeChip}
      {action ? <div className="ko-error__action">{action}</div> : null}
    </div>
  );
}
