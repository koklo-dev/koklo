import { CLIENT_CODE_EXPIRES_IN_MINUTES } from "@koklo/contract";
import { avatarToneOf } from "@koklo/shell";
import { Icon } from "@koklo/ui";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { useMessages } from "../lib/i18n.tsx";
import "./invitation.css";
import type { InvitationFacts } from "./invitation-screen.tsx";
import { OrganizationMark } from "./organization-mark.tsx";
import { CodeBoxes, type CodeProblem, SignInFrame } from "./sign-in-screen.tsx";
import { firstNameOf, type PersonView, personOf, useFocusOnMount } from "./welcome-screen.tsx";

/**
 * The client's side of the invitation (KO-305): her screens are the agency's, not Koklo's. They show the agency's mark,
 * speak of her project, offer no GitHub and no technical footer, and the only way in is the code sent to her address.
 */

/** The sentence with a part in bold: the message gives the place, the screen gives the markup. */
function withBold(text: (token: string) => string, bold: string): ReactNode {
  const token = "\u0000";
  const [before = "", after = ""] = text(token).split(token);
  return (
    <>
      {before}
      <b>{bold}</b>
      {after}
    </>
  );
}

/** The agency's mark above a title: the first thing a client sees is who invites her. */
function AgencyMark({ invitation }: { invitation: InvitationFacts }) {
  return (
    <div className="invite-marks" aria-hidden="true">
      <OrganizationMark
        name={invitation.organization.name}
        logo={invitation.organization.logo}
        logoColor={invitation.organization.logoColor}
        className="invite-org"
      />
    </div>
  );
}

export interface ClientWelcomeViewProps {
  readonly invitation: InvitationFacts;
  readonly email: string;
  /** She is signed in with the invited address: the button opens her project, nothing is sent. */
  readonly signedIn: boolean;
  /** What the click is doing: sending the code, or opening the project. */
  readonly busy: "idle" | "code" | "join";
  readonly error?: string | undefined;
  readonly onStart: () => void;
}

/** FinMarieInvitation, once the email's button is opened: her address and "Recevoir mon code" (the click sends it). */
export function ClientWelcomeView(props: ClientWelcomeViewProps) {
  const m = useMessages();
  const title = useFocusOnMount<HTMLHeadingElement>();
  const { invitation, busy } = props;
  const organization = invitation.organization.name;
  const working = busy !== "idle";
  return (
    <SignInFrame footer="legal">
      <section className="signin-card invite-card" aria-labelledby="invite-title">
        <div className="invite-head">
          <AgencyMark invitation={invitation} />
          <h1 className="invite-title" id="invite-title" ref={title} tabIndex={-1}>
            {m["web.client.welcomeTitle"]()}
          </h1>
          <p className="invite-lead">
            {invitation.project
              ? m["web.client.welcomeLead"]({ organization, project: invitation.project })
              : m["web.client.welcomeLeadNoProject"]({ organization })}
          </p>
        </div>
        <div className="invite-actions">
          <button
            type="button"
            className="signin-primary"
            aria-disabled={working ? "true" : undefined}
            aria-describedby="invite-note"
            onClick={() => {
              if (!working) props.onStart();
            }}
          >
            {busy === "code"
              ? m["web.client.sendingCode"]()
              : busy === "join"
                ? m["web.client.opening"]()
                : props.signedIn
                  ? m["web.client.openProject"]()
                  : m["web.client.getCode"]()}
          </button>
          <p className="invite-note" id="invite-note">
            {props.signedIn
              ? m["web.client.signedInNote"]({ email: props.email })
              : withBold((token) => m["web.client.welcomeNote"]({ email: token }), props.email)}
          </p>
        </div>
        {props.error ? (
          <p className="signin-code-error invite-error" role="alert">
            {props.error}
          </p>
        ) : null}
      </section>
    </SignInFrame>
  );
}

export interface ClientCodeViewProps {
  readonly invitation: InvitationFacts;
  readonly email: string;
  readonly code: string;
  readonly onCode: (code: string) => void;
  readonly onSubmit: () => void;
  readonly checking: boolean;
  readonly problem?: CodeProblem | undefined;
  /** Seconds before a new code may be asked for; 0 when it may. */
  readonly resendIn: number;
  /** A new code is being asked for: the buttons that ask wait for the answer. */
  readonly resending?: boolean;
  readonly onResend: () => void;
  /** Said to a screen reader without moving focus (a new code has been sent). */
  readonly notice?: string | undefined;
  /** The new code could not be asked for (too many emails, Koklo not answering). */
  readonly error?: string | undefined;
}

/**
 * FinMarieCode and FinMarieCodeFaux: the 6 boxes for the code sent to her address, the wrong code with what is left, and
 * "Renvoyer un code". A code that expired or ran out of tries is dead: the main button then asks for a new one.
 */
