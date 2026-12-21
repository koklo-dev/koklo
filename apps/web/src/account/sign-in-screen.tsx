import { avatarToneOf } from "@koklo/shell";
import { Icon } from "@koklo/ui";
import {
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { LEGAL_ROUTES, legalHref } from "../legal/routes.ts";
import { useLocale, useMessages } from "../lib/i18n.tsx";
import "./sign-in.css";

/** How long a sign-in link and its code stay valid, as set on the server (`MAGIC_LINK_EXPIRES_IN`, KO-101). */
// Product names are not translated; kept out of the JSX so the hard-coded text check stays strict.
const BRAND_MARK = "k";
const BRAND_NAME = "Koklo";

export const LINK_MINUTES = 15;
/** Length of the code typed on another device. */
export const CODE_LENGTH = 6;

const THEME_KEY = "koklo.signIn.theme";
type Choice = "light" | "dark" | "system";

const subscribeScheme = (notify: () => void) => {
  const query = window.matchMedia?.("(prefers-color-scheme: dark)");
  query?.addEventListener("change", notify);
  return () => query?.removeEventListener("change", notify);
};
const systemIsDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;

export function storedChoice(): Choice {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

/** The page's theme: the person's last choice on this screen, else the system's. `forced` is for the dev pages. */
function useTheme(forced?: "light" | "dark") {
  const [choice, setChoice] = useState<Choice>(forced ?? storedChoice);
  const dark = useSyncExternalStore(subscribeScheme, systemIsDark, () => false);
  const effective = choice === "system" ? (dark ? "dark" : "light") : choice;
  const toggle = () => {
    const next = effective === "dark" ? "light" : "dark";
    setChoice(next);
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // A browser that keeps nothing still switches for this visit.
    }
  };
  return { choice, effective, toggle };
}

/** Where the footer's links lead: the source, the self-hosting guide, and this Koklo's own privacy and legal notices. */
export const FOOTER_LINKS = {
  source: "https://github.com/koklo-dev/koklo",
  host: "https://github.com/koklo-dev/koklo#getting-started",
  privacy: LEGAL_ROUTES.privacy,
  legal: LEGAL_ROUTES.legal,
} as const;

/** The desk, the theme switch and, on the form's screens, the footer: what every sign-in screen sits in. */
export function SignInFrame({
  children,
  footer = true,
  forcedTheme,
  person,
}: {
  children?: ReactNode;
  /**
   * `true`: the team's footer, as its boards show it (source code, self-hosting, privacy); `"legal"`: the client's, only
   * the privacy and legal notices (a client sees no technical link, KO-305).
   */
  footer?: boolean | "legal";
  forcedTheme?: "light" | "dark";
  /** Who is signed in, once she is (the welcome and the organization pick): her avatar sits next to the switch. */
  person?: { readonly name: string; readonly initials: string };
}) {
  const m = useMessages();
  const locale = useLocale();
  const { choice, effective, toggle } = useTheme(forcedTheme);
  return (
    <main className="signin-page" data-theme={choice}>
      <div className="signin-island">
        <button
          type="button"
          onClick={toggle}
          aria-label={
            effective === "dark" ? m["web.signIn.themeLight"]() : m["web.signIn.themeDark"]()
          }
        >
          <Icon name={effective === "dark" ? "light_mode" : "dark_mode"} />
        </button>
        {person ? (
          <span
            className="signin-me ko-shell-avatar"
            data-tone={avatarToneOf(person.name)}
            role="img"
            aria-label={person.name}
          >
            {person.initials}
          </span>
        ) : null}
      </div>
      {children}
      {footer ? (
        <footer className="signin-foot">
          <nav aria-label={m["web.signIn.footerLabel"]()} style={{ display: "contents" }}>
            {footer === true ? (
              <>
                <a href={FOOTER_LINKS.source}>{m["web.signIn.footerSource"]()}</a>
                <a href={FOOTER_LINKS.host}>{m["web.signIn.footerHost"]()}</a>
              </>
            ) : null}
            <a href={legalHref(FOOTER_LINKS.privacy, locale)}>{m["web.signIn.footerPrivacy"]()}</a>
            {/* The boards of the team's footer have three links; the legal notice is one click from the privacy page. */}
            {footer === "legal" ? (
              <a href={legalHref(FOOTER_LINKS.legal, locale)}>{m["web.legal.link.legal"]()}</a>
            ) : null}
          </nav>
        </footer>
      ) : null}
    </main>
  );
}

const GITHUB_MARK =
  "M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z";

function GithubMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" width="20" height="20" fill="currentColor">
      <path d={GITHUB_MARK} />
    </svg>
  );
}

