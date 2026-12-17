import { ORPCError } from "@orpc/client";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { orpc } from "../lib/api.ts";
import { useMessages } from "../lib/i18n.tsx";
import { Desktop } from "../os/desktop.tsx";
import { CreateOrganization } from "./create-organization.tsx";
import { forgetSignInAttempt, SignIn } from "./sign-in.tsx";

/**
 * Who is there: no session → sign-in; no organization → creation; otherwise the desktop. A failed reload of who is
 * signed in (the API went away for a moment) keeps the desktop and its windows: the connection banner says it (KO-028).
 */
export function Gate() {
  const m = useMessages();
  const me = useQuery({
    ...orpc.me.get.queryOptions(),
    retry: (count, error) =>
      !(error instanceof ORPCError && error.code === "UNAUTHORIZED") && count < 2,
  });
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
  if (me.data.organizations.length === 0)
    return <CreateOrganization userName={me.data.user.name} />;
  return <Desktop me={me.data} />;
}