export function ClientCodeView(props: ClientCodeViewProps) {
  const m = useMessages();
  const leadId = useId();
  const problemId = useId();
  const { problem } = props;
  const dead = problem?.kind === "expired" || problem?.kind === "tooMany";
  const problemText = !problem
    ? undefined
    : problem.kind === "incomplete"
      ? m["web.signIn.codeIncomplete"]()
      : problem.kind === "wrong"
        ? m["web.signIn.codeWrong"]({ left: problem.left })
        : problem.kind === "expired"
          ? m["web.client.codeExpired"]({ minutes: CLIENT_CODE_EXPIRES_IN_MINUTES })
          : problem.kind === "tooMany"
            ? m["web.client.codeTooMany"]()
            : m["web.signIn.codeFailed"]();
  const canResend = props.resendIn <= 0 && !props.resending;
  const newCode = useRef<HTMLButtonElement>(null);
  // A dead code leaves nothing to type: the keyboard goes to the button that gives a new one.
  useEffect(() => {
    if (dead) newCode.current?.focus();
  }, [dead]);
  return (
    // FinMarieCode has no footer: the privacy and legal notices are on the screens before and after it, and in her menu.
    <SignInFrame footer={false}>
      <section className="signin-card invite-card" aria-labelledby="invite-title">
        <div className="invite-head">
          <AgencyMark invitation={props.invitation} />
          <h1 className="invite-title" id="invite-title">
            {m["web.client.welcomeTitle"]()}
          </h1>
          <p className="invite-lead" id={leadId}>
            {withBold((token) => m["web.client.codeLead"]({ email: token }), props.email)}
          </p>
        </div>
        <form
          className="client-code-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (dead) {
              if (canResend) props.onResend();
            } else if (!props.checking && !props.resending) props.onSubmit();
          }}
        >
          <CodeBoxes
            value={props.code}
            onChange={props.onCode}
            invalid={problem?.kind === "wrong"}
            readOnly={dead}
            autoFocus
            describedBy={problemText ? `${leadId} ${problemId}` : leadId}
          />
          <p className="signin-code-error" id={problemId} role="alert">
            {problemText}
          </p>
          <button
            ref={newCode}
            type="submit"
            className="signin-primary signin-primary--compact signin-actions"
            aria-disabled={
              props.checking || props.resending || (dead && !canResend) ? "true" : undefined
            }
          >
            {props.checking
              ? m["web.signIn.codeChecking"]()
              : props.resending
                ? m["web.client.sendingCode"]()
                : dead
                  ? canResend
                    ? m["web.client.newCode"]()
                    : m["web.client.newCodeIn"]({ seconds: props.resendIn })
                  : m["web.signIn.codeContinue"]()}
          </button>
        </form>
        <p className="signin-more">
          {m["web.signIn.nothingReceived"]()}{" "}
          <button
            type="button"
            className="signin-quiet signin-quiet--strong"
            aria-disabled={canResend ? undefined : "true"}
            onClick={() => {
              if (canResend) props.onResend();
            }}
          >
            {props.resending
              ? m["web.client.sendingCode"]()
              : canResend
                ? m["web.client.resend"]()
                : m["web.client.resendIn"]({ seconds: props.resendIn })}
          </button>
        </p>
        {props.error ? (
          <p className="signin-code-error" role="alert">
            {props.error}
          </p>
        ) : null}
        <p className="signin-notice" role="status">
          {props.notice}
        </p>
      </section>
    </SignInFrame>
  );
}

export interface ClientArrivalViewProps {
  readonly person: PersonView;
  readonly organization: string;
  readonly project: string | null;
  /** Who of the agency invited her, as her contact; none when that person has left since. */
  readonly contact?: string | null;
  readonly onOpen: () => void;
}

/**
 * Where the client lands after the acceptance (board FinMarieArrivee): how it will go, in three steps, and the button
 * that opens her own desktop (KO-306), which is `/`.
 */
export function ClientArrivalView(props: ClientArrivalViewProps) {
  const m = useMessages();
  const title = useFocusOnMount<HTMLHeadingElement>();
  const name = personOf(props.person);
  const contact = props.contact ? firstNameOf(props.contact, "") : null;
  return (
    <SignInFrame person={name} footer="legal">
      <section className="signin-card" aria-labelledby="invite-title">
        <div className="signin-who">
          <span
            className="signin-avatar ko-shell-avatar"
            data-tone={avatarToneOf(name.name)}
            aria-hidden="true"
          >
            {name.initials}
          </span>
          <div className="signin-who-text">
            <h1 className="signin-who-title" id="invite-title" ref={title} tabIndex={-1}>
              {m["web.client.arrivalTitle"]({
                firstName: firstNameOf(props.person.name, props.person.email),
              })}
            </h1>
            <span className="signin-who-detail">
              {props.project
                ? m["web.client.arrivalText"]({
                    project: props.project,
                    organization: props.organization,
                  })
                : m["web.client.arrivalTextNoProject"]({ organization: props.organization })}
            </span>
          </div>
        </div>
        <p className="signin-intro">{m["web.client.arrivalIntro"]()}</p>
        <ol className="signin-steps">
          {[
            {
              icon: "edit_note",
              label: contact
                ? m["web.client.arrivalStepIdea"]({ contact })
                : m["web.client.arrivalStepIdeaTeam"](),
              detail: m["web.client.arrivalStepIdeaDetail"](),
            },
            {
              icon: "task_alt",
              label: m["web.client.arrivalStepValidate"](),
              detail: m["web.client.arrivalStepValidateDetail"](),
            },
            {
              icon: "rocket_launch",
              label: m["web.client.arrivalStepTry"](),
              detail: m["web.client.arrivalStepTryDetail"](),
            },
          ].map((step) => (
            <li key={step.icon} className="signin-step signin-step--ahead">
              <Icon className="signin-step-icon" size={22} name={step.icon} />
              <span className="signin-step-text">
                <span className="signin-step-label">{step.label}</span>
                <span className="signin-step-detail">{step.detail}</span>
              </span>
            </li>
          ))}
        </ol>
        <button type="button" className="ready-open invite-open" onClick={props.onOpen}>
          {m["web.client.openProject"]()}
        </button>
      </section>
    </SignInFrame>
  );
}
