import {
  CLIENT_CODE_ATTEMPTS,
  CLIENT_CODE_COOLDOWN_SECONDS,
  type InvitationArrival,
  type Me,
} from "@koklo/contract";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { orpc } from "../lib/api.ts";
import { authClient } from "../lib/auth.ts";
import { useErrorText, useMessages } from "../lib/i18n.tsx";
import {
  ClientArrivalView,
  ClientCodeView,
  ClientWelcomeView,
} from "./client-invitation-screen.tsx";
import { ConfirmLanguage, confirmedPreferences } from "./gate.tsx";
import { type InvitationFacts, WrongAccountView } from "./invitation-screen.tsx";
import {
  askForClientCode,
  isRateLimited,
  PublicCallError,
  refusalKeyOf,
} from "./invitation-shared.ts";
import { CODE_LENGTH, type CodeProblem } from "./sign-in-screen.tsx";

/** Where she lands once she is in: her own desktop (KO-306) opens on `/`. */
export const CLIENT_HOME = "/";

/** What typing the code does: asks Better Auth to sign in the invited address (never another) and counts the wrong tries. */
function useClientCode(email: string, onSignedIn: () => void) {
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
      onSignedIn();
      return;
    }
    setChecking(false);
    const reason = String(result.error.code ?? "");
    if (reason === "OTP_EXPIRED") setProblem({ kind: "expired" });
    else if (reason === "TOO_MANY_ATTEMPTS") setProblem({ kind: "tooMany" });
    else if (reason === "INVALID_OTP") {
      // The server counts the tries (a reload or another tab does not reset them): its answer says how many are left.
      const told = (result.error as { attemptsLeft?: unknown }).attemptsLeft;
      const tries = wrongTries + 1;
      setWrongTries(tries);
      const left = typeof told === "number" ? told : CLIENT_CODE_ATTEMPTS - tries;
      setProblem(left <= 0 ? { kind: "tooMany" } : { kind: "wrong", left });
    } else setProblem({ kind: "failed" });
  };
  const reset = () => {
    setCode("");
    setProblem(undefined);
    setWrongTries(0);
  };
  const onCode = (next: string) => {
    setCode(next);
    setProblem(undefined);
  };
  return { code, problem, checking, submit, reset, onCode };
}

/** Seconds left until `at`, counted down every second while there are some. */
function useCountdown(at: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [at]);
  return Math.max(0, Math.ceil((at - now) / 1000));
}

/**
 * The page of a client's invitation (KO-305): the agency's, with her address, no GitHub and no technical footer. The
 * click on "Recevoir mon code" sends the 6-digit code (nothing is sent by opening the link); typing it signs in the invited
 * address, which is her explicit act. The step "Langue et heure" comes next, then the acceptance for that address
 * (`team.acceptInvitation`, the team's own rules: the click or the typed code is the only trigger, never the address's
 * parameters), then the welcome.
 */
export function ClientInvitation({
  invitationId,
  invitation,
  me,
}: {
  invitationId: string;
  invitation: InvitationFacts & { email: string };
  me: Me | undefined;
}) {
  const m = useMessages();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const invitedEmail = invitation.email.toLowerCase();
  const mine = me?.user.email.toLowerCase() === invitedEmail;
  const [stage, setStage] = useState<"welcome" | "code">("welcome");
  const [busy, setBusy] = useState<"idle" | "code" | "join">("idle");
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [resendAt, setResendAt] = useState(0);
  const resendIn = useCountdown(resendAt);
  // Her own act in this page: the typed code, or the click on "Ouvrir mon projet" once signed in as that address.
  const [joining, setJoining] = useState(false);
  const [arrival, setArrival] = useState<InvitationArrival>();
  const [switching, setSwitching] = useState(false);
  const [switchFailed, setSwitchFailed] = useState(false);
  const accept = useMutation(orpc.team.acceptInvitation.mutationOptions());
  const asked = useRef(false);
  const ready = me !== undefined && mine && confirmedPreferences(me);

  useEffect(() => {
    if (!joining || !ready || asked.current) return;
    asked.current = true;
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
          setError(key ? errorText(failure) : m["web.client.joinFailed"]());
        },
      },
    );
  }, [joining, ready, accept, invitationId, queryClient, errorText, m]);

  const typed = useClientCode(invitedEmail, () => {
    setJoining(true);
    setError(undefined);
    void queryClient.invalidateQueries();
  });

  /** Asks for a code; the server says when to wait (a minute between two codes, the hour's budget of the address). */
  const sendCode = async (again: boolean): Promise<boolean> => {
    setError(undefined);
    setNotice(undefined);
    try {
      await askForClientCode(invitationId);
    } catch (failure) {
      if (isRateLimited(failure)) {
        const seconds = failure instanceof PublicCallError ? Number(failure.params?.seconds) : 0;
        if (seconds > 0) setResendAt(Date.now() + seconds * 1000);
        setError(errorText(failure));
      } else setError(m["web.client.sendFailed"]());
      return false;
    }
    typed.reset();
    setResendAt(Date.now() + CLIENT_CODE_COOLDOWN_SECONDS * 1000);
    setNotice(again ? m["web.client.resent"]({ email: invitedEmail }) : undefined);
    return true;
  };

  /** "Renvoyer un code": one request at a time, and what the last one said is cleared when it starts. */
  const resend = async () => {
    if (resending) return;
    setResending(true);
    typed.onCode(typed.code);
    await sendCode(true);
    setResending(false);
  };

  const start = async () => {
    if (me && mine) {
      setError(undefined);
      setJoining(true);
      return;
    }
    setBusy("code");
    const sent = await sendCode(false);
    setBusy("idle");
    if (sent) setStage("code");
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

  const openProject = async () => {
    await queryClient.invalidateQueries();
    await navigate({ to: CLIENT_HOME, search: {} });
  };

  if (arrival && me) {
    return (
      <ClientArrivalView
        person={me.user}
        organization={arrival.organizationName}
        project={invitation.project}
        contact={arrival.inviter}
        onOpen={() => void openProject()}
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
        onOpen={() => void openProject()}
      />
    );
  }
  if (me && mine && joining && !confirmedPreferences(me)) {
    // The step of KO-110 comes before the acceptance and the welcome.
    const organization = invitation.organization.name;
    return (
      <ConfirmLanguage
        me={me}
        variant="client"
        context={
          invitation.project
            ? m["web.client.langContext"]({ project: invitation.project, organization })
            : m["web.client.langContextNoProject"]({ organization })
        }
      />
    );
  }
  if (stage === "code" && !(me && mine)) {
    return (
      <ClientCodeView
        invitation={invitation}
        email={invitedEmail}
        code={typed.code}
        onCode={typed.onCode}
        onSubmit={() => void typed.submit()}
        checking={typed.checking || joining}
        problem={typed.problem}
        resendIn={resendIn}
        resending={resending}
        onResend={() => void resend()}
        notice={notice}
        error={error}
      />
    );
  }
  return (
    <ClientWelcomeView
      invitation={invitation}
      email={invitedEmail}
      signedIn={mine}
      busy={busy}
      error={error}
      onStart={() => void start()}
    />
  );
}
