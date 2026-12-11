import { LLM_PROVIDERS, type LlmProvider, type Me } from "@koklo/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { client, orpc } from "../lib/api.ts";
import { authClient } from "../lib/auth.ts";

const PROVIDER_NAMES: Record<LlmProvider, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  mistral: "Mistral",
  openrouter: "OpenRouter",
  openai_compatible: "Compatible OpenAI",
};

const SECTIONS = { ia: "Clés d'IA", github: "GitHub", compte: "Compte" } as const;
type Section = keyof typeof SECTIONS;

/** Réglages de l'organisation, façon macOS : une liste de sections à gauche, le détail à droite. */
export function SettingsApp({ me }: { me: Me }) {
  const search = useSearch({ from: "/" });
  const [section, setSection] = useState<Section>(search.github ? "github" : "ia");
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const canManage = organization?.role === "owner" || organization?.role === "admin";
  return (
    <div className="split">
      <nav className="split-list list" aria-label="Sections">
        {(Object.keys(SECTIONS) as Section[]).map((id) => (
          <button
            key={id}
            type="button"
            className={`list-row${id === section ? " is-active" : ""}`}
            onClick={() => setSection(id)}
          >
            <span className="list-title">{SECTIONS[id]}</span>
          </button>
        ))}
      </nav>
      <section className="split-detail pad stack">
        {section === "ia" && <LlmKeys canManage={canManage} />}
        {section === "github" && <Github canManage={canManage} result={search.github} />}
        {section === "compte" && <Account me={me} />}
      </section>
    </div>
  );
}

