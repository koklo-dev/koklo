import type { InvitationArrival, Me, PublicInvitation } from "@koklo/contract";
import { interfaceLanguage } from "@koklo/kit";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { orpc } from "../lib/api.ts";
import { authClient, fetchServerConfig } from "../lib/auth.ts";
import { useErrorText, useMessages } from "../lib/i18n.tsx";
import { cityOf } from "../lib/time-zones.ts";
import { ConfirmLanguage, confirmedPreferences, Reader, useMe } from "./gate.tsx";
import {
  ArrivalView,
  ClosedInvitationView,
  ExpiredInvitationView,
  type InvitationFacts,
  InvitationView,
  LoadingView,
  roleLabel,
  UnreachableView,
  WrongAccountView,
} from "./invitation-screen.tsx";
import { nativeName } from "./language-step.tsx";
import { CODE_LENGTH, type CodeProblem, SentView, SignInFrame } from "./sign-in-screen.tsx";

/** The same limits as the sign-in screen: a wrong code is tried this many times, "resend" waits this long. */
const CODE_ATTEMPTS = 3;
const RESEND_SECONDS = 60;
const METHOD_KEY = "koklo.invitation.method";

/** How she signs in is told again on the arrival screen ("Par e-mail"): kept for this tab only. */
const method = {
  get: (): "email" | "github" => {
    try {
      return window.sessionStorage.getItem(METHOD_KEY) === "github" ? "github" : "email";
    } catch {
      return "email";
    }
  },
  set: (value: "email" | "github") => {
    try {
      window.sessionStorage.setItem(METHOD_KEY, value);
    } catch {
      // Nothing kept: the arrival says "by email".
    }
  },
};

/**
 * The click on "Rejoindre", remembered in this browser while she signs in elsewhere (the mail, GitHub): the address
 * alone (`?go=1`) never joins anyone, since a crafted link could carry it. Short-lived, and spent by the acceptance.
 */
const PENDING_KEY = "koklo.invitation.pending";
const PENDING_MINUTES = 15;

export const pendingJoin = {
  mark: (invitationId: string) => {
    try {
      window.localStorage.setItem(
        PENDING_KEY,
        JSON.stringify({ id: invitationId, until: Date.now() + PENDING_MINUTES * 60_000 }),
      );
    } catch {
      // Nothing kept: she will click "Rejoindre" again when she is back.
    }
  },
  /** Whether her click on this invitation is remembered and still fresh. */
  matches: (invitationId: string): boolean => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(PENDING_KEY) ?? "null") as {
        id?: unknown;
        until?: unknown;
      } | null;
      return (
        saved?.id === invitationId && typeof saved.until === "number" && saved.until > Date.now()
      );
    } catch {
      return false;
    }
  },
  clear: () => {
    try {
      window.localStorage.removeItem(PENDING_KEY);
    } catch {
      // Nothing to clear.
    }
  },
};

/** A refusal of the public routes, with the message key and parameters the server gave (the 429 of the limits). */
class PublicCallError extends Error {
  readonly status: number;
  readonly key?: string;
  readonly params?: Record<string, string | number>;
  constructor(status: number, body: { key?: unknown; params?: unknown } | undefined) {
    super(`The request was refused (HTTP ${status})`);
    this.status = status;
    if (typeof body?.key === "string") this.key = body.key;
    if (body?.params && typeof body.params === "object") {
      this.params = body.params as Record<string, string | number>;
    }
  }
}

async function failureOf(response: Response): Promise<PublicCallError> {
  const body = (await response.json().catch(() => undefined)) as
    | { key?: unknown; params?: unknown }
    | undefined;
  return new PublicCallError(response.status, response.status === 429 ? body : undefined);
}

const isRateLimited = (error: unknown) => error instanceof PublicCallError && error.status === 429;

