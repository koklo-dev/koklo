"use client";

import { useState } from "react";
import type { ProposalOutput } from "./proposal-types.ts";
import { retainedOf, stackEditOf } from "./stack-review.ts";

/**
 * Options cochées à la main en relecture, par proposition. Tant que rien n'est coché, rien n'est corrigé : le serveur
 * retient la recommandée (TK-115e).
 */
export function useStackPicks() {
  const [picks, setPicks] = useState<Readonly<Record<string, string>>>({});
  return {
    pickOf: (id: string): string | undefined => picks[id],
    pick: (id: string, value: string) => setPicks((all) => ({ ...all, [id]: value })),
    /** Une décision enregistrée rend la main au contenu de la proposition. */
    clear: (id: string) =>
      setPicks((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id))),
    /** Contenu corrigé d'une proposition cochée à la main ; `undefined` : à accepter telle quelle. */
    editedOf: (proposal: ProposalOutput | undefined): Record<string, unknown> | undefined => {
      if (proposal?.kind !== "stack") return undefined;
      const picked = picks[proposal.id];
      if (picked === undefined) return undefined;
      return stackEditOf(proposal.content, retainedOf(proposal, picked));
    },
  };
}

export type StackPicks = ReturnType<typeof useStackPicks>;
