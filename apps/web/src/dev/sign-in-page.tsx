import { useState } from "react";
import {
  ExpiredView,
  FormView,
  type GithubState,
  SentView,
  SignInFrame,
} from "../account/sign-in-screen.tsx";
import { useLocale, useMessages, useTranslate } from "../lib/i18n.tsx";

const query = () => new URLSearchParams(window.location.search);

/** The boards' person: Awa, who asks for a link on the morning of 2 February. */
const AWA = "awa@atelier-lumiere.fr";
const DEMO_CODE = "271604";
const SENT_AT = new Date("2026-02-02T09:41:00Z");

/**
 * FinConnexionEmailLien: the sign-in email as the board shows it, in a mailbox. The words are the real email's
 * (`kit.email.signInLink.*`, written by the worker, KO-108); only the mailbox around them is this page's.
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
  const lines = t("kit.email.signInLink.intro").split("\n");
  return (
    <section className="signin-card signin-card--wide" aria-labelledby="signin-title">
      <div className="signin-inbox-head">
        <small>{m["web.signIn.inboxFrom"]({ email: AWA })}</small>
        <h1 className="signin-inbox-subject" id="signin-title">
          {t("kit.email.signInLink.subject")}
        </h1>
        <span className="signin-inbox-from">
          <b>{m["web.signIn.inboxName"]()}</b>{" "}
          <span>
            {m["web.signIn.inboxSender"]({
              address: "connexion@koklo.app",
              date: `${day.format(SENT_AT)}, ${time.format(SENT_AT)}`,
            })}
          </span>
        </span>
      </div>
      <div className="signin-inbox-body">
        <p className="signin-inbox-text">
          {lines.flatMap((line, index) => (index === 0 ? [line] : [<br key={line} />, line]))}
        </p>
        <span className="signin-inbox-button">{t("kit.email.signInLink.button")}</span>
        <div className="signin-inbox-code">
          <span>{t("kit.email.signInLink.codeIntro")}</span>
          <span>{`${DEMO_CODE.slice(0, 3)} ${DEMO_CODE.slice(3)}`}</span>
        </div>
        <p className="signin-inbox-note">
          {t("kit.email.signInLink.noteWithCode", { minutes: 15 })}
        </p>
      </div>
    </section>
  );
}

/**
 * /dev/sign-in, development only: the sign-in screens without an API, to compare with the boards FinConnexion*
 * (`?state=` idle, sent, email, expired, redirect, cancelled, error; `blank=1` leaves the address empty, as
 * FinConnexionSombre does; the colour scheme is the browser's, or the switch's).
 */
export function SignInPage() {
  const state = query().get("state") ?? "idle";
  const [email, setEmail] = useState(state === "idle" && query().get("blank") === "1" ? "" : AWA);
  const [code, setCode] = useState(DEMO_CODE);
  const nothing = () => undefined;
  if (state === "email")
    return (
      <SignInFrame footer={false}>
        <InboxPreview />
      </SignInFrame>
    );
  if (state === "sent")
    return (
      <SignInFrame footer={false}>
        <SentView
          email={AWA}
          code={code}
          onCode={setCode}
          onSubmit={nothing}
          checking={false}
          resendIn={42}
          onResend={nothing}
          onChangeAddress={nothing}
        />
      </SignInFrame>
    );
  if (state === "expired")
    return (
      <SignInFrame>
        <ExpiredView email={AWA} sending={false} onNew={nothing} onOther={nothing} />
      </SignInFrame>
    );
  const github: GithubState =
    state === "redirect"
      ? "redirecting"
      : state === "cancelled"
        ? "cancelled"
        : state === "error"
          ? "error"
          : "idle";
  return (
    <SignInFrame>
      <FormView
        email={email}
        onEmail={setEmail}
        onSubmit={nothing}
        sending={false}
        github={github}
        onGithub={nothing}
        methods={{ github: true, magicLink: true }}
      />
    </SignInFrame>
  );
}
