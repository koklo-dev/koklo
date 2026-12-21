import type { Role } from "@koklo/contract";
import { useState } from "react";
import {
  ClientArrivalView,
  ClientCodeView,
  ClientWelcomeView,
} from "../account/client-invitation-screen.tsx";
import {
  ArrivalView,
  ClosedInvitationView,
  ExpiredInvitationView,
  type InvitationFacts,
  InvitationView,
  WrongAccountView,
} from "../account/invitation-screen.tsx";
import { OrganizationMark } from "../account/organization-mark.tsx";
import { type CodeProblem, SignInFrame } from "../account/sign-in-screen.tsx";
import { useLocale, useMessages, useTranslate } from "../lib/i18n.tsx";

const query = () => new URLSearchParams(window.location.search);

/** The boards' people: Léa, invited by Awa Diallo to Atelier Lumière as Designer on 2 February, link valid to the 9th. */
const LEA = { name: "Léa Meyer", email: "lea@atelier-lumiere.fr" };
const SENT_AT = new Date("2026-02-02T09:14:00Z");
const INVITATION: InvitationFacts = {
  state: "pending",
  email: LEA.email,
  role: "designer" as Role,
  organization: { name: "Atelier Lumière", logo: null, logoColor: null },
  inviter: "Awa Diallo",
  expiresAt: "2026-02-09T09:14:00Z",
  project: null,
};

/** The boards' client: Marie, of Salon Lumière, invited by Awa Diallo to Portail de réservation on 2 February. */
const MARIE = { name: "Marie Laurent", email: "marie@salon-lumiere.fr" };
const CLIENT_SENT_AT = new Date("2026-02-02T10:02:00Z");
const CLIENT_INVITATION: InvitationFacts = {
  state: "pending",
  email: MARIE.email,
  role: "client" as Role,
  organization: { name: "Atelier Lumière", logo: null, logoColor: null },
  inviter: "Awa Diallo",
  expiresAt: "2026-02-09T10:02:00Z",
  project: "Portail de réservation",
};

/**
 * FinInvitationEmail: the invitation email as the board shows it, in a mailbox. The words are the real email's
 * (`kit.email.invitation.*`, written by the worker, KO-108); only the mailbox around them is this page's.
 */
function InboxPreview() {
  const m = useMessages();
  const t = useTranslate();
  const locale = useLocale();
  const day = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "Africa/Lome",
  });
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Africa/Lome",
  });
  const organization = INVITATION.organization.name;
  const inviter = INVITATION.inviter ?? "";
  const expires = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    timeZone: "Africa/Lome",
  }).format(new Date(INVITATION.expiresAt ?? SENT_AT));
  return (
    <section className="signin-card signin-card--wide" aria-labelledby="signin-title">
      <div className="signin-inbox-head">
        <small>{m["web.signIn.inboxFrom"]({ email: LEA.email })}</small>
        <h1 className="signin-inbox-subject" id="signin-title">
          {t("kit.email.invitation.subject", { inviter, organization })}
        </h1>
        <span className="signin-inbox-from">
          <b>{m["web.invitation.emailSender"]({ name: inviter })}</b>{" "}
          <span>
            {m["web.signIn.inboxSender"]({
              address: "invitations@koklo.app",
              date: `${day.format(SENT_AT)}, ${time.format(SENT_AT)}`,
            })}
          </span>
        </span>
      </div>
      <div className="signin-inbox-body">
        <OrganizationMark name={organization} className="invite-mail-mark" />
        <p className="signin-inbox-text">
          {t("kit.email.invitation.introRole", {
            inviter,
            organization,
            role: t("kit.role.designer"),
          })}
        </p>
        <span className="signin-inbox-button">
          {t("kit.email.invitation.button", { organization })}
        </span>
        <p className="signin-inbox-note">
          {t("kit.email.invitation.expires", { expiresAt: expires })}
        </p>
        <p className="signin-inbox-note">{t("kit.email.common.ignore")}</p>
      </div>
    </section>
  );
}

/**
 * FinMarieEmail: the client's invitation email in a mailbox. Its words are the real email's (`kit.email.clientInvitation.*`,
 * written by the worker): the agency's voice, her project, a button, and no code and no footer of Koklo.
 */
