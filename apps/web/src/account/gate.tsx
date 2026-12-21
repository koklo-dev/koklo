import type { Me } from "@koklo/contract";
import { resolvePreferences } from "@koklo/kit";
import { FormatProvider } from "@koklo/ui";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { browserTimeZone, orpc } from "../lib/api.ts";
import { authClient } from "../lib/auth.ts";
import { browserLocale, LocaleProvider, useMessages } from "../lib/i18n.tsx";
import { Desktop } from "../os/desktop.tsx";
import { SetupAi } from "./ai-key.tsx";
import { CreateOrganization } from "./create-organization.tsx";
import {
  LanguageStep,
  type LanguageStepValues,
  type LanguageStepVariant,
} from "./language-step.tsx";
import type { OrganizationDraft } from "./organization-step.tsx";
import { forgetSignInAttempt, SignIn } from "./sign-in.tsx";
import { ChooseOrganizationView, WelcomeView } from "./welcome-screen.tsx";

/** "Pas vous ?": signs out and starts again on the sign-in page; a refusal is said, not swallowed. */
function useOtherAddress() {
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const otherAddress = async () => {
    setFailed(false);
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error(result.error.message ?? "sign-out refused");
    } catch {
      setFailed(true);
      return;
    }
    queryClient.clear();
    window.location.assign("/");
  };
  return { otherAddress, failed };
}

/**
 * After a pick, the focus goes to the desktop's main landmark (the screen that held it is gone): once it is there, it
 * takes the focus, then the observer stops.
 */
