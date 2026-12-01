"use client";

import type { StackSummary } from "@koklo/contract";
import type { ProposalDecision } from "@koklo/ui";
import { useState } from "react";
import { acceptableOf, type ChoiceRow, choiceRowsOf, NO_CHOICES_STATE } from "./choices-review.ts";
import { LEAVE_OPEN } from "./stack-review.ts";

const without = <T>(record: Readonly<Record<string, T>>, id: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));

/** Sélection : le choix demandé, sinon le premier à relire (puis le premier tout court). */
const selectedOf = (rows: readonly ChoiceRow[], asked: string | undefined) =>
  rows.find((row) => row.choice.specId === asked) ??
  rows.find((row) => row.proposal.status === "pending") ??
  rows[0];

/** Décisions de la relecture des choix enregistrés ; rien n'est écrit avant « Enregistrer ». */
export function useChoicesReview(choices: readonly StackSummary[]) {
  const [state, setState] = useState(NO_CHOICES_STATE);
  const [asked, select] = useState<string | undefined>();
  /** Choix qu'on a voulu accepter sans option cochée. */
  const [refused, setRefused] = useState<string | undefined>();
  const rows = choiceRowsOf(choices, state);
  const answer = (answers: Record<string, string | null>) =>
    setState((now) => ({ ...now, decided: { ...now.decided, ...answers } }));
  return {
    rows,
    selected: selectedOf(rows, asked),
    select,
    refused,
    pick: (id: string, option: string) => {
      setRefused(undefined);
      setState((now) => ({ ...now, picks: { ...now.picks, [id]: option } }));
    },
    decide: (id: string, decision: ProposalDecision) => {
      setRefused(undefined);
      if (decision === "rejected") return answer({ [id]: null });
      if (decision === "pending") {
        return setState((now) => ({ ...now, decided: without(now.decided, id) }));
      }
      const row = rows.find((candidate) => candidate.choice.specId === id);
      if (!row || row.option === LEAVE_OPEN) return setRefused(id);
      answer({ [id]: row.option });
    },
    acceptAll: (among: readonly ChoiceRow[] = rows) =>
      answer(Object.fromEntries(acceptableOf(among).map((r) => [r.choice.specId, r.option]))),
  };
}

export type ChoicesReviewModel = ReturnType<typeof useChoicesReview>;
