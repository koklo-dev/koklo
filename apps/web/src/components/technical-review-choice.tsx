"use client";

import { ProposalDetailSection, RadioCard, RadioCardGroup } from "@koklo/ui";
import type { ProposalOutput } from "../lib/proposal-types.ts";
import { LEAVE_OPEN, retainedOf, reviewOptionsOf } from "../lib/stack-review.ts";
import {
  RECOMMENDED,
  REVIEW_CHOICE,
  REVIEW_CHOICE_HINT,
  REVIEW_CHOICE_LATER,
} from "../lib/technical-labels.ts";

/**
 * « Option retenue » d'un choix de la stack en relecture (TK-115e) : modifiable tant que la proposition est à relire,
 * lue seule une fois acceptée.
 */
export function ReviewStackChoice({
  proposal,
  pick,
  onPick,
  later = true,
  hint = REVIEW_CHOICE_HINT,
}: {
  proposal: ProposalOutput;
  pick: string | undefined;
  onPick: (value: string) => void;
  /** Faux : pas de carte « À trancher plus tard » (relecture des choix enregistrés, où « Rejeter » le dit). */
  later?: boolean;
  hint?: string;
}) {
  const pending = proposal.status === "pending";
  const recommended = proposal.content.recommended;
  return (
    <ProposalDetailSection title={REVIEW_CHOICE} variant="label">
      <RadioCardGroup
        aria-label={REVIEW_CHOICE}
        value={retainedOf(proposal, pick)}
        disabled={!pending}
        onValueChange={onPick}
      >
        {[...reviewOptionsOf(proposal.content), ...(later ? [LEAVE_OPEN] : [])].map((option) => (
          <RadioCard
            key={option}
            value={option}
            density="compact"
            className="max-md:min-h-11"
            title={
              <span className="min-w-0 break-words">
                {option === LEAVE_OPEN ? REVIEW_CHOICE_LATER : option}
              </span>
            }
            {...(option === recommended ? { badge: RECOMMENDED } : {})}
          />
        ))}
      </RadioCardGroup>
      {pending ? <p className="text-caption font-normal text-muted-foreground">{hint}</p> : null}
    </ProposalDetailSection>
  );
}
