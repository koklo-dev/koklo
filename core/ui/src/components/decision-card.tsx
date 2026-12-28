import type { ReactNode } from "react";
import { Icon } from "./icon.tsx";

export interface DecisionCardProps {
  /** Material Symbols Rounded icon before the title ("verified", "block"). */
  icon: string;
  /** `done` tints the icon green. */
  tone?: "muted" | "done";
  title: string;
  /** Who decided what, when, and what it means. */
  children: ReactNode;
  /** At the start of the bottom bar. */
  note: string;
  /** At its end: what can still be done. */
  actions: ReactNode;
}

/** A decision that holds for a version (frozen, set aside), with what it means and what can be done about it. */
export function DecisionCard({
  icon,
  tone = "muted",
  title,
  children,
  note,
  actions,
}: DecisionCardProps) {
  return (
    <section className="ko-decision">
      <div className="ko-decision__body">
        <div className="ko-decision__head">
          <span className={tone === "done" ? "ko-decision__icon--done" : "ko-decision__icon"}>
            <Icon name={icon} size={22} />
          </span>
          <h2 className="ko-decision__title">{title}</h2>
        </div>
        <p className="ko-decision__text">{children}</p>
      </div>
      <div className="ko-decision__bar">
        <span className="ko-decision__note">{note}</span>
        {actions}
      </div>
    </section>
  );
}
