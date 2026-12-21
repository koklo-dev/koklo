import { useState } from "react";
import { callOperation } from "../lib/api.ts";

export type Decision = "approved" | "sent" | "failed" | "denied" | "expired" | null;

/** What the server says of a request: a decision made before a reload shows on the card at once. */
export const decisionOf = (status: string | undefined): Decision =>
  status === "denied"
    ? "denied"
    : status === "expired"
      ? "expired"
      : status === "done"
        ? "sent"
        : status === "failed"
          ? "failed"
          : status === "approved"
            ? "approved"
            : null;

/**
 * How a client's request ended when the server ran it on her click (`agents.approveConfirmation`): `note` is Koklo's own
 * sentence, also written into the conversation. Absent for the team's agent, which runs its approved call on its next turn.
 */
export interface CardOutcome {
  readonly outcome?: "done" | "failed" | "denied";
  readonly note?: string;
}

/**
 * The person's own decision on a confirmation card: `agents.approveConfirmation` or `agents.denyConfirmation`, on the
 * screen door, as the person. A failure keeps the buttons, so she can decide again. The decision is then reported
 * (`onDecided`): a client's card shows how it ended and Koklo's own note; the team's tells Koklo in the thread, whose next
 * identical call runs the operation once. `decide` says whether the decision went through.
 */
export function useCardDecision(
  card: { readonly confirmationId: string; readonly status?: string | undefined },
  onDecided: (approved: boolean, outcome: CardOutcome | undefined) => void,
) {
  const [decision, setDecision] = useState<Decision>(decisionOf(card.status));
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const decide = async (approved: boolean): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const result = await callOperation<CardOutcome | undefined>(
        approved ? "agents.approveConfirmation" : "agents.denyConfirmation",
        { confirmationId: card.confirmationId },
      );
      setFailed(false);
      setDecision(
        result?.outcome === "done"
          ? "sent"
          : result?.outcome === "failed"
            ? "failed"
            : approved
              ? "approved"
              : "denied",
      );
      onDecided(approved, result);
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { decision, failed, busy, decide };
}