function useFocusDesktop(active: boolean, done: () => void) {
  useEffect(() => {
    if (!active) return;
    const focusMain = () => {
      const main = document.querySelector<HTMLElement>("main[tabindex='-1']");
      if (!main) return false;
      main.focus();
      return true;
    };
    if (focusMain()) {
      done();
      return;
    }
    const observer = new MutationObserver(() => {
      if (focusMain()) {
        observer.disconnect();
        done();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [active, done]);
}

/** FinConnexionRetour with its call: the pick is remembered (`team.setActiveOrganization`), then the desktop opens. */
function ChooseOrganization({ me, onPicked }: { me: Me; onPicked: () => void }) {
  const m = useMessages();
  const queryClient = useQueryClient();
  const { otherAddress, failed } = useOtherAddress();
  const pick = useMutation({
    ...orpc.team.setActiveOrganization.mutationOptions(),
    onSuccess: () => {
      onPicked();
      return queryClient.invalidateQueries();
    },
  });
  const error = pick.isError
    ? m["web.back.pickFailed"]()
    : failed
      ? m["web.back.signOutFailed"]()
      : undefined;
  return (
    <ChooseOrganizationView
      person={me.user}
      organizations={me.organizations}
      pickingId={pick.isPending ? pick.variables?.organizationId : undefined}
      error={error}
      onPick={(organizationId) => {
        if (!pick.isPending) pick.mutate({ organizationId });
      }}
      onOtherAddress={() => void otherAddress()}
    />
  );
}

/** Whether she has confirmed her language and time zone: until then they are only what the browser says. */
export const confirmedPreferences = (me: Me) =>
  me.preferences.locale !== null && me.preferences.timeZone !== null;

/**
 * "Langue et heure" with its call: the confirmed values are saved (`account.setPreferences`), then `me.get` reloads and
 * the gate moves on. Closing the tab before that saves nothing: the browser's values apply and the step comes back.
 */
export function ConfirmLanguage({
  me,
  onSaved,
  variant = "owner",
  context,
}: {
  me: Me;
  onSaved?: () => void;
  /** The invitation's page shows the member's version (FinInvitationLangue), with her organization and role above. */
  variant?: LanguageStepVariant;
  context?: string;
}) {
  const m = useMessages();
  const queryClient = useQueryClient();
  const save = useMutation({
    ...orpc.account.setPreferences.mutationOptions(),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  return (
    <LanguageStep
      variant={variant}
      {...(context ? { context } : {})}
      person={me.user}
      detected={{
        locale: browserLocale(),
        timeZone: browserTimeZone(),
        formatLocale: navigator.language,
      }}
      saving={save.isPending}
      error={save.isError ? m["web.langStep.saveFailed"]() : undefined}
      onConfirm={(values: LanguageStepValues) => {
        if (!save.isPending) save.mutate(values, { onSuccess: onSaved });
      }}
    />
  );
}

/**
 * FinConnexionBienvenue, then "Langue et heure" (KO-110; skipped when she confirmed it already, a reload in the
 * middle of the onboarding), then the organization's creation (KO-103).
 */
function FirstSignIn({ me, onCreated }: { me: Me; onCreated: () => void }) {
  const [started, setStarted] = useState(false);
  // "Retour" on the organization step reopens the language step; what she had typed waits for her.
  const [reviewing, setReviewing] = useState(false);
  const [draft, setDraft] = useState<OrganizationDraft>();
  if (!started) return <WelcomeView person={me.user} onStart={() => setStarted(true)} />;
  if (!confirmedPreferences(me) || reviewing) {
    return <ConfirmLanguage me={me} onSaved={() => setReviewing(false)} />;
  }
  return (
    <CreateOrganization
      me={me}
      initial={draft}
      onBack={(typed) => {
        setDraft(typed);
        setReviewing(true);
      }}
      onCreated={onCreated}
    />
  );
}

/**
 * The language, formats and time zone the screens use (ADR 0007): hers once she confirmed them, else the browser's.
 */
export function Reader({ me, children }: { me: Me | undefined; children: ReactNode }) {
  const preferences = me?.preferences;
  const reader = useMemo(
    () =>
      resolvePreferences({
        person: preferences ? { ...preferences } : null,
        request: { locale: browserLocale(), timeZone: browserTimeZone() },
      }),
    [preferences],
  );
  return (
    <LocaleProvider locale={reader.locale}>
      <FormatProvider locale={reader.locale} timeZone={reader.timeZone}>
        {children}
      </FormatProvider>
    </LocaleProvider>
  );
}

export function useMe() {
  return useQuery({
    ...orpc.me.get.queryOptions(),
    retry: (count, error) =>
      !(error instanceof ORPCError && error.code === "UNAUTHORIZED") && count < 2,
  });
}

/**
 * Who is there: no session → sign-in; no organization → welcome, then creation; several organizations and none picked
 * yet → the pick; otherwise the desktop (a person in a single organization lands on it straight away). A failed
 * reload of who is signed in (the API went away for a moment) keeps the desktop and its windows: the connection
 * banner says it (KO-028).
 */
export function Gate() {
  const m = useMessages();
  const queryClient = useQueryClient();
  const me = useMe();
  const [focusDesktop, setFocusDesktop] = useState(false);
  // Right after she creates her organization the onboarding goes on with the AI key (KO-104), before the desktop.
  const [settingUp, setSettingUp] = useState(false);
  const desktopFocused = useCallback(() => setFocusDesktop(false), []);
  const desktopShown =
    me.data !== undefined &&
    !(me.data.organizations.length > 1 && me.data.activeOrganizationId === null) &&
    me.data.organizations.length > 0;
  useFocusDesktop(focusDesktop && desktopShown, desktopFocused);
  const signedIn = me.data !== undefined;
  useEffect(() => {
    if (signedIn) forgetSignInAttempt();
  }, [signedIn]);
  const screen = () => {
    if (me.error instanceof ORPCError && me.error.code === "UNAUTHORIZED") return <SignIn />;
    if (me.error && !me.data) {
      return (
        <main className="setup">
          <p className="callout callout-error">{m["web.gate.unreachable"]()}</p>
        </main>
      );
    }
    if (!me.data) return <main className="setup" aria-busy="true" />;
    if (me.data.organizations.length === 0)
      return <FirstSignIn me={me.data} onCreated={() => setSettingUp(true)} />;
    if (settingUp)
      return (
        <SetupAi
          me={me.data}
          onDone={() => {
            setSettingUp(false);
            setFocusDesktop(true);
            // The desktop reads whether the organization has a key (Koklo says it needs one otherwise).
            void queryClient.invalidateQueries();
          }}
        />
      );
    if (me.data.organizations.length > 1 && me.data.activeOrganizationId === null)
      return <ChooseOrganization me={me.data} onPicked={() => setFocusDesktop(true)} />;
    return <Desktop me={me.data} />;
  };
  return <Reader me={me.data}>{screen()}</Reader>;
}
