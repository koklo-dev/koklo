import type { PublicInvitation, Role } from "@koklo/contract";
import { avatarToneOf, initialsOf } from "@koklo/shell";
import { Icon } from "@koklo/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useLocale, useMessages, type WebMessageKey, type WebMessages } from "../lib/i18n.tsx";
import "./invitation.css";
import { OrganizationMark } from "./organization-mark.tsx";
import { SignInFrame } from "./sign-in-screen.tsx";
import { type PersonView, personOf, useFocusOnMount } from "./welcome-screen.tsx";

/** What the page of an invitation knows of a pending or expired one (`PublicInvitation` once it is open). */
export type InvitationFacts = PublicInvitation & {
  readonly organization: NonNullable<PublicInvitation["organization"]>;
};

/** The words of a role, as the screen writes them (the Retour screen's own list); a role it cannot read is just "member". */
export function roleLabel(m: WebMessages, role: Role | null): string {
  return role ? m[`web.role.${role}`]() : m["web.role.unspecified"]();
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** What the role lets the person do, in plain words: the board's list, by role. */
const CAPABILITIES: Readonly<Record<Role, readonly WebMessageKey[]>> = {
  owner: [
    "web.invitation.can.owner.manage",
    "web.invitation.can.owner.projects",
    "web.invitation.can.agent",
  ],
  admin: [
    "web.invitation.can.owner.manage",
    "web.invitation.can.owner.projects",
    "web.invitation.can.agent",
  ],
  dev: [
    "web.invitation.can.dev.tickets",
    "web.invitation.can.dev.projects",
    "web.invitation.can.agent",
  ],
  designer: [
    "web.invitation.can.designer.spec",
    "web.invitation.can.designer.projects",
    "web.invitation.can.agent",
  ],
  client: ["web.invitation.can.designer.projects"],
  business: ["web.invitation.can.designer.projects"],
};

const CAPABILITY_ICONS: Readonly<Record<string, string>> = {
  "web.invitation.can.owner.manage": "admin_panel_settings",
  "web.invitation.can.owner.projects": "folder_open",
  "web.invitation.can.dev.tickets": "confirmation_number",
  "web.invitation.can.dev.projects": "folder_open",
  "web.invitation.can.designer.spec": "edit_note",
  "web.invitation.can.designer.projects": "folder_open",
  "web.invitation.can.agent": "smart_toy",
};

const GITHUB_MARK =
  "M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z";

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

export interface InvitationViewProps {
  readonly invitation: InvitationFacts;
  /** The invited address, shown in the note under the button. */
  readonly email: string;
  /** She is signed in with the invited address: the button joins at once, nothing is sent by email. */
  readonly signedIn: boolean;
  /** What this server offers. */
  readonly methods: { readonly github: boolean; readonly magicLink: boolean };
  /** What the click on the primary button is doing: sending the link, or joining. */
  readonly busy: "idle" | "link" | "github" | "join" | "decline";
  /** What went wrong, said in an alert under the buttons. */
  readonly error?: string | undefined;
  /** Said in a status under the buttons (the link was sent again). */
  readonly notice?: string | undefined;
  /** Her address is the invited one but was never confirmed: "send me the link" is offered next to the alert. */
  readonly unverified?: boolean | undefined;
  readonly onJoin: () => void;
  readonly onGithub: () => void;
  readonly onDecline: () => void;
  readonly onSendLink?: (() => void) | undefined;
}

/** "Decline the invitation?": asked before the invitation is closed for good; focus goes to the safe answer. */
function DeclineConfirm(props: {
  readonly organization: string;
  readonly pending: boolean;
  readonly onConfirm: () => void;
  readonly onKeep: () => void;
}) {
  const m = useMessages();
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => keep.current?.focus(), []);
  return (
    <fieldset className="invite-confirm">
      <legend>
        <b>{m["web.invitation.declineConfirmTitle"]({ organization: props.organization })}</b>
      </legend>
      <p>{m["web.invitation.declineConfirmText"]()}</p>
      <div className="invite-confirm-actions">
        <button type="button" className="signin-secondary" ref={keep} onClick={props.onKeep}>
          {m["web.invitation.declineKeep"]()}
        </button>
        <button
          type="button"
          className="signin-quiet signin-quiet--strong"
          aria-disabled={props.pending ? "true" : undefined}
          onClick={() => {
            if (!props.pending) props.onConfirm();
          }}
        >
          {props.pending ? m["web.invitation.declining"]() : m["web.invitation.declineConfirm"]()}
        </button>
      </div>
    </fieldset>
  );
}