/** The sentence with the address in bold: the message gives the place, the screen gives the markup. */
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

/** What GitHub told us when it sent the person back. */
export type GithubState =
  | "idle"
  | "redirecting"
  | "cancelled"
  | "error"
  | "errorAgain"
  | "closed"
  | "unverified";

export interface FormViewProps {
  readonly email: string;
  readonly onEmail: (email: string) => void;
  readonly onSubmit: () => void;
  readonly sending: boolean;
  /** An error under the address (the link could not be sent, too many tries). */
  readonly error?: string | undefined;
  readonly github: GithubState;
  readonly onGithub: () => void;
  /** What this server offers; both are off only on a server that is not set up. */
  readonly methods: { readonly github: boolean; readonly magicLink: boolean };
  readonly inviteOnly?: boolean;
}

/** FinConnexion, and its GitHub states: redirecting, cancelled, error. */
export function FormView(props: FormViewProps) {
  const m = useMessages();
  const { github, methods } = props;
  const redirecting = github === "redirecting";
  const note =
    github === "cancelled"
      ? {
          tone: "info",
          icon: "info",
          role: "status",
          title: m["web.signIn.cancelledTitle"](),
          text: m["web.signIn.cancelledText"](),
        }
      : github === "error" || github === "errorAgain"
        ? {
            tone: "error",
            icon: "cloud_off",
            role: "alert",
            title: m["web.signIn.errorTitle"](),
            text:
              github === "error"
                ? m["web.signIn.errorText"]({ seconds: 30 })
                : m["web.signIn.errorAgainText"](),
          }
        : github === "closed"
          ? {
              tone: "info",
              icon: "info",
              role: "alert",
              title: m["web.signIn.closedTitle"](),
              text: m["web.signIn.closedText"](),
            }
          : github === "unverified"
            ? {
                tone: "error",
                icon: "mark_email_unread",
                role: "alert",
                title: m["web.signIn.unverifiedTitle"](),
                text: m["web.signIn.unverifiedText"](),
              }
            : null;
  // The invitation-only rule is said once: the closed note above already says it after GitHub refused a newcomer.
  const sub = props.inviteOnly
    ? github === "closed"
      ? null
      : m["web.signIn.inviteOnly"]()
    : m["web.signIn.firstTime"]();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!props.sending) props.onSubmit();
  };
  return (
    <section className="signin-card" aria-labelledby="signin-title">
      <div className="signin-head">
        <span className="signin-mark" aria-hidden="true">
          {BRAND_MARK}
        </span>
        <h1 className="signin-name" id="signin-title">
          {BRAND_NAME}
        </h1>
        <p className="signin-tagline">{m["web.signIn.tagline"]()}</p>
      </div>
      {note ? (
        <div
          role={note.role}
          className={`signin-note${note.tone === "error" ? " signin-note--error" : ""}`}
        >
          <Icon name={note.icon} />
          <span>
            <b>{note.title}</b> {note.text}
          </span>
        </div>
      ) : null}
      {methods.magicLink ? (
        <form className="signin-form" onSubmit={submit}>
          <label htmlFor="signin-email">{m["web.signIn.emailLabel"]()}</label>
          <input
            id="signin-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            className="signin-input"
            placeholder={m["web.signIn.emailPlaceholder"]()}
            value={props.email}
            onChange={(event) => props.onEmail(event.target.value)}
            aria-invalid={props.error ? true : undefined}
            aria-describedby={props.error ? "signin-email-error" : undefined}
          />
          {props.error ? (
            <p className="signin-error" id="signin-email-error" role="alert">
              {props.error}
            </p>
          ) : null}
          <button
            type="submit"
            className="signin-primary"
            aria-disabled={props.sending ? "true" : undefined}
          >
            {props.sending ? m["web.signIn.sending"]() : m["web.signIn.sendLink"]()}
          </button>
        </form>
      ) : null}
      {methods.github && methods.magicLink ? (
        <div className="signin-or" aria-hidden="true">
          {m["web.signIn.or"]()}
        </div>
      ) : null}
      {methods.github ? (
        <>
          <button
            type="button"
            className="signin-secondary"
            style={methods.magicLink ? undefined : { marginBlockStart: 28 }}
            aria-disabled={redirecting ? "true" : undefined}
            onClick={() => {
              if (!redirecting) props.onGithub();
            }}
          >
            {redirecting ? (
              <Icon name="progress_activity" className="signin-spin" />
            ) : (
              <GithubMark />
            )}
            {redirecting
              ? m["web.signIn.githubOpening"]()
              : github === "error" || github === "errorAgain"
                ? m["web.signIn.githubRetry"]()
                : m["web.signIn.github"]()}
          </button>
          <p className="signin-sub" aria-live="polite">
            {redirecting ? m["web.signIn.githubOpeningNote"]() : sub}
          </p>
        </>
      ) : methods.magicLink ? (
        <p className="signin-sub">{sub}</p>
      ) : (
        <p className="signin-note signin-note--error" role="alert">
          {m["web.signIn.noMethod"]()}
        </p>
      )}
    </section>
  );
}

