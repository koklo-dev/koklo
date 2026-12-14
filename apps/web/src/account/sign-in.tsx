import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { authClient, fetchServerConfig } from "../lib/auth.ts";
import { useErrorText, useMessages } from "../lib/i18n.tsx";

/** How long a sign-in link stays valid, as set on the server (Better Auth magic link). */
const LINK_MINUTES = 10;

/** Écran de connexion : GitHub si le serveur le propose, sinon (ou en plus) un lien reçu par e-mail. */
export function SignIn() {
  const m = useMessages();
  const errorText = useErrorText();
  const { data: config } = useQuery({ queryKey: ["server-config"], queryFn: fetchServerConfig });
  const [sentTo, setSentTo] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const sendLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email")).trim();
    setPending(true);
    setError(undefined);
    const result = await authClient.signIn.magicLink({ email, callbackURL: "/" });
    setPending(false);
    // Too many attempts (KO-026): say when to try again, rather than blame the address.
    if (result.error?.status === 429) setError(errorText(result.error));
    else if (result.error) setError(m["web.signIn.linkFailed"]());
    else setSentTo(email);
  };

  return (
    <main className="setup">
      <section className="card stack signin">
        <h1>{m["web.brand.name"]()}</h1>
        <p className="muted">{m["web.signIn.intro"]()}</p>
        {config?.login.github && (
          <button
            type="button"
            className="button"
            onClick={() => void authClient.signIn.social({ provider: "github", callbackURL: "/" })}
          >
            {m["web.signIn.github"]()}
          </button>
        )}
        {config?.login.magicLink &&
          (sentTo ? (
            <p className="callout">
              {m["web.signIn.linkSent"]({ email: sentTo, minutes: LINK_MINUTES })}
            </p>
          ) : (
            <form className="stack" onSubmit={sendLink}>
              <label className="field">
                <span>{m["web.signIn.emailLabel"]()}</span>
                <input name="email" type="email" required autoComplete="email" />
              </label>
              <button
                type="submit"
                className={config.login.github ? "button button-quiet" : "button"}
                disabled={pending}
              >
                {m["web.signIn.sendLink"]()}
              </button>
            </form>
          ))}
        {config && !config.login.github && !config.login.magicLink && (
          <p className="callout callout-error">{m["web.signIn.noMethod"]()}</p>
        )}
        {error && <p className="callout callout-error">{error}</p>}
      </section>
    </main>
  );
}
