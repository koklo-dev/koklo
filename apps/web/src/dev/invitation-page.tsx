import type { Role } from "@koklo/contract";
import { useState } from "react";
import {
  ArrivalView,
  ClosedInvitationView,
  ExpiredInvitationView,
  type InvitationFacts,
  InvitationView,
  WrongAccountView,
} from "../account/invitation-screen.tsx";
import { OrganizationMark } from "../account/organization-mark.tsx";
import { SignInFrame } from "../account/sign-in-screen.tsx";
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
 * /dev/invitation, development only: the invitation's screens without an API, to compare with the boards
 * FinInvitation* (`?state=` email, open, expired, asked, arrival, and for the states the boards do not draw: sent
 * link, wrong, canceled, accepted, unknown, busy; the colour scheme is the browser's, or the switch's).
 */
export function InvitationDemoPage() {
  const state = query().get("state") ?? "open";
  const nothing = () => undefined;
  const [declining] = useState(false);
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
