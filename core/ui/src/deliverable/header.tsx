import type { ReactNode } from "react";
import { cx } from "../class-names.ts";
import { Icon } from "../components/icon.tsx";
import { IconButton } from "../components/icon-button.tsx";

export interface DeliverableHeaderProps {
  /** The section's, the group's or the item's name. */
  title: string;
  /** An item's key in the mono face beside its title (`rendez_vous`). */
  code?: string;
  /** Under the title: the section's lead, the group's description and count, or the item's role. */
  subtitle?: string;
  /** The round button before the title: back to the groups, or to the group at the page that was left. */
  back?: { label: string; onBack: () => void };
  /** The deliverable's state (`DeliverableStatus`), then the actions (`Relire`, `Proposer avec Koklo`). */
  status?: ReactNode;
  actions?: ReactNode;
  /** The shared search, at the end (`Rechercher dans Données`). */
  search?: ReactNode;
  className?: string;
}

/**
 * The head of a deliverable's page (boards FinDonneesTables, FinDonneesGroupe, FinDonneesTable): the back button, the
 * title 28 px with an item's key in mono, the line under it, then the state, the actions and the search at the end.
 */
export function DeliverableHeader({
  title,
  code,
  subtitle,
  back,
  status,
  actions,
  search,
  className,
}: DeliverableHeaderProps) {
  return (
    <header className={cx("ko-deliverable-head", className)}>
      {back ? (
        <IconButton
          icon="chevron_left"
          directional
          variant="outline"
          label={back.label}
          className="ko-deliverable-head__back"
          onClick={back.onBack}
        />
      ) : null}
      <div className="ko-deliverable-head__text">
        <div className="ko-deliverable-head__line">
          <h1 className="ko-deliverable-head__title">{title}</h1>
          {code ? <span className="ko-deliverable-head__code">{code}</span> : null}
        </div>
        {subtitle ? <p className="ko-deliverable-head__subtitle">{subtitle}</p> : null}
      </div>
      {status || actions || search ? (
        <div className="ko-deliverable-head__end">
          {status}
          {actions}
          {search}
        </div>
      ) : null}
    </header>
  );
}

export interface DeliverableStatusProps {
  /** `frozen`: green, `Figé le 6 févr. · dans v0.1.0`; `dismissed`: amber, set aside for the version. */
  tone: "frozen" | "dismissed";
  label: string;
}

/** The deliverable's state for the version, beside the search. No padlock (ux-rules.md): a frozen one is `verified`. */
export function DeliverableStatus({ tone, label }: DeliverableStatusProps) {
  return (
    <span className={cx("ko-deliverable-status", `ko-deliverable-status--${tone}`)}>
      <Icon name={tone === "frozen" ? "verified" : "do_not_disturb_on"} size={16} />
      {label}
    </span>
  );
}
