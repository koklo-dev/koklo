import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { authClient, fetchServerConfig } from "../lib/auth.ts";

/** Écran de connexion : GitHub si le serveur le propose, sinon (ou en plus) un lien reçu par e-mail. */
export function SignIn() {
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
    if (result.error) setError("Impossible d'envoyer le lien. Vérifiez l'adresse et réessayez.");
    else setSentTo(email);
  };

  return (
    <main className="setup">
      <section className="card stack signin">
        <h1>Koklo</h1>
        <p className="muted">Connectez-vous pour retrouver vos projets.</p>
        {config?.login.github && (
          <button
            type="button"
            className="button"
            onClick={() => void authClient.signIn.social({ provider: "github", callbackURL: "/" })}
          >
            Continuer avec GitHub
          </button>
        )}
        {config?.login.magicLink &&
          (sentTo ? (
            <p className="callout">
              Un lien de connexion vient de partir vers <strong>{sentTo}</strong>. Il est valable 10
              minutes.
            </p>
          ) : (
            <form className="stack" onSubmit={sendLink}>
              <label className="field">
                <span>Adresse e-mail</span>
                <input name="email" type="email" required autoComplete="email" />
              </label>
              <button
                type="submit"
                className={config.login.github ? "button button-quiet" : "button"}
                disabled={pending}
              >
                Recevoir un lien de connexion
              </button>
            </form>
          ))}
        {config && !config.login.github && !config.login.magicLink && (
          <p className="callout callout-error">
            Aucun moyen de connexion n'est configuré sur ce serveur (GitHub ou envoi d'e-mails).
          </p>
        )}
        {error && <p className="callout callout-error">{error}</p>}
      </section>
    </main>
  );
}
