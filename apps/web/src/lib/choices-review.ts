import type { SpecOperation, StackSummary } from "@koklo/contract";
import type { ProposalOutput } from "./proposal-types.ts";
import { LEAVE_OPEN, retainedOf, stackEditOf } from "./stack-review.ts";

/**
 * Relecture des choix enregistrés « à trancher » (TK-115f), sans l'agent : mêmes gestes que la relecture de ses
 * propositions, décisions gardées à l'écran jusqu'à l'enregistrement. Pur.
 */
export interface ChoicesState {
  /** Option cochée à la main, par choix. */
  picks: Readonly<Record<string, string>>;
  /** Option acceptée, ou `null` : gardé à trancher. Absent : à relire. */
  decided: Readonly<Record<string, string | null>>;
}

export const NO_CHOICES_STATE: ChoicesState = { picks: {}, decided: {} };

export interface ChoiceRow {
  choice: StackSummary;
  /** Le choix vu comme une proposition : il se lit et se coche avec les mêmes composants. */
  proposal: ProposalOutput;
  /** Option cochée ou acceptée ; `LEAVE_OPEN` : aucune. */
  option: string;
}

const proposalOf = (
  choice: StackSummary,
  status: ProposalOutput["status"],
  accepted: string | undefined,
) => {
  const content: Record<string, unknown> = { ...choice };
  return {
    id: choice.specId,
    kind: "stack",
    title: choice.role,
    rationale: choice.why,
    content: accepted === undefined ? content : stackEditOf(content, accepted),
    status,
    appliedBatchId: null,
  } as unknown as ProposalOutput;
};

/** Une acceptation dont l'option a disparu entre deux lectures redevient à relire. */
function rowOf(choice: StackSummary, { picks, decided }: ChoicesState): ChoiceRow {
  const answer = decided[choice.specId];
  const accepted = answer && choice.options.includes(answer) ? answer : undefined;
  let status: ProposalOutput["status"] = "pending";
  if (accepted !== undefined) status = "accepted";
  else if (answer === null) status = "rejected";
  const proposal = proposalOf(choice, status, accepted);
  return { choice, proposal, option: accepted ?? retainedOf(proposal, picks[choice.specId]) };
}

export const choiceRowsOf = (choices: readonly StackSummary[], state: ChoicesState): ChoiceRow[] =>
  choices.map((choice) => rowOf(choice, state));

/** Les choix à relire qui ont une option cochée : ce que « Accepter les recommandés » retient. */
export const acceptableOf = (rows: readonly ChoiceRow[]): ChoiceRow[] =>
  rows.filter((row) => row.proposal.status === "pending" && row.option !== LEAVE_OPEN);

/** Une `stack.update` par choix accepté, dans l'ordre de la liste. */
export const choiceOperationsOf = (rows: readonly ChoiceRow[]): SpecOperation[] =>
  rows.flatMap(({ choice, proposal, option }) =>
    proposal.status === "accepted"
      ? [{ kind: "stack.update", specId: choice.specId, status: "chosen", choice: option }]
      : [],
  );
