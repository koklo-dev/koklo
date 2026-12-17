import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { authClient, fetchServerConfig } from "../lib/auth.ts";
import { useErrorText, useMessages } from "../lib/i18n.tsx";
import {
  CODE_LENGTH,
  type CodeProblem,
  ExpiredView,
  FormView,
  type GithubState,
  SentView,
  SignInFrame,
} from "./sign-in-screen.tsx";

/** A person may type a wrong code this many times, as the server allows (`allowedAttempts`). */
const CODE_ATTEMPTS = 3;
/** "Renvoyer" works again this long after an email left. */
const RESEND_SECONDS = 60;
/** After a GitHub error, Koklo tries once more by itself after this long (FinConnexionErreur). */
const GITHUB_RETRY_SECONDS = 30;

const ADDRESS_KEY = "koklo.signIn.email";
const RETRIED_KEY = "koklo.signIn.githubRetried";

const keep = {
  get: (storage: "local" | "session", key: string) => {
    try {
      return (storage === "local" ? window.localStorage : window.sessionStorage).getItem(key);
    } catch {
      return null;
    }
  },
  set: (storage: "local" | "session", key: string, value: string) => {
    try {
      (storage === "local" ? window.localStorage : window.sessionStorage).setItem(key, value);
    } catch {
      // Nothing kept: the screen still works for this visit.
    }
  },
  remove: (storage: "local" | "session", key: string) => {
    try {
      (storage === "local" ? window.localStorage : window.sessionStorage).removeItem(key);
    } catch {
      // Same.
    }
  },
};

/** Once a person is signed in, what this screen remembered about the attempt goes (the address, the retry). */
export function forgetSignInAttempt(): void {
  keep.remove("local", ADDRESS_KEY);
  keep.remove("session", RETRIED_KEY);
}

/** Better Auth sends the person back to `/?error=<code>`: what each code means for the screen. */
export function stateOfReturn(error: string | undefined): {
  view: "form" | "expired";
  github: GithubState;
  /** A code this screen does not know: a generic error under the form, nothing said about GitHub. */
  unknown?: boolean;
} {
  if (!error) return { view: "form", github: "idle" };
  switch (error.toLowerCase()) {
    case "invalid_token":
      return { view: "expired", github: "idle" };
    case "access_denied":
      return { view: "form", github: "cancelled" };
    case "signup_closed":
    case "unable_to_create_user":
    case "signup_disabled":
    case "new_user_signup_disabled":
      return { view: "form", github: "closed" };
    case "account_not_linked":
    case "email_not_found":
    case "email_does_not_match":
    case "email_not_verified":
      return { view: "form", github: "unverified" };
    case "unable_to_get_user_info":
    case "invalid_code":
    case "no_code":
      return {
        view: "form",
        github: keep.get("session", RETRIED_KEY) ? "errorAgain" : "error",
      };
    default:
      return { view: "form", github: "idle", unknown: true };
  }
}

/**
 * Sign-in (KO-101): an address to get a link and a 6-digit code in one email, or GitHub. A person who cancels or fails
 * at GitHub comes back here with the reason (`?error=`), and a link used twice or too late brings the "expired" screen.
 */