/** What the page of the link says of the invitation, before any sign-in (`GET /api/invitations/<id>`). */
async function fetchInvitation(id: string): Promise<PublicInvitation> {
  const response = await fetch(`/api/invitations/${encodeURIComponent(id)}`, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw await failureOf(response);
  return (await response.json()) as PublicInvitation;
}

/** "Demander un nouveau lien": tells the team (`POST /api/invitations/<id>/ask`); the answer is the same for any id. */
async function askForNewInvitation(id: string): Promise<void> {
  const response = await fetch(`/api/invitations/${encodeURIComponent(id)}/ask`, {
    method: "POST",
  });
  if (!response.ok) throw await failureOf(response);
}

const hasFacts = (invitation: PublicInvitation): invitation is InvitationFacts =>
  invitation.organization !== null;

/** "Français · Paris": her language and the city of her time zone, as the ready screen writes them. */
function languageAndTime(me: Me): string {
  const language = interfaceLanguage(me.preferences.locale ?? "") ?? "";
  const zone = me.preferences.timeZone;
  return [language ? nativeName(language) : "", zone ? cityOf(zone) : ""]
    .filter(Boolean)
    .join(" · ");
}

/** The key of the refusal a call came back with, if it was one of the invitation's. */
function refusalKeyOf(error: unknown): string | undefined {
  return error instanceof ORPCError ? (error.data as { key?: string } | undefined)?.key : undefined;
}

/**
 * The code of the same sign-in email, typed on another device: the invited address only (the page never asks for one),
 * three tries, as on the sign-in screen.
 */
function useSignInCode(email: string, onSignedIn: () => void) {
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<CodeProblem>();
  const [checking, setChecking] = useState(false);
  const [wrongTries, setWrongTries] = useState(0);
  const submit = async () => {
    if (code.length < CODE_LENGTH) {
      setProblem({ kind: "incomplete" });
      return;
    }
    setChecking(true);
    setProblem(undefined);
    const result = await authClient.signIn.emailOtp({ email, otp: code });
    if (!result.error) {
      method.set("email");
      onSignedIn();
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
  const reset = () => {
    setCode("");
    setProblem(undefined);
    setWrongTries(0);
  };
  return {
    code,
    problem,
    checking,
    submit,
    reset,
    onCode: (next: string) => {
      setCode(next);
      setProblem(undefined);
    },
  };
}

/** The link was sent: "Vérifiez votre boîte mail", with the code for another device and "Renvoyer". */
function LinkSent({
  invitationId,
  email,
  send,
  error,
}: {
  invitationId: string;
  email: string;
  send: () => Promise<boolean>;
  error?: string | undefined;
}) {
  const typed = useSignInCode(email, () =>
    window.location.assign(`/invitation/${encodeURIComponent(invitationId)}?go=1`),
  );
  const [resendAt, setResendAt] = useState(() => Date.now() + RESEND_SECONDS * 1000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (resendAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);
  const m = useMessages();
  const [notice, setNotice] = useState<string>();
  return (
    <SignInFrame>
      <SentView
        email={email}
        code={typed.code}
        onCode={typed.onCode}
        onSubmit={() => void typed.submit()}
        checking={typed.checking}
        problem={typed.problem}
        resendIn={Math.max(0, Math.ceil((resendAt - now) / 1000))}
        onResend={() => {
          void send().then((sent) => {
            if (!sent) return;
            typed.reset();
            setResendAt(Date.now() + RESEND_SECONDS * 1000);
            setNow(Date.now());
            setNotice(m["web.signIn.resent"]());
          });
        }}
        notice={notice}
        error={error}
      />
    </SignInFrame>
  );
}

/** The page of an invitation's link, signed in or not (KO-303), once its facts are known and the invitation is open. */
function OpenInvitation({
  invitationId,
  invitation,
  me,
  signedOut,
}: {
  invitationId: string;
  invitation: InvitationFacts & { email: string };
  me: Me | undefined;
  signedOut: boolean;
}) {
  const m = useMessages();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { go?: string; error?: string };
  const config = useQuery({ queryKey: ["server-config"], queryFn: fetchServerConfig });
  const invitedEmail = invitation.email.toLowerCase();
  const signedInAs = me?.user.email.toLowerCase();
  const mine = signedInAs === invitedEmail;
  // She came back from the link or from GitHub: that was her click on "Rejoindre", if this browser remembers it. The
  // address alone proves nothing: a link made by someone else must not join her without her click.
  const [joining, setJoining] = useState(search.go === "1" && pendingJoin.matches(invitationId));
  const [returned] = useState(search.error);
  const [busy, setBusy] = useState<"idle" | "link" | "github" | "join" | "decline">("idle");
  const [error, setError] = useState<string | undefined>(() =>
    returned === "link"
      ? m["web.invitation.linkExpired"]()
      : returned
        ? m["web.invitation.githubFailed"]()
        : undefined,
  );
  const [sent, setSent] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [arrival, setArrival] = useState<InvitationArrival>();
  const [switching, setSwitching] = useState(false);
  const [switchFailed, setSwitchFailed] = useState(false);

  // What came back in the address is read once.
  useEffect(() => {
    if (search.go !== undefined || search.error !== undefined) {
      void navigate({
        to: "/invitation/$invitationId",
        params: { invitationId },
        search: {},
        replace: true,
      });
    }
  }, [navigate, invitationId, search.go, search.error]);

  const accept = useMutation(orpc.team.acceptInvitation.mutationOptions());
  const decline = useMutation(orpc.team.declineInvitation.mutationOptions());
  const asked = useRef(false);
  const ready = me !== undefined && mine && confirmedPreferences(me);
  useEffect(() => {
    if (!joining || !ready || asked.current) return;
    asked.current = true;
    pendingJoin.clear();
    setBusy("join");
    accept.mutate(
      { invitationId },
      {
        onSuccess: (result) => setArrival(result),
        onError: (failure) => {
          setBusy("idle");
          setJoining(false);
          const key = refusalKeyOf(failure);
          // The invitation closed while she was here: the page shows how it stands now.
          if (
            key === "kit.error.invitationExpired" ||
            key === "kit.error.invitationClosed" ||
            key === "kit.error.invitationAccepted"
          ) {
            void queryClient.invalidateQueries({ queryKey: ["invitation", invitationId] });
            return;
          }
          asked.current = false;
          setUnverified(key === "kit.error.invitationUnverified");
          setError(key ? errorText(failure) : m["web.invitation.joinFailed"]());
        },
      },
    );
  }, [joining, ready, accept, invitationId, queryClient, errorText, m]);

  const sendLink = async (): Promise<boolean> => {
    setError(undefined);
    pendingJoin.mark(invitationId);
    const base = `/invitation/${encodeURIComponent(invitationId)}`;
    const result = await authClient.signIn.magicLink({
      email: invitedEmail,
      callbackURL: `${base}?go=1`,
      errorCallbackURL: `${base}?error=link`,
    });
    if (result.error) {
      setError(
        result.error.status === 429 ? errorText(result.error) : m["web.invitation.linkFailed"](),
      );
      return false;
    }
    method.set("email");
    return true;
  };

  const join = async () => {
    if (me && mine) {
      setError(undefined);
      setUnverified(false);
      setJoining(true);
      return;
    }
    setBusy("link");
    const ok = await sendLink();
    setBusy("idle");
    if (ok) setSent(true);
  };

  /** Signed in with the invited address, never confirmed: the link sent to it confirms it. */
  const sendConfirmation = async () => {
    setBusy("link");
    setNotice(undefined);
    const ok = await sendLink();
    setBusy("idle");
    if (ok) {
      setUnverified(false);
      setNotice(m["web.invitation.linkSentNotice"]({ email: invitedEmail }));
    }
  };

  const startGithub = async () => {
    setBusy("github");
    setError(undefined);
    const base = `/invitation/${encodeURIComponent(invitationId)}`;
    method.set("github");
    pendingJoin.mark(invitationId);
    const result = await authClient.signIn.social({
      provider: "github",
      callbackURL: `${base}?go=1`,
      errorCallbackURL: `${base}?error=github`,
    });
    // On success the browser is already leaving for GitHub.
    if (result?.error) {
      setBusy("idle");
      setError(m["web.invitation.githubFailed"]());
    }
  };

  const refuse = () => {
    setBusy("decline");
    setError(undefined);
    decline.mutate(
      { invitationId },
      {
        onSuccess: () => {
          setBusy("idle");
          void queryClient.invalidateQueries({ queryKey: ["invitation", invitationId] });
        },
        onError: () => {
          setBusy("idle");
          setError(m["web.invitation.declineFailed"]());
        },
      },
    );
  };

  const switchAccount = async () => {
    setSwitching(true);
    setSwitchFailed(false);
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error(result.error.message ?? "sign-out refused");
    } catch {
      setSwitching(false);
      setSwitchFailed(true);
      return;
    }
    queryClient.clear();
    window.location.assign(`/invitation/${encodeURIComponent(invitationId)}`);
  };

  const openDesktop = async () => {
    await queryClient.invalidateQueries();
    await navigate({ to: "/", search: {} });
  };

  if (arrival && me) {
    return (
      <ArrivalView
        person={me.user}
        organization={arrival.organizationName}
        memberRole={arrival.role}
        languageAndTime={languageAndTime(me)}
        signedInWith={method.get()}
        onOpen={() => void openDesktop()}
      />
    );
  }
  if (me && !mine) {
    return (
      <WrongAccountView
        invited={invitedEmail}
        current={me.user.email}
        person={me.user}
        switching={switching}
        error={switchFailed ? m["web.invitation.otherFailed"]() : undefined}
        onSwitch={() => void switchAccount()}
        onOpen={() => void openDesktop()}
      />
    );
  }
  if (me && mine && joining && !confirmedPreferences(me)) {
    // The step of KO-110 comes before the arrival; the acceptance follows it.
    return (
      <ConfirmLanguage
        me={me}
        variant="member"
        context={m["web.invitation.langContext"]({
          organization: invitation.organization.name,
          role: roleLabel(m, invitation.role),
        })}
      />
    );
  }
  if (sent && signedOut) {
    return (
      <LinkSent invitationId={invitationId} email={invitedEmail} send={sendLink} error={error} />
    );
  }
  return (
    <InvitationView
      invitation={invitation}
      email={invitedEmail}
      signedIn={mine}
      methods={config.data?.login ?? { github: false, magicLink: true }}
      busy={busy}
      error={error}
      notice={notice}
      unverified={unverified}
      onJoin={() => void join()}
      onGithub={() => void startGithub()}
      onDecline={refuse}
      onSendLink={() => void sendConfirmation()}
    />
  );
}

/**
 * The page of an invitation's link (KO-303, `/invitation/<id>`): public, signed in or not. It reads what the invitation
 * says (`GET /api/invitations/<id>`), shows the state it is in (open, expired, canceled, used, unknown), and for an
 * open one signs the person in with the invited address, by link or with GitHub, asks her language and time zone,
 * accepts (`team.acceptInvitation`) and welcomes her.
 */
export function InvitationPage({ invitationId }: { invitationId: string }) {
  const me = useMe();
  // The texts below are read inside the reader's language (her preferences once she is known), not before it.
  return (
    <Reader me={me.data}>
      <InvitationScreen invitationId={invitationId} me={me} />
    </Reader>
  );
}

function InvitationScreen({
  invitationId,
  me,
}: {
  invitationId: string;
  me: ReturnType<typeof useMe>;
}) {
  const m = useMessages();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const invitation = useQuery({
    queryKey: ["invitation", invitationId],
    queryFn: () => fetchInvitation(invitationId),
    retry: false,
  });
  const [ask, setAsk] = useState<"idle" | "asking" | "asked">("idle");
  const [askError, setAskError] = useState<string>();
  const signedOut = me.error instanceof ORPCError && me.error.code === "UNAUTHORIZED";
  const openDesktop = () => void navigate({ to: "/", search: {} });

  const screen = () => {
    if (invitation.isError) {
      const limited = isRateLimited(invitation.error);
      return (
        <UnreachableView
          rateLimited={limited}
          detail={limited ? errorText(invitation.error) : undefined}
          onRetry={() => void invitation.refetch()}
        />
      );
    }
    const facts = invitation.data;
    if (!facts || (me.isPending && !signedOut)) return <LoadingView />;
    if (facts.state === "expired" && hasFacts(facts)) {
      return (
        <ExpiredInvitationView
          invitation={facts}
          state={ask}
          error={askError}
          onAsk={() => {
            setAsk("asking");
            setAskError(undefined);
            askForNewInvitation(invitationId).then(
              () => setAsk("asked"),
              (failure: unknown) => {
                setAsk("idle");
                setAskError(
                  isRateLimited(failure) ? errorText(failure) : m["web.invitation.askFailed"](),
                );
              },
            );
          }}
        />
      );
    }
    if (facts.state === "pending" && hasFacts(facts) && facts.email) {
      return (
        <OpenInvitation
          invitationId={invitationId}
          invitation={{ ...facts, email: facts.email }}
          me={me.data}
          signedOut={signedOut}
        />
      );
    }
    const state =
      facts.state === "accepted" || facts.state === "canceled" ? facts.state : "unavailable";
    return <ClosedInvitationView state={state} onOpen={openDesktop} />;
  };
  return screen();
}
