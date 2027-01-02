/**
 * The client's trials as she reads them (sprint 10, KO-1005 and KO-1006), pure: each trial's state in her words, what a
 * group and the campaign count as done, and the answer she reads once she sent a return. The operations give the facts,
 * her window gives the words.
 */

/**
 * A trial's state for her: to do, it works, it works and her idea went to the next version (her return was classified
 * as a change request: the site works as signed), her return was sent, or to replay after a fix.
 */
export const CLIENT_TRIAL_STATES = [
  "to_do",
  "works",
  "idea_sent",
  "returned",
  "to_replay",
] as const;
export type ClientTrialState = (typeof CLIENT_TRIAL_STATES)[number];

/** A return of a trial, as far as her answer reads it: its class and whether it closed (its defect's ticket done). */
export interface TrialReturnFact {
  readonly class: string;
  readonly closed: boolean;
}

/**
 * Her trial's state: a trial returned (or working) whose latest return is a change request reads `idea_sent` (board
 * FinMarieEssaisGroupe, `Ça marche · idée envoyée`, the sprint's rule where the boards differ); otherwise the trial's own
 * state.
 */
export function clientTrialState(state: string, latest: TrialReturnFact | null): ClientTrialState {
  if ((state === "returned" || state === "works") && latest?.class === "change") return "idea_sent";
  if (state === "works" || state === "returned" || state === "to_replay") return state;
  return "to_do";
}

/** A trial she played (`7 essais faits sur 12`): it works, her idea was sent, or her return was. */
export const isPlayed = (state: ClientTrialState): boolean =>
  state === "works" || state === "idea_sent" || state === "returned";

/** A group's state in her overview: `Fait` once every trial is played and none waits on a return, `Retour envoyé`, `À faire`. */
export type ClientGroupState = "done" | "returned" | "to_do";

export function clientGroupState(states: readonly ClientTrialState[]): ClientGroupState {
  if (states.includes("returned")) return "returned";
  return states.length > 0 && states.every(isPlayed) ? "done" : "to_do";
}

/**
 * The answer she reads under her words once she sent a return (board FinMarieEssaiReponse): the team looks at it (not
 * classified yet), corrects it (a defect), noted it for the next version (a change request), or fixed it so she may
 * try again (the defect's ticket done, the trial back to replay).
 */
export const ANSWER_KINDS = ["looking", "fixing", "next_version", "fixed"] as const;
export type AnswerKind = (typeof ANSWER_KINDS)[number];

export function answerOf(state: string, latest: TrialReturnFact): AnswerKind {
  if (latest.class === "change") return "next_version";
  if (latest.class === "blocking" || latest.class === "minor") {
    return latest.closed || state === "to_replay" ? "fixed" : "fixing";
  }
  return "looking";
}