function ClientInboxPreview() {
  const m = useMessages();
  const t = useTranslate();
  const locale = useLocale();
  const day = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Paris",
  });
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Europe/Paris",
  });
  const organization = CLIENT_INVITATION.organization.name;
  const inviter = CLIENT_INVITATION.inviter ?? "";
  const project = CLIENT_INVITATION.project ?? "";
  const expires = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Paris",
  }).format(new Date(CLIENT_INVITATION.expiresAt ?? CLIENT_SENT_AT));
  return (
    <section className="signin-card signin-card--wide" aria-labelledby="signin-title">
      <div className="signin-inbox-head">
        <small>{m["web.client.inboxHint"]({ email: MARIE.email })}</small>
        <h1 className="signin-inbox-subject" id="signin-title">
          {t("kit.email.clientInvitation.subject", { organization, project })}
        </h1>
        <span className="signin-inbox-from">
          <b>{m["web.client.emailSender"]({ name: inviter, organization })}</b>{" "}
          <span>
            {m["web.signIn.inboxSender"]({
              address: "invitations@koklo.app",
              date: `${day.format(CLIENT_SENT_AT)}, ${time.format(CLIENT_SENT_AT)}`,
            })}
          </span>
        </span>
      </div>
      <div className="signin-inbox-body">
        <p className="signin-inbox-text">
          {t("kit.email.clientInvitation.intro", { inviter, project })}
        </p>
        <span className="signin-inbox-button">{t("kit.email.clientInvitation.button")}</span>
        <p className="signin-inbox-note">{t("kit.email.clientInvitation.note")}</p>
        <p className="signin-inbox-note">
          {t("kit.email.invitation.expires", { expiresAt: expires })}
        </p>
      </div>
    </section>
  );
}

/**
 * /dev/invitation, development only: the invitation's screens without an API, to compare with the boards
 * FinInvitation* (`?state=` email, open, expired, asked, arrival, and for the states the boards do not draw: sent
 * link, wrong, canceled, accepted, unknown, busy; the colour scheme is the browser's, or the switch's).
 */
export function InvitationDemoPage() {
  const state = query().get("state") ?? "open";
  const nothing = () => undefined;
  const [declining] = useState(false);
  if (state === "client-email")
    return (
      <SignInFrame footer={false}>
        <ClientInboxPreview />
      </SignInFrame>
    );
  if (state === "client-welcome" || state === "client-sending")
    return (
      <ClientWelcomeView
        invitation={CLIENT_INVITATION}
        email={MARIE.email}
        signedIn={false}
        busy={state === "client-sending" ? "code" : "idle"}
        onStart={nothing}
      />
    );
  if (
    state.startsWith("client-code") ||
    state === "client-wrong" ||
    state === "client-expired" ||
    state === "client-locked"
  ) {
    const problem: CodeProblem | undefined =
      state === "client-wrong"
        ? { kind: "wrong", left: 4 }
        : state === "client-expired"
          ? { kind: "expired" }
          : state === "client-locked"
            ? { kind: "tooMany" }
            : undefined;
    return (
      <ClientCodeView
        invitation={CLIENT_INVITATION}
        email={MARIE.email}
        code={state === "client-wrong" || state === "client-locked" ? "482931" : "482913"}
        onCode={nothing}
        onSubmit={nothing}
        checking={false}
        problem={problem}
        resendIn={state === "client-code-wait" ? 42 : 0}
        onResend={nothing}
      />
    );
  }
  if (state === "client-arrival")
    return (
      <ClientArrivalView
        person={MARIE}
        organization={CLIENT_INVITATION.organization.name}
        project={CLIENT_INVITATION.project}
        contact="Awa Diallo"
        onOpen={nothing}
      />
    );
  if (state === "email")
    return (
      <SignInFrame footer={false}>
        <InboxPreview />
      </SignInFrame>
    );
  if (state === "expired" || state === "asked")
    return (
      <ExpiredInvitationView
        invitation={INVITATION}
        state={state === "asked" ? "asked" : "idle"}
        timeZone="Africa/Lome"
        onAsk={nothing}
      />
    );
  if (state === "arrival")
    return (
      <ArrivalView
        person={LEA}
        organization={INVITATION.organization.name}
        memberRole="designer"
        languageAndTime="Français · Paris"
        signedInWith="email"
        onOpen={nothing}
      />
    );
  if (state === "wrong")
    return (
      <WrongAccountView
        invited={LEA.email}
        current="awa@atelier-lumiere.fr"
        person={{ name: "Awa Diallo", email: "awa@atelier-lumiere.fr" }}
        switching={false}
        onSwitch={nothing}
        onOpen={nothing}
      />
    );
  if (state === "canceled" || state === "accepted" || state === "unknown")
    return (
      <ClosedInvitationView state={state === "unknown" ? "unavailable" : state} onOpen={nothing} />
    );
  return (
    <InvitationView
      invitation={INVITATION}
      email={LEA.email}
      signedIn={state === "signed-in"}
      methods={{ github: true, magicLink: true }}
      busy={
        state === "github" ? "github" : state === "link" ? "link" : declining ? "decline" : "idle"
      }
      onJoin={nothing}
      onGithub={nothing}
      onDecline={nothing}
    />
  );
}
