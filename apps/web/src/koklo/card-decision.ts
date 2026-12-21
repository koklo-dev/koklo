import { useState } from "react";
import { callOperation } from "../lib/api.ts";

export type Decision = "approved" | "denied" | "expired" | null;

/** What the server says of a request: a decision made before a reload shows on the card at once. */
export const decisionOf = (status: string | undefined): Decision =>
  status === "denied"
    ? "denied"
    : status === "expired"
      ? "expired"
      : status === "approved" || status === "done" || status === "failed"
        ? "approved"
        : null;

/**
 * The person's own decision on a confirmation card: `agents.approveConfirmation` or `agents.denyConfirmation`, on the
 * screen door, as the person. A failure keeps the buttons, so she can decide again; the decision is then told to Koklo
 * in the thread (`onDecided`), whose next identical call runs the operation once.
 */
export function useCardDecision(
  card: { readonly confirmationId: string; readonly status?: string | undefined },
  onDecided: (approved: boolean) => void,
) {
  const [decision, setDecision] = useState<Decision>(decisionOf(card.status));
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const decide = async (approved: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await callOperation(approved ? "agents.approveConfirmation" : "agents.denyConfirmation", {
        confirmationId: card.confirmationId,
      });
      setFailed(false);
      setDecision(approved ? "approved" : "denied");
      onDecided(approved);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return { decision, failed, busy, decide };
}
