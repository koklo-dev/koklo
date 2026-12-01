"use client";

import { RadioCard, RadioCardGroup } from "@koklo/ui";
import { useId } from "react";
import type { ProposalOutput } from "../lib/proposal-types.ts";
import { LEAVE_OPEN, retainedOf, reviewOptionsOf } from "../lib/stack-review.ts";
import {
  RECOMMENDED,
  REVIEW_CHOICE,
  REVIEW_CHOICE_HINT,
  REVIEW_CHOICE_LATER,
} from "../lib/technical-labels.ts";
import { STACK_FIELD_LABEL } from "./technical-stack-fiche.tsx";

/**
 * « Option retenue » d'un choix de la stack en relecture (TK-115e) : modifiable tant que la proposition est à relire,
 * lue seule une fois acceptée.
 */
export function ReviewStackChoice({
  proposal,
  pick,
  onPick,
}: {
  proposal: ProposalOutput;
  pick: string | undefined;
  onPick: (value: string) => void;
}) {
  const labelId = useId();
  const pending = proposal.status === "pending";
  const recommended = proposal.content.recommended;
  return (
    <section aria-labelledby={labelId} className="flex min-w-0 flex-col gap-1.5">
      <h3 id={labelId} className={STACK_FIELD_LABEL}>
        {REVIEW_CHOICE}
      </h3>
      <RadioCardGroup
        aria-labelledby={labelId}
        value={retainedOf(proposal, pick)}
        disabled={!pending}
        onValueChange={onPick}
      >
        {[...reviewOptionsOf(proposal.content), LEAVE_OPEN].map((option) => (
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
      {pending ? (
        <p className="text-caption font-normal text-muted-foreground">{REVIEW_CHOICE_HINT}</p>
      ) : null}
    </section>
  );
}
