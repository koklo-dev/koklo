/**
 * The drawing sessions (KO-804), pure: when a session went silent, what the team reads of who draws, and the steps an
 * agent reports. The operations read and write `mockups_drawings`; these functions decide.
 */
import type { DrawingStep } from "../db/tables.ts";

/** A session with no step for this long is shown "L'agent ne répond plus". */
export const SILENT_AFTER_MS = 30 * 60_000;

export const DRAWING_STATES = ["running", "pushed", "failed", "abandoned"] as const;
export type DrawingState = (typeof DRAWING_STATES)[number];

export const STEP_STATES = ["done", "current", "next"] as const;
export type StepState = (typeof STEP_STATES)[number];

/** At most this many steps are kept: the plan of a drawing, not its log. */
export const MAX_STEPS = 20;

/** When the session last showed a sign of life: its last step, else its launch. */
export function lastActivityOf(session: {
  readonly startedAt: Date;
  readonly steps: readonly DrawingStep[];
}): Date {
  let last = session.startedAt.getTime();
  for (const step of session.steps) {
    const at = Date.parse(step.at);
    if (Number.isFinite(at) && at > last) last = at;
  }
  return new Date(last);
}

/** Whether a running session has said nothing for 30 minutes. */
export function isSilent(
  session: { readonly startedAt: Date; readonly steps: readonly DrawingStep[] },
  now: Date,
): boolean {
  return now.getTime() - lastActivityOf(session).getTime() >= SILENT_AFTER_MS;
}

/**
 * The steps as the agent reports them, the whole list each time: a step already reported with the same label and
 * state keeps when it was reported, so "since" stays true; a changed one is reported now.
 */
export function mergeSteps(
  before: readonly DrawingStep[],
  reported: readonly { readonly label: string; readonly state: StepState }[],
  now: Date,
): DrawingStep[] {
  return reported.slice(0, MAX_STEPS).map((step) => {
    const same = before.find(
      (held) => held.label === step.label && (held.state ?? "done") === step.state,
    );
    return { label: step.label, state: step.state, at: same?.at ?? now.toISOString() };
  });
}

/**
 * What the Agent tab names the drawer with: a token named "Claude Code · poste de Léa" is "Claude Code" (the part
 * before the middle dot, as KO-709 names tokens after the machine), any other name whole.
 */
export function agentOf(name: string): string {
  const head = name.split(/\s+·\s+/)[0]?.trim();
  return head || name.trim();
}
