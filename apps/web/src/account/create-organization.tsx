import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { authClient, slugOf } from "../lib/auth.ts";

/** Premier passage : l'organisation (agence, équipe, freelance) qui portera les projets, les clés et GitHub. */
export function CreateOrganization({ userName }: { userName: string }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name")).trim();
    setPending(true);
    const result = await authClient.organization.create({ name, slug: slugOf(name) });
    setPending(false);
    if (result.error) setError("La création a échoué. Réessayez.");
    else await queryClient.invalidateQueries();
  };

  return (
    <main className="setup">
      <form className="card stack signin" onSubmit={submit}>
        <h1>Bienvenue, {userName.split(" ")[0]}</h1>
        <p className="muted">
          Créez l'espace de votre équipe. Vous pourrez y inviter vos collègues et vos clients.
        </p>
        <label className="field">
          <span>Nom de l'organisation</span>
          <input name="name" required placeholder="Atelier Nord" />
        </label>
        <button type="submit" className="button" disabled={pending}>
          Créer l'organisation
        </button>
        {error && <p className="callout callout-error">{error}</p>}
      </form>
    </main>
  );
}