/** The six boxes of the code: type, paste the whole code, or let the phone offer it; Backspace goes back. */
export function CodeBoxes({
  value,
  onChange,
  invalid,
  describedBy,
  readOnly,
  autoFocus,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly invalid?: boolean;
  readonly describedBy?: string | undefined;
  readonly readOnly?: boolean;
  /** Puts the keyboard in the first box when the boxes appear. */
  readonly autoFocus?: boolean;
}) {
  const m = useMessages();
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);
  const focusAt = (index: number) =>
    refs.current[Math.min(Math.max(index, 0), CODE_LENGTH - 1)]?.focus();
  /** Puts the digits from `index` on, spreading what a paste or an autofill brings over the next boxes. */
  const write = (index: number, typed: string) => {
    const digits = typed.replace(/\D/g, "");
    if (digits === "") return;
    const next = (
      value.slice(0, index).padEnd(index, " ") +
      digits +
      value.slice(index + digits.length)
    ).slice(0, CODE_LENGTH);
    onChange(next.replace(/ /g, ""));
    focusAt(index + digits.length);
  };
  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !value[index]) {
      event.preventDefault();
      onChange(value.slice(0, Math.max(index - 1, 0)));
      focusAt(index - 1);
    } else if (event.key === "ArrowLeft") focusAt(index - 1);
    else if (event.key === "ArrowRight") focusAt(index + 1);
  };
  const onPaste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    write(index, event.clipboardData.getData("text"));
  };
  return (
    <fieldset
      className="signin-code"
      aria-label={m["web.signIn.codeGroup"]()}
      aria-describedby={describedBy}
    >
      {Array.from({ length: CODE_LENGTH }, (_, index) => (
        <input
          // biome-ignore lint/suspicious/noArrayIndexKey: six fixed boxes
          key={index}
          ref={(element) => {
            refs.current[index] = element;
          }}
          className="signin-digit"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          aria-label={m["web.signIn.codeDigit"]({ position: index + 1, total: CODE_LENGTH })}
          aria-invalid={invalid ? true : undefined}
          readOnly={readOnly}
          value={value[index] ?? ""}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, "");
            if (digits === "") onChange(value.slice(0, index) + value.slice(index + 1));
            else write(index, digits.length > 1 ? digits : digits.slice(-1));
          }}
          onKeyDown={(event) => onKeyDown(index, event)}
          onPaste={(event) => onPaste(index, event)}
          onFocus={(event) => event.target.select()}
        />
      ))}
    </fieldset>
  );
}

/** What went wrong with the typed code. */
export type CodeProblem =
  | { readonly kind: "incomplete" }
  | { readonly kind: "wrong"; readonly left: number }
  | { readonly kind: "expired" }
  | { readonly kind: "tooMany" }
  | { readonly kind: "failed" };

export interface SentViewProps {
  readonly email: string;
  readonly code: string;
  readonly onCode: (code: string) => void;
  readonly onSubmit: () => void;
  readonly checking: boolean;
  readonly problem?: CodeProblem | undefined;
  /** Seconds before "Renvoyer" works again; 0 when it does. */
  readonly resendIn: number;
  readonly onResend: () => void;
  /** Absent where the address cannot change (the invitation's own). */
  readonly onChangeAddress?: (() => void) | undefined;
  /** Said to a screen reader without moving focus (a new link has been sent). */
  readonly notice?: string | undefined;
  /** "Renvoyer" failed (too many emails, server down): said in an alert, under the actions. */
  readonly error?: string | undefined;
}