/** What the page shows while the invitation is being read: a status, so a screen reader says it too. */
export function LoadingView() {
  const m = useMessages();
  return (
    <SignInFrame>
      <div className="invite-loading" role="status">
        <Icon name="progress_activity" className="signin-spin" size={24} />
        <span>{m["web.invitation.loading"]()}</span>
      </div>
    </SignInFrame>
  );
}

/** The invitation could not be read: Koklo is not answering, or this address asked too much. The person can try again. */
export function UnreachableView(props: {
  readonly rateLimited: boolean;
  /** The words of the refusal when the server gave them (with the seconds to wait). */
  readonly detail?: string | undefined;
  readonly onRetry: () => void;
}) {
  const m = useMessages();
  const title = useFocusOnMount<HTMLHeadingElement>();
  return (
    <SignInFrame>
      <section className="signin-card invite-card" aria-labelledby="invite-title">
        <div className="signin-head signin-head--tight">
          <span className="signin-badge signin-badge--amber" aria-hidden="true">
            <Icon name={props.rateLimited ? "hourglass_top" : "cloud_off"} size={32} />
          </span>
          <h1 className="signin-title" id="invite-title" ref={title} tabIndex={-1}>
            {props.rateLimited
              ? m["web.invitation.rateLimitedTitle"]()
              : m["web.invitation.unreachableTitle"]()}
          </h1>
          <p className="signin-lead" role="alert">
            {props.detail ?? m["web.invitation.unreachable"]()}
          </p>
        </div>
        <button
          type="button"
          className="signin-primary signin-primary--compact signin-actions--spaced"
          onClick={props.onRetry}
        >
          {m["web.invitation.retry"]()}
        </button>
      </section>
    </SignInFrame>
  );
}

