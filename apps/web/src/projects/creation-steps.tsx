import type { ProjectCreationStatus } from "@koklo/contract";
import { Button, Icon } from "@koklo/ui";
import type { Ref } from "react";
import { useMessages, type WebMessages } from "../lib/i18n.tsx";

type Step = ProjectCreationStatus["steps"][number];

const GLYPHS = {
  done: "check_circle",
  running: "progress_activity",
  waiting: "radio_button_unchecked",
  failed: "error",
} as const;

const STATE_WORDS = {
  done: "web.newProject.stateDone",
  running: "web.newProject.stateRunning",
  waiting: "web.newProject.stateWaiting",
  failed: "web.newProject.stateFailed",
} as const;

const FAILURE_WORDS = {
  unavailable: "web.newProject.failureUnavailable",
  refused: "web.newProject.failureRefused",
  missing: "web.newProject.failureMissing",
  unexpected: "web.newProject.failureUnexpected",
} as const;

/** With repositories on the disk (development) nothing is said about GitHub: the disk is what may not answer. */
const LOCAL_FAILURE_WORDS = {
  unavailable: "web.newProject.failureUnavailableLocal",
  refused: "web.newProject.failureUnexpected",
  missing: "web.newProject.failureMissingLocal",
  unexpected: "web.newProject.failureUnexpected",
} as const;

/** The sentence for a failed step, in the words of where the repositories live. */
export const failureWord = (
  m: WebMessages,
  code: keyof typeof FAILURE_WORDS,
  local: boolean,
): string => m[(local ? LOCAL_FAILURE_WORDS : FAILURE_WORDS)[code]]();

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** What each step is called and says under its name, from the facts the status carries. */
export function describeStep(
  m: WebMessages,
  status: ProjectCreationStatus,
  step: Step["id"],
  organization: string,
  local = false,
): { label: string; detail: string } {
  const repository = `${status.repo.owner}/${status.repo.name}`;
  if (step === "project")
    return {
      label: m["web.newProject.stepProject"](),
      detail: m["web.newProject.stepProjectDetail"]({ name: status.name, organization }),
    };
  if (step === "repository")
    return {
      label:
        status.mode === "create"
          ? local
            ? m["web.newProject.stepRepositoryLocal"]()
            : m["web.newProject.stepRepository"]()
          : local
            ? m["web.newProject.stepRepositoryLinkedLocal"]()
            : m["web.newProject.stepRepositoryLinked"](),
      detail: m["web.newProject.stepRepositoryDetail"]({ repository, branch: status.repo.branch }),
    };
  if (step === "spec")
    return status.idea
      ? {
          label: m["web.newProject.stepSpec"](),
          detail: m["web.newProject.stepSpecDetail"](),
        }
      : {
          label: m["web.newProject.stepSpecEmpty"](),
          detail: m["web.newProject.stepSpecEmptyDetail"](),
        };
  // Her invitation goes when the project is made (KO-304): the step reports it, or says she is only noted.
  const email = status.client?.email ?? "";
  if (status.client?.invited === false)
    return {
      label: m["web.newProject.stepClientNoted"](),
      detail: m["web.newProject.stepClientNotedDetail"]({ email }),
    };
  return {
    label: m["web.newProject.stepClient"]({ name: firstName(status.client?.name ?? "") }),
    detail: m["web.newProject.stepClientDetail"]({ email }),
  };
}

export interface CreationStepsProps {
  readonly status: ProjectCreationStatus;
  readonly organization: string;
  /** The repositories live on the disk (development): no word about GitHub. */
  readonly local?: boolean;
  readonly retrying: boolean;
  readonly onRetry: () => void;
  readonly retryRef: Ref<HTMLButtonElement>;
}

/**
 * The steps of a creation, as the worker has taken them (board FinProjetCreation): a check once a step is done, a ring
 * while it runs, and on the one that failed what happened and the retry button. Each state is also written for a screen
 * reader, since an icon says nothing to it.
 */
export function CreationSteps({
  status,
  organization,
  local = false,
  retrying,
  onRetry,
  retryRef,
}: CreationStepsProps) {
  const m = useMessages();
  const steps = status.steps.filter((step) => step.id !== "client" || status.client !== null);
  return (
    <ol className="np-steps" aria-label={m["web.newProject.steps"]()}>
      {steps.map((step) => {
        const { label, detail } = describeStep(m, status, step.id, organization, local);
        const failed = step.state === "failed";
        return (
          <li key={step.id} className="np-step" data-state={step.state}>
            <Icon name={GLYPHS[step.state]} size={22} className="np-step__icon" />
            <div className="np-step__text">
              <span className="np-step__label">
                {label}
                <span className="ko-visually-hidden">{`, ${m[STATE_WORDS[step.state]]()}`}</span>
              </span>
              <span className="np-step__detail">
                {failed && status.failure ? failureWord(m, status.failure.code, local) : detail}
              </span>
            </div>
            {failed ? (
              <Button
                ref={retryRef}
                variant="secondary"
                size="sm"
                className="np-step__retry"
                disabled={retrying}
                onClick={onRetry}
              >
                {m["web.newProject.retry"]()}
              </Button>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