export function SignIn() {
  const m = useMessages();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { error: returned } = useSearch({ strict: false }) as { error?: string };
  const { data: config, isPending } = useQuery({
    queryKey: ["server-config"],
    queryFn: fetchServerConfig,
  });

  const [initial] = useState(() => stateOfReturn(returned));
  const [view, setView] = useState<"form" | "sent" | "expired">(initial.view);
  const [github, setGithub] = useState<GithubState>(initial.github);
  const [email, setEmail] = useState("");
  const [remembered] = useState(() => keep.get("local", ADDRESS_KEY) ?? undefined);
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | undefined>(() =>
    initial.unknown ? m["web.signIn.returnFailed"]() : undefined,
  );

  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<CodeProblem>();
  const [checking, setChecking] = useState(false);
  const [wrongTries, setWrongTries] = useState(0);
  const [notice, setNotice] = useState<string>();
  const [refocusAddress, setRefocusAddress] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // The reason is read once; the address no longer carries it (a reload would show it again).
  useEffect(() => {
    if (returned !== undefined)
      void navigate({
        to: "/",
        search: (previous) => ({ ...previous, error: undefined }),
        replace: true,
      });
  }, [navigate, returned]);

  // "Changer d’adresse": the person is back at the address box, where the keyboard should be.
  useEffect(() => {
    if (view !== "form" || !refocusAddress) return;
    setRefocusAddress(false);
    document.getElementById("signin-email")?.focus();
  }, [view, refocusAddress]);

  // Counts down the seconds until "resend" is allowed again.
  useEffect(() => {
    if (view !== "sent" || resendAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [view, resendAt]);
  const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));

  const sendLink = async (address: string, again: boolean) => {
    setSending(true);
    setFormError(undefined);
    const result = await authClient.signIn.magicLink({
      email: address,
      callbackURL: "/",
      errorCallbackURL: "/",
    });
    setSending(false);
    if (result.error) {
      // Too many attempts (KO-026): say when to try again, rather than blame the address.
      const text =
        result.error.status === 429 ? errorText(result.error) : m["web.signIn.linkFailed"]();
      setFormError(text);
      setNotice(undefined);
      return;
    }
    keep.set("local", ADDRESS_KEY, address);
    setEmail(address);
    setView("sent");
    setCode("");
    setProblem(undefined);
    setWrongTries(0);
    const nextAt = Date.now() + RESEND_SECONDS * 1000;
    setResendAt(nextAt);
    setNow(Date.now());
    setNotice(again ? m["web.signIn.resent"]() : undefined);
  };

  const startGithub = useCallback(async () => {
    setGithub("redirecting");
    const result = await authClient.signIn.social({
      provider: "github",
      callbackURL: "/",
      errorCallbackURL: "/",
    });
    // On success the browser is already leaving for GitHub.
    if (result?.error) setGithub("error");
  }, []);

  // A person who comes back with the browser's Back button finds the form, not a spinner that never ends.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) setGithub((state) => (state === "redirecting" ? "idle" : state));
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  // "Koklo réessaie tout seul": once, so that a GitHub that stays down does not send the page round in circles.
  const retried = useRef(false);
  useEffect(() => {
    if (github !== "error" || retried.current) return;
    const timer = window.setTimeout(() => {
      retried.current = true;
      keep.set("session", RETRIED_KEY, "1");
      void startGithub();
    }, GITHUB_RETRY_SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [github, startGithub]);
  useEffect(() => {
    if (github === "cancelled") keep.remove("session", RETRIED_KEY);
  }, [github]);

  const submitCode = async () => {
    if (code.length < CODE_LENGTH) {
      setProblem({ kind: "incomplete" });
      return;
    }
    setChecking(true);
    setProblem(undefined);
    const result = await authClient.signIn.emailOtp({ email, otp: code });
    if (!result.error) {
      window.location.assign("/");
      return;
    }
    setChecking(false);
    const reason = String(result.error.code ?? "");
    if (reason === "OTP_EXPIRED") setProblem({ kind: "expired" });
    else if (reason === "TOO_MANY_ATTEMPTS") setProblem({ kind: "tooMany" });
    else if (reason === "INVALID_OTP") {
      const tries = wrongTries + 1;
      setWrongTries(tries);
      setProblem(
        tries >= CODE_ATTEMPTS
          ? { kind: "tooMany" }
          : { kind: "wrong", left: CODE_ATTEMPTS - tries },
      );
    } else setProblem({ kind: "failed" });
  };

  const changeAddress = () => {
    // The address box is not mounted yet: the form's effect below moves focus once it is.
    setRefocusAddress(true);
    setView("form");
    setCode("");
    setProblem(undefined);
    setNotice(undefined);
    setFormError(undefined);
  };

  // A server that does not answer still gets the form: sending the link will say what is wrong.
  const methods = config?.login ?? { github: false, magicLink: true };
  if (isPending) return <SignInFrame footer={false} />;
  return (
    <SignInFrame>
      {view === "sent" ? (
        <SentView
          email={email}
          code={code}
          onCode={(next) => {
            setCode(next);
            setProblem(undefined);
          }}
          onSubmit={() => void submitCode()}
          checking={checking}
          problem={problem}
          resendIn={resendIn}
          onResend={() => void sendLink(email, true)}
          onChangeAddress={changeAddress}
          notice={notice}
          error={formError}
        />
      ) : view === "expired" ? (
        <ExpiredView
          email={remembered}
          sending={sending}
          error={formError}
          onNew={() => (remembered ? void sendLink(remembered, false) : changeAddress())}
          onOther={changeAddress}
        />
      ) : (
        <FormView
          email={email}
          onEmail={setEmail}
          onSubmit={() => void sendLink(email.trim(), false)}
          sending={sending}
          error={formError}
          github={github}
          onGithub={() => void startGithub()}
          methods={methods}
          inviteOnly={config?.signup === "invite-only"}
        />
      )}
    </SignInFrame>
  );
}
