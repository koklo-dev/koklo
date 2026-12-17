import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { authClient, slugOf } from "../lib/auth.ts";
import { useMessages } from "../lib/i18n.tsx";

/** First visit: the organization (agency, team, freelancer) that will hold the projects, the keys and GitHub. */
export function CreateOrganization({ userName }: { userName: string }) {
  const m = useMessages();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  // Coming from "Start setting up": the keyboard and screen readers land on the first field.
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameInput.current?.focus();
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name")).trim();
    setPending(true);
    const result = await authClient.organization.create({ name, slug: slugOf(name) });
    setPending(false);
    if (result.error) setError(m["web.organization.createFailed"]());
    else await queryClient.invalidateQueries();
  };

  return (
    <main className="setup">
      <form className="card stack signin" onSubmit={submit}>
        <h1>{m["web.organization.welcome"]({ firstName: userName.split(" ")[0] ?? userName })}</h1>
        <p className="muted">{m["web.organization.intro"]()}</p>
        <label className="field">
          <span>{m["web.organization.nameLabel"]()}</span>
          <input
            ref={nameInput}
            name="name"
            required
            placeholder={m["web.organization.namePlaceholder"]()}
          />
        </label>
        <button type="submit" className="button" disabled={pending}>
          {m["web.organization.create"]()}
        </button>
        {error && <p className="callout callout-error">{error}</p>}
      </form>
    </main>
  );
}
