import type { Me } from "@koklo/contract";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { orpc } from "../lib/api.ts";
import { authClient } from "../lib/auth.ts";
import { useMessages } from "../lib/i18n.tsx";
import { Desktop } from "../os/desktop.tsx";
import { CreateOrganization } from "./create-organization.tsx";
import { forgetSignInAttempt, SignIn } from "./sign-in.tsx";
import { ChooseOrganizationView, WelcomeView } from "./welcome-screen.tsx";

/** "Pas vous ?": signs out and starts again on the sign-in page. */
function useOtherAddress() {
  const queryClient = useQueryClient();
  return () => {
    void authClient.signOut().then(() => {
      queryClient.clear();
      window.location.assign("/");
    });
  };
}

/** FinConnexionRetour with its call: the pick is remembered (`team.setActiveOrganization`), then the desktop opens. */
function ChooseOrganization({ me }: { me: Me }) {
  const m = useMessages();
  const queryClient = useQueryClient();
  const otherAddress = useOtherAddress();
  const pick = useMutation({
    ...orpc.team.setActiveOrganization.mutationOptions(),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  return (
    <ChooseOrganizationView
      person={me.user}
      organizations={me.organizations}
      pickingId={pick.isPending ? pick.variables?.organizationId : undefined}
      error={pick.isError ? m["web.back.pickFailed"]() : undefined}
      onPick={(organizationId) => pick.mutate({ organizationId })}
      onOtherAddress={otherAddress}
    />
  );
}

/** FinConnexionBienvenue, then the organization's creation until the onboarding steps arrive (KO-110, KO-103). */
function FirstSignIn({ me }: { me: Me }) {
  const [started, setStarted] = useState(false);
  if (!started) return <WelcomeView person={me.user} onStart={() => setStarted(true)} />;
  return <CreateOrganization userName={me.user.name} />;
}

function useMe() {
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
  const me = useMe();
  const signedIn = me.data !== undefined;
  useEffect(() => {
    if (signedIn) forgetSignInAttempt();
  }, [signedIn]);
  if (me.error instanceof ORPCError && me.error.code === "UNAUTHORIZED") return <SignIn />;
  if (me.error && !me.data) {
    return (
      <main className="setup">
        <p className="callout callout-error">{m["web.gate.unreachable"]()}</p>
      </main>
    );
  }
  if (!me.data) return <main className="setup" aria-busy="true" />;
  if (me.data.organizations.length === 0) return <FirstSignIn me={me.data} />;
  if (me.data.organizations.length > 1 && me.data.activeOrganizationId === null)
    return <ChooseOrganization me={me.data} />;
  return <Desktop me={me.data} />;
}
