"use client";

import type { ProposalDecision } from "@koklo/ui";
import { useState } from "react";
import type { ProposalOutput } from "../lib/proposal-types.ts";
import { isDomainProposal } from "./features-review-content.tsx";
import { proposalFormOf } from "./proposal-forms.tsx";

interface Options {
  proposal: ProposalOutput;
  /** Seule une proposition à relire se corrige. */
  pending: boolean;
  onDecide: (id: string, decision: ProposalDecision, edited?: Record<string, unknown>) => void;
}

/**
 * Correction à la main d'une proposition avant acceptation : sur place (fonctionnalité, critères, section avec
 * l'éditeur partagé, TK-115l) ou dans le formulaire de son type (TK-115m).
 */
export function useProposalCorrection({ proposal, pending, onDecide }: Options) {
  const [editing, setEditing] = useState<string | null>(null);
  const domain = isDomainProposal(proposal);
  const inPlace = !domain || proposal.kind === "doc_section";
  const form = inPlace ? null : proposalFormOf(proposal);
  const open = pending && editing === proposal.id;
  return {
    domain,
    inPlace: open && inPlace,
    form: open ? form : null,
    /** Absent : rien à corriger ici. */
    start: pending && (inPlace || form) ? () => setEditing(proposal.id) : undefined,
    cancel: () => setEditing(null),
    accept: (edited: Record<string, unknown>) => {
      setEditing(null);
      onDecide(proposal.id, "accepted", edited);
    },
  };
}
