"use client";

import { Button, Icon } from "@koklo/ui";
import { reviewEntryLabel } from "../lib/review-entry-label.ts";
import { useSavable } from "../lib/use-proposal-savable.ts";
import type { useProposals } from "../lib/use-proposals.ts";

function Entry({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      className="h-11 w-full md:h-9 md:w-auto"
      onClick={onClick}
    >
      <Icon name="rate_review" size={20} />
      {label}
    </Button>
  );
}

/**
 * Accès à la relecture depuis l'en-tête de chaque écran de la spec (TK-115f), dès qu'il reste quelque chose à relire
 * ou à enregistrer. `agentShown` : l'écran montre déjà le bouton de l'agent, qui dit « Relire N propositions » quand
 * le lancement est terminé ; pas de second bouton alors.
 */
export function ReviewEntry({
  propose,
  onReview,
  agentShown,
  saved,
}: {
  propose: ReturnType<typeof useProposals>;
  onReview: () => void;
  agentShown: boolean;
  /** Éléments enregistrés à relire, offerts quand aucune proposition de l'agent n'attend. */
  saved?: { label: string; open: () => void } | undefined;
}) {
  const { enabled, reviewing, status, projectId, deliverable } = propose;
  const shown = enabled && !reviewing;
  const savable = useSavable(
    projectId,
    shown ? status.launch?.id : undefined,
    status.counts.accepted,
    deliverable,
  );
  const unsaved = savable?.proposals.length ?? 0;
  const { pending } = status.counts;
  const label = shown
    ? reviewEntryLabel({ pending, unsaved, offered: agentShown && !status.active })
    : null;
  if (label) return <Entry label={label} onClick={onReview} />;
  const waiting = shown && (pending > 0 || unsaved > 0);
  if (!saved || reviewing || waiting) return null;
  return <Entry label={saved.label} onClick={saved.open} />;
}