function LlmKeys({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const { data: keys = [] } = useQuery(orpc.settings.llm.list.queryOptions());
  const [editing, setEditing] = useState<LlmProvider>();
  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.settings.llm.key() });
  const remove = useMutation(orpc.settings.llm.remove.mutationOptions({ onSuccess: refresh }));

  return (
    <>
      <header className="stack-tight">
        <h2>Clés d'IA</h2>
        <p className="muted">
          L'agent de cadrage utilise la clé de votre organisation. Elle est chiffrée sur le serveur
          et n'est jamais réaffichée.
        </p>
      </header>
      <ul className="settings-list">
        {LLM_PROVIDERS.map((provider) => {
          const key = keys.find((item) => item.provider === provider);
          return (
            <li key={provider} className="settings-row">
              <div>
                <strong>{PROVIDER_NAMES[provider]}</strong>
                <div className="muted">
                  {key
                    ? `Clé ••••${key.hint}${key.defaultModel ? ` · ${key.defaultModel}` : ""}${key.invalidated ? " · refusée par le fournisseur" : ""}`
                    : "Aucune clé"}
                </div>
              </div>
              {canManage && (
                <div className="row">
                  <button
                    type="button"
                    className="button button-quiet"
                    onClick={() => setEditing(provider)}
                  >
                    {key ? "Remplacer" : "Ajouter"}
                  </button>
                  {key && (
                    <button
                      type="button"
                      className="button button-quiet"
                      onClick={() => remove.mutate({ provider })}
                    >
                      Retirer
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editing && (
        <KeyForm
          provider={editing}
          onDone={() => {
            setEditing(undefined);
            void refresh();
          }}
          onCancel={() => setEditing(undefined)}
        />
      )}
      {!canManage && (
        <p className="muted">Seuls le propriétaire et les admins modifient les clés.</p>
      )}
    </>
  );
}

function KeyForm({
  provider,
  onDone,
  onCancel,
}: {
  provider: LlmProvider;
  onDone: () => void;
  onCancel: () => void;
}) {
  const save = useMutation(orpc.settings.llm.set.mutationOptions({ onSuccess: onDone }));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const model = String(form.get("model") ?? "").trim();
    const baseUrl = String(form.get("baseUrl") ?? "").trim();
    save.mutate({
      provider,
      apiKey: String(form.get("apiKey")),
      defaultModel: model || null,
      baseUrl: baseUrl || null,
    });
  };
  return (
    <form className="card stack" onSubmit={submit}>
      <strong>Clé {PROVIDER_NAMES[provider]}</strong>
      <label className="field">
        <span>Clé d'API</span>
        <input name="apiKey" type="password" required autoComplete="off" minLength={8} />
      </label>
      <label className="field">
        <span>Modèle par défaut (facultatif)</span>
        <input name="model" autoComplete="off" />
      </label>
      {provider === "openai_compatible" && (
        <label className="field">
          <span>Adresse de base</span>
          <input name="baseUrl" type="url" required placeholder="https://…/v1" />
        </label>
      )}
      <div className="row">
        <button type="submit" className="button" disabled={save.isPending}>
          Enregistrer
        </button>
        <button type="button" className="button button-quiet" onClick={onCancel}>
          Annuler
        </button>
      </div>
      {save.error && <p className="callout callout-error">{save.error.message}</p>}
    </form>
  );
}

const GITHUB_RESULTS: Record<string, { tone: "ok" | "error"; text: string }> = {
  ok: { tone: "ok", text: "L'application GitHub est reliée à votre organisation." },
  "demande-envoyee": {
    tone: "ok",
    text: "Demande envoyée aux propriétaires du compte GitHub. Revenez ici une fois l'installation approuvée.",
  },
  "etat-invalide": {
    tone: "error",
    text: "Le lien d'installation a expiré ou a déjà servi. Relancez l'installation depuis ici.",
  },
  "code-absent": {
    tone: "error",
    text: "GitHub n'a pas confirmé votre identité. L'application doit demander l'autorisation de l'utilisateur pendant l'installation.",
  },
  "installation-refusee": {
    tone: "error",
    text: "Votre compte GitHub ne voit pas cette installation : elle n'a pas été reliée.",
  },
};

function Github({ canManage, result }: { canManage: boolean; result: string | undefined }) {
  const { data } = useQuery(orpc.github.status.queryOptions());
  const message = result ? GITHUB_RESULTS[result] : undefined;
  return (
    <>
      <header className="stack-tight">
        <h2>GitHub</h2>
        <p className="muted">
          Koklo recopie la spec dans vos dépôts grâce à son application GitHub. Elle n'accède qu'aux
          dépôts que vous lui ouvrez.
        </p>
      </header>
      {message && (
        <p className={`callout ${message.tone === "error" ? "callout-error" : ""}`}>
          {message.text}
        </p>
      )}
      {data?.mode === "local" ? (
        <p className="callout">
          Ce serveur utilise des dépôts git locaux (mode développement) : GitHub n'est pas
          nécessaire.
        </p>
      ) : (
        <>
          <ul className="settings-list">
            {data?.installations.map((installation) => (
              <li key={installation.installationId} className="settings-row">
                <div>
                  <strong>{installation.accountLogin}</strong>
                  <div className="muted">
                    {installation.accountType === "User"
                      ? "Compte personnel"
                      : "Organisation GitHub"}
                  </div>
                </div>
              </li>
            ))}
            {data && data.installations.length === 0 && (
              <li className="settings-row muted">Aucun compte GitHub relié.</li>
            )}
          </ul>
          {canManage ? (
            <InstallGithubButton configured={data?.configured ?? false} />
          ) : (
            <p className="muted">Seuls le propriétaire et les admins relient GitHub.</p>
          )}
        </>
      )}
    </>
  );
}

export function InstallGithubButton({ configured }: { configured: boolean }) {
  const [error, setError] = useState<string>();
  if (!configured) {
    return (
      <p className="callout callout-error">
        L'application GitHub n'est pas configurée sur ce serveur (GITHUB_APP_*).
      </p>
    );
  }
  return (
    <>
      <button
        type="button"
        className="button"
        onClick={async () => {
          try {
            const { url } = await client.github.installUrl();
            window.location.assign(url);
          } catch {
            setError("Impossible de lancer l'installation. Réessayez.");
          }
        }}
      >
        Relier un compte GitHub
      </button>
      {error && <p className="callout callout-error">{error}</p>}
    </>
  );
}

function Account({ me }: { me: Me }) {
  return (
    <>
      <h2>Compte</h2>
      <p>
        <strong>{me.user.name}</strong>
        <br />
        <span className="muted">{me.user.email}</span>
      </p>
      <div>
        <button
          type="button"
          className="button button-quiet"
          onClick={async () => {
            await authClient.signOut();
            window.location.assign("/");
          }}
        >
          Se déconnecter
        </button>
      </div>
    </>
  );
}