/** FinInvitationAccepter: who invites, what the role allows, join with the link or with GitHub, refuse. */
export function InvitationView(props: InvitationViewProps) {
  const m = useMessages();
  const title = useFocusOnMount<HTMLHeadingElement>();
  const { invitation, busy } = props;
  const organization = invitation.organization.name;
  const role = roleLabel(m, invitation.role);
  // A role the page cannot read promises nothing: no list, a neutral line.
  const lines = invitation.role ? CAPABILITIES[invitation.role] : [];
  const [confirming, setConfirming] = useState(false);
  const working = busy !== "idle";
  const inviter = invitation.inviter;
  return (
    <SignInFrame>
      <section className="signin-card invite-card" aria-labelledby="invite-title">
        <div className="invite-head">
          <div className="invite-marks" aria-hidden="true">
            <OrganizationMark
              name={organization}
              logo={invitation.organization.logo}
              logoColor={invitation.organization.logoColor}
              className="invite-org"
            />
            {inviter ? (
              <span
                className="invite-inviter ko-shell-avatar"
                data-tone={avatarToneOf(inviter)}
                aria-hidden="true"
              >
                {initialsOf(inviter)}
              </span>
            ) : null}
          </div>
          <h1 className="invite-title" id="invite-title" ref={title} tabIndex={-1}>
            {m["web.invitation.joinTitle"]({ organization })}
          </h1>
          <p className="invite-lead">
            {inviter
              ? withBold((token) => m["web.invitation.invitedBy"]({ inviter, role: token }), role)
              : withBold((token) => m["web.invitation.invitedNoInviter"]({ role: token }), role)}
          </p>
        </div>
        {invitation.role ? (
          <ul className="invite-can" aria-label={m["web.invitation.canList"]()}>
            {lines.map((key) => (
              <li key={key}>
                <Icon name={CAPABILITY_ICONS[key] ?? "check"} size={20} />
                <span>{m[key]()}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="invite-can-unknown">{m["web.invitation.can.unknown"]()}</p>
        )}
        <>
          <div className="invite-actions">
            {props.methods.magicLink || props.signedIn ? (
              <>
                <button
                  type="button"
                  className="signin-primary"
                  aria-disabled={working ? "true" : undefined}
                  aria-describedby="invite-note"
                  onClick={() => {
                    if (!working) props.onJoin();
                  }}
                >
                  {busy === "link"
                    ? m["web.invitation.sendingLink"]()
                    : busy === "join"
                      ? m["web.invitation.joining"]()
                      : m["web.invitation.join"]({ organization })}
                </button>
                <p className="invite-note" id="invite-note">
                  {props.signedIn
                    ? m["web.invitation.signedInNote"]({ email: props.email })
                    : m["web.invitation.linkNote"]({ email: props.email })}
                </p>
              </>
            ) : null}
          </div>
          {props.error ? (
            <p className="signin-code-error invite-error" role="alert">
              {props.error}
            </p>
          ) : null}
          {props.unverified && props.onSendLink ? (
            <button
              type="button"
              className="signin-secondary"
              aria-disabled={working ? "true" : undefined}
              onClick={() => {
                if (!working) props.onSendLink?.();
              }}
            >
              {busy === "link"
                ? m["web.invitation.sendingLink"]()
                : m["web.invitation.unverifiedSend"]()}
            </button>
          ) : null}
          {props.notice ? (
            <p className="invite-notice" role="status">
              {props.notice}
            </p>
          ) : null}
          {!props.signedIn && props.methods.github ? (
            <>
              {props.methods.magicLink ? (
                <div className="signin-or" aria-hidden="true">
                  {m["web.signIn.or"]()}
                </div>
              ) : null}
              <button
                type="button"
                className="signin-secondary"
                aria-disabled={working ? "true" : undefined}
                aria-describedby="invite-github-address"
                onClick={() => {
                  if (!working) props.onGithub();
                }}
              >
                {busy === "github" ? (
                  <Icon name="progress_activity" className="signin-spin" />
                ) : (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    width="20"
                    height="20"
                    fill="currentColor"
                  >
                    <path d={GITHUB_MARK} />
                  </svg>
                )}
                {busy === "github" ? m["web.signIn.githubOpening"]() : m["web.signIn.github"]()}
              </button>
              <p className="signin-sub" aria-live="polite">
                {busy === "github"
                  ? m["web.signIn.githubOpeningNote"]()
                  : m["web.invitation.githubNote"]()}
              </p>
              <p className="signin-sub" id="invite-github-address">
                {m["web.invitation.githubOtherAddress"]({ email: props.email })}
              </p>
            </>
          ) : null}
          {props.signedIn ? (
            confirming ? (
              <DeclineConfirm
                organization={organization}
                pending={busy === "decline"}
                onKeep={() => setConfirming(false)}
                onConfirm={props.onDecline}
              />
            ) : (
              <p className="invite-decline">
                {m["web.invitation.notYou"]()}{" "}
                <button
                  type="button"
                  className="signin-quiet signin-quiet--strong"
                  aria-disabled={working ? "true" : undefined}
                  onClick={() => {
                    if (!working) setConfirming(true);
                  }}
                >
                  {m["web.invitation.decline"]()}
                </button>
              </p>
            )
          ) : null}
        </>
      </section>
    </SignInFrame>
  );
}

/** The short day of an instant in the reader's language and time zone ("9 févr."). */
export function shortDay(iso: string, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone }).format(
    new Date(iso),
  );
}

export interface ExpiredInvitationViewProps {
  readonly invitation: InvitationFacts;
  /** "asking": the request is on its way; "asked": it left, the answer is the same whoever asks. */
  readonly state: "idle" | "asking" | "asked";
  readonly error?: string | undefined;
  readonly onAsk: () => void;
  /** The zone dates are written in; the browser's when absent. */
  readonly timeZone?: string | undefined;
}

/** FinInvitationExpiree: the link is older than 7 days; the person asks the team for a new one. */
export function ExpiredInvitationView(props: ExpiredInvitationViewProps) {
  const m = useMessages();
  const locale = useLocale();
  const title = useFocusOnMount<HTMLHeadingElement>();
  const { invitation } = props;
  const organization = invitation.organization.name;
  const inviter = invitation.inviter ? firstName(invitation.inviter) : null;
  const date = invitation.expiresAt ? shortDay(invitation.expiresAt, locale, props.timeZone) : "";
  return (
    <SignInFrame>
      <section className="signin-card invite-card" aria-labelledby="invite-title">
        <div className="signin-head signin-head--tight">
          <span className="signin-badge signin-badge--amber" aria-hidden="true">
            <Icon name="schedule" size={32} />
          </span>
          <h1 className="signin-title" id="invite-title" ref={title} tabIndex={-1}>
            {m["web.invitation.expiredTitle"]()}
          </h1>
          <p className="signin-lead">
            {invitation.inviter
              ? m["web.invitation.expiredText"]({
                  inviter: invitation.inviter,
                  organization,
                  date,
                })
              : m["web.invitation.expiredTextNoInviter"]({ organization, date })}
          </p>
        </div>
        {props.state === "asked" ? (
          <div className="invite-asked" role="status">
            <Icon name="check_circle" size={20} />
            <span>
              <b>
                {inviter
                  ? m["web.invitation.askedTitle"]({ inviter })
                  : m["web.invitation.askedTitleTeam"]()}
              </b>{" "}
              {m["web.invitation.askedText"]()}
            </span>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="signin-primary signin-primary--compact signin-actions--spaced"
              aria-disabled={props.state === "asking" ? "true" : undefined}
              onClick={() => {
                if (props.state !== "asking") props.onAsk();
              }}
            >
              {props.state === "asking"
                ? m["web.invitation.asking"]()
                : inviter
                  ? m["web.invitation.askNew"]({ inviter })
                  : m["web.invitation.askNewTeam"]()}
            </button>
            {props.error ? (
              <p className="signin-code-error" role="alert">
                {props.error}
              </p>
            ) : null}
          </>
        )}
      </section>
    </SignInFrame>
  );
}

const CLOSED = {
  canceled: {
    icon: "block",
    title: "web.invitation.closedCanceledTitle",
    text: "web.invitation.closedCanceledText",
  },
  accepted: {
    icon: "task_alt",
    title: "web.invitation.closedAcceptedTitle",
    text: "web.invitation.closedAcceptedText",
  },
  unavailable: {
    icon: "link_off",
    title: "web.invitation.closedUnknownTitle",
    text: "web.invitation.closedUnknownText",
  },
} as const;

/** A canceled, refused, already used or unknown invitation: one plain sentence, and the way into Koklo. */
export function ClosedInvitationView({
  state,
  onOpen,
}: {
  readonly state: keyof typeof CLOSED;
  readonly onOpen: () => void;
}) {
  const m = useMessages();
  const title = useFocusOnMount<HTMLHeadingElement>();
  const copy = CLOSED[state];
  return (
    <SignInFrame>
      <section className="signin-card invite-card" aria-labelledby="invite-title">
        <div className="signin-head signin-head--tight">
          <span className="signin-badge" aria-hidden="true">
            <Icon name={copy.icon} size={32} />
          </span>
          <h1 className="signin-title" id="invite-title" ref={title} tabIndex={-1}>
            {m[copy.title]()}
          </h1>
          <p className="signin-lead">{m[copy.text]()}</p>
        </div>
        <button
          type="button"
          className="signin-primary signin-primary--compact signin-actions--spaced"
          onClick={onOpen}
        >
          {m["web.invitation.openKoklo"]()}
        </button>
      </section>
    </SignInFrame>
  );
}

/** Signed in with another address than the one the invitation is written for: say both, offer to switch. */
export function WrongAccountView(props: {
  readonly invited: string;
  readonly current: string;
  readonly person: PersonView;
  readonly switching: boolean;
  readonly error?: string | undefined;
  readonly onSwitch: () => void;
  readonly onOpen: () => void;
}) {
  const m = useMessages();
  const title = useFocusOnMount<HTMLHeadingElement>();
  return (
    <SignInFrame person={personOf(props.person)}>
      <section className="signin-card invite-card" aria-labelledby="invite-title">
        <div className="signin-head signin-head--tight">
          <span className="signin-badge signin-badge--amber" aria-hidden="true">
            <Icon name="switch_account" size={32} />
          </span>
          <h1 className="signin-title" id="invite-title" ref={title} tabIndex={-1}>
            {m["web.invitation.otherTitle"]()}
          </h1>
          <p className="signin-lead">
            {m["web.invitation.otherText"]({ invited: props.invited, current: props.current })}
          </p>
        </div>
        <button
          type="button"
          className="signin-primary signin-primary--compact signin-actions--spaced"
          aria-disabled={props.switching ? "true" : undefined}
          onClick={() => {
            if (!props.switching) props.onSwitch();
          }}
        >
          {props.switching
            ? m["web.invitation.otherSwitching"]()
            : m["web.invitation.otherSwitch"]()}
        </button>
        {props.error ? (
          <p className="signin-code-error" role="alert">
            {props.error}
          </p>
        ) : null}
        <p className="signin-more signin-more--tight">
          <button
            type="button"
            className="signin-quiet signin-quiet--strong"
            onClick={props.onOpen}
          >
            {m["web.invitation.otherOpen"]()}
          </button>
        </p>
      </section>
    </SignInFrame>
  );
}

export interface ArrivalViewProps {
  readonly person: PersonView;
  readonly organization: string;
  readonly memberRole: Role;
  /** "Français · Paris". */
  readonly languageAndTime: string;
  /** How she signed in: by link or with GitHub. */
  readonly signedInWith: "email" | "github";
  readonly onOpen: () => void;
}

/** FinInvitationArrivee: she belongs to the team now, with what is set up, and opens the desktop. */
export function ArrivalView(props: ArrivalViewProps) {
  const m = useMessages();
  const title = useFocusOnMount<HTMLHeadingElement>();
  const { person } = props;
  const name = personOf(person);
  const rows = [
    {
      key: "signIn",
      label: m["web.invitation.recapSignIn"](),
      value:
        props.signedInWith === "github"
          ? m["web.invitation.recapSignInGithub"]()
          : m["web.invitation.recapSignInEmail"](),
    },
    {
      key: "language",
      label: m["web.invitation.recapLanguage"](),
      value: props.languageAndTime,
    },
    { key: "role", label: m["web.invitation.recapRole"](), value: roleLabel(m, props.memberRole) },
  ];
  return (
    <SignInFrame person={name}>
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
              {m["web.invitation.arrivalTitle"]({ firstName: firstName(name.name) })}
            </h1>
            <span className="signin-who-detail">
              {m["web.invitation.arrivalText"]({ organization: props.organization })}
            </span>
          </div>
        </div>
        <ul className="invite-recap" aria-label={m["web.invitation.recapList"]()}>
          {rows.map((row) => (
            <li key={row.key} className="ready-row">
              <Icon name="check_circle" size={20} className="ready-row-icon" />
              <span className="ready-row-label">{row.label}</span>
              <span className="ready-row-value">{row.value}</span>
            </li>
          ))}
        </ul>
        <p className="invite-arrival-note">{m["web.invitation.arrivalNote"]()}</p>
        <button type="button" className="ready-open invite-open" onClick={props.onOpen}>
          {m["web.invitation.openDesktop"]()}
        </button>
      </section>
    </SignInFrame>
  );
}
