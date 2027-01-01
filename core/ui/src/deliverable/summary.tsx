import type { ReactNode } from "react";
import { Icon } from "../components/icon.tsx";

export interface DeliverableSummaryPoint {
  title: string;
  text: string;
}

export interface DeliverableClientSummaryProps {
  /** The page's title (`Vos données`). */
  title: string;
  /** The summary's lead, one sentence. */
  lead: string;
  /** `Pour information : vous n’avez rien à valider ici. Votre signature de la version couvre l’ensemble.` */
  info: string;
  /** The points' accessible name. */
  label: string;
  points: readonly DeliverableSummaryPoint[];
  /** `Résumé en clair écrit par Koklo. Document de l’équipe : 6 tables, 31 champs, figé le 6 févr.` */
  footer: string;
  /** The buttons after the footer (`Voir le document complet`, `Un mot pas clair ?`). */
  actions?: ReactNode;
}

/**
 * What the client reads of a deliverable, for information (board FinMarieDonnees, KO-1307): its title and lead, the line
 * that says she has nothing to validate, its points as terms and their descriptions, then who wrote it and what the
 * team's document holds, with the actions. No text of its own: every word comes as a prop.
 */
export function DeliverableClientSummary({
  title,
  lead,
  info,
  label,
  points,
  footer,
  actions,
}: DeliverableClientSummaryProps) {
  return (
    <div className="ko-deliverable-summary">
      <div className="ko-deliverable-summary__head">
        <h1 className="ko-deliverable-summary__title">{title}</h1>
        <p className="ko-deliverable-summary__lead">{lead}</p>
      </div>
      <p className="ko-deliverable-summary__info">
        <Icon name="info" />
        {info}
      </p>
      <DeliverableSummaryPoints label={label} points={points} />
      <div className="ko-deliverable-summary__foot">
        <p className="ko-deliverable-summary__footer">{footer}</p>
        {actions}
      </div>
    </div>
  );
}

/** A summary's points as a list of terms and descriptions (board FinMarieDonnees). */
export function DeliverableSummaryPoints({
  label,
  points,
}: {
  label: string;
  points: readonly DeliverableSummaryPoint[];
}) {
  return (
    <dl className="ko-deliverable-summary__points" aria-label={label}>
      {points.map((point, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: points are positional, two may share a title.
        <div key={index} className="ko-deliverable-summary__point">
          <dt>{point.title}</dt>
          <dd>{point.text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A summary's points as the team reads them in the deliverable's window: one card each, two a row. */
export function DeliverableSummaryCards({
  label,
  points,
}: {
  label: string;
  points: readonly DeliverableSummaryPoint[];
}) {
  return (
    <ul className="ko-deliverable-summary__cards" aria-label={label}>
      {points.map((point, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: points are positional, two may share a title.
        <li key={index} className="ko-deliverable-summary__card">
          <h2>{point.title}</h2>
          <p>{point.text}</p>
        </li>
      ))}
    </ul>
  );
}