/** FinConnexionLien: "Vérifiez votre boîte mail", the code for another device, "Renvoyer", "Changer d’adresse". */
export function SentView(props: SentViewProps) {
  const m = useMessages();
  const labelId = useId();
  const problemId = useId();
  const { problem } = props;
  const problemText = !problem
    ? undefined
    : problem.kind === "incomplete"
      ? m["web.signIn.codeIncomplete"]()
      : problem.kind === "wrong"
        ? m["web.signIn.codeWrong"]({ left: problem.left })
        : problem.kind === "expired"
          ? m["web.signIn.codeExpired"]()
          : problem.kind === "tooMany"
            ? m["web.signIn.codeTooMany"]()
            : m["web.signIn.codeFailed"]();
  const canResend = props.resendIn <= 0;
  return (
    <section className="signin-card" aria-labelledby="signin-title">
      <div className="signin-head signin-head--tight">
        <span className="signin-badge" aria-hidden="true">
          <Icon name="mark_email_unread" size={32} />
        </span>
        <h1 className="signin-title" id="signin-title">
          {m["web.signIn.sentTitle"]()}
        </h1>
        <p className="signin-lead">
          {withBold(
            (token) => m["web.signIn.sentText"]({ email: token, minutes: LINK_MINUTES }),
            props.email,
          )}
        </p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!props.checking) props.onSubmit();
        }}
      >
        <p className="signin-code-label" id={labelId}>
          {m["web.signIn.codeLabel"]()}
        </p>
        <CodeBoxes
          value={props.code}
          onChange={props.onCode}
          invalid={problem?.kind === "wrong"}
          autoFocus
          describedBy={problemText ? `${labelId} ${problemId}` : labelId}
        />
        <p className="signin-code-error" id={problemId} role="alert">
          {problemText}
        </p>
        <button
          type="submit"
          className="signin-primary signin-primary--compact signin-actions"
          aria-disabled={props.checking ? "true" : undefined}
        >
          {props.checking ? m["web.signIn.codeChecking"]() : m["web.signIn.codeContinue"]()}
        </button>
      </form>
      <p className="signin-more">
        {m["web.signIn.nothingReceived"]()}{" "}
        <button
          type="button"
          className="signin-quiet"
          aria-disabled={canResend ? undefined : "true"}
          onClick={() => {
            if (canResend) props.onResend();
          }}
        >
          {canResend
            ? m["web.signIn.resend"]()
            : m["web.signIn.resendIn"]({ seconds: props.resendIn })}
        </button>
        {props.onChangeAddress ? (
          <>
            {" "}
            <span className="signin-sep" aria-hidden="true">
              ·
            </span>{" "}
            <button
              type="button"
              className="signin-quiet signin-quiet--strong"
              onClick={props.onChangeAddress}
            >
              {m["web.signIn.changeAddress"]()}
            </button>
          </>
        ) : null}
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
  );
}

export interface ExpiredViewProps {
  /** The address the link was asked for, when this browser remembers it. */
  readonly email?: string | undefined;
  readonly sending: boolean;
  readonly onNew: () => void;
  readonly onOther: () => void;
  readonly error?: string | undefined;
}

/** FinConnexionLienExpire: a link used twice, or older than 15 minutes. */
export function ExpiredView(props: ExpiredViewProps) {
  const m = useMessages();
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => primary.current?.focus(), []);
  return (
    <section className="signin-card" aria-labelledby="signin-title">
      <div className="signin-head signin-head--tight">
        <span className="signin-badge signin-badge--amber" aria-hidden="true">
          <Icon name="schedule" size={32} />
        </span>
        <h1 className="signin-title" id="signin-title">
          {m["web.signIn.expiredTitle"]()}
        </h1>
        <p className="signin-lead">
          {props.email
            ? withBold(
                (token) => m["web.signIn.expiredText"]({ minutes: LINK_MINUTES, email: token }),
                props.email,
              )
            : m["web.signIn.expiredTextNoAddress"]({ minutes: LINK_MINUTES })}
        </p>
      </div>
      <button
        ref={primary}
        type="button"
        className="signin-primary signin-primary--compact signin-actions--spaced"
        aria-disabled={props.sending ? "true" : undefined}
        onClick={() => {
          if (!props.sending) props.onNew();
        }}
      >
        {m["web.signIn.expiredNew"]()}
      </button>
      {props.error ? (
        <p className="signin-code-error" role="alert">
          {props.error}
        </p>
      ) : null}
      <p className="signin-more signin-more--tight">
        <button type="button" className="signin-quiet signin-quiet--strong" onClick={props.onOther}>
          {m["web.signIn.expiredOther"]()}
        </button>
      </p>
    </section>
  );
}
