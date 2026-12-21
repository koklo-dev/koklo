import { LLM_PROVIDERS, type LlmProvider, type Me } from "@koklo/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { client, orpc } from "../lib/api.ts";
import { authClient, fetchServerConfig } from "../lib/auth.ts";
import { useErrorText, useMessages, type WebMessageKey, type WebMessages } from "../lib/i18n.tsx";

/** Brand names stay as they are; only the generic provider has a message. */
const PROVIDER_NAMES: Record<Exclude<LlmProvider, "openai_compatible">, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  mistral: "Mistral",
  openrouter: "OpenRouter",
};
const providerName = (provider: LlmProvider, m: WebMessages) =>
  provider === "openai_compatible"
    ? m["web.settings.llm.openaiCompatible"]()
    : PROVIDER_NAMES[provider];

const SECTIONS = {
  ia: "web.settings.section.ai",
  github: "web.settings.section.github",
  compte: "web.settings.section.account",
  apparence: "web.settings.section.appearance",
  agents: "web.settings.section.agents",
} as const satisfies Record<string, WebMessageKey>;
type Section = keyof typeof SECTIONS;

/** The sections a person on the client side sees. */
const CLIENT_SECTIONS: readonly Section[] = ["compte", "apparence"];

/** The window's path picks a section: the desktop's right-click opens `/appearance`, the avatar `/agents`. */
const SECTION_OF_PATH: Readonly<Record<string, Section>> = {
  "/appearance": "apparence",
  "/agents": "agents",
  "/account": "compte",
  "/github": "github",
};

/** Organization settings, macOS style: a list of sections on the left, the detail on the right. */
const GITHUB_NAME = "GitHub";
/** The button that renews an expired token: the same GitHub flow, another label. */
const RENEW: WebMessageKey = "web.settings.github.renew";

export function SettingsApp({ me, path = "/" }: { me: Me; path?: string }) {
  const m = useMessages();
  const search = useSearch({ from: "/" });
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  // The client side (a Client or a Viewer) has her account and the look of her desktop; the agency's keys and
  // repositories are not hers.
  const client = organization?.role === "client" || organization?.role === "business";
  const sections = (Object.keys(SECTIONS) as Section[]).filter(
    (id) => !client || CLIENT_SECTIONS.includes(id),
  );
  const asked = SECTION_OF_PATH[path] ?? (search.github ? "github" : client ? "compte" : "ia");
  const initial = sections.includes(asked) ? asked : (sections[0] ?? "compte");
  const [section, setSection] = useState<Section>(initial);
  useEffect(() => setSection(initial), [initial]);
  const canManage = organization?.role === "owner" || organization?.role === "admin";
  return (
    <div className="split">
      <nav className="split-list list" aria-label={m["web.settings.sections"]()}>
        {sections.map((id) => (
          <button
            key={id}
            type="button"
            className={`list-row${id === section ? " is-active" : ""}`}
            onClick={() => setSection(id)}
          >
            <span className="list-title">{m[SECTIONS[id]]()}</span>
          </button>
        ))}
      </nav>
      <section className="split-detail pad stack">
        {section === "ia" && <LlmKeys canManage={canManage} />}
        {section === "github" && <Github canManage={canManage} result={search.github} />}
        {section === "compte" && <Account me={me} />}
        {section === "apparence" && (
          <Upcoming
            title={m["web.settings.section.appearance"]()}
            text={m["web.settings.appearance.soon"]()}
          />
        )}
        {section === "agents" && (
          <Upcoming
            title={m["web.settings.section.agents"]()}
            text={m["web.settings.agents.soon"]()}
          />
        )}
      </section>
    </div>
  );
}

function LlmKeys({ canManage }: { canManage: boolean }) {
  const m = useMessages();
  const queryClient = useQueryClient();
  const { data: keys = [] } = useQuery({
    ...orpc.settings.listAiKeys.queryOptions(),
    // `settings.manage` belongs to the Owner and Admin (KO-104): nobody else asks.
    enabled: canManage,
  });
  const [editing, setEditing] = useState<LlmProvider>();
  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.settings.listAiKeys.key() });
  const remove = useMutation(orpc.settings.removeAiKey.mutationOptions({ onSuccess: refresh }));

  return (
    <>
      <header className="stack-tight">
        <h2>{m["web.settings.section.ai"]()}</h2>
        <p className="muted">{m["web.settings.llm.intro"]()}</p>
      </header>
      <ul className="settings-list">
        {LLM_PROVIDERS.map((provider) => {
          const key = keys.find((item) => item.provider === provider);
          return (
            <li key={provider} className="settings-row">
              <div>
                <strong>{providerName(provider, m)}</strong>
                <div className="muted">
                  {key
                    ? [
                        m["web.settings.llm.keyHint"]({ hint: key.hint }),
                        key.defaultModel,
                        key.invalidated ? m["web.settings.llm.refused"]() : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : m["web.settings.llm.noKey"]()}
                </div>
              </div>
              {canManage && (
                <div className="row">
                  <button
                    type="button"
                    className="button button-quiet"
                    onClick={() => setEditing(provider)}
                  >
                    {key ? m["web.settings.llm.replace"]() : m["web.settings.llm.add"]()}
                  </button>
                  {key && (
                    <button
                      type="button"
                      className="button button-quiet"
                      onClick={() => remove.mutate({ provider })}
                    >
                      {m["web.settings.llm.remove"]()}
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
      {!canManage && <p className="muted">{m["web.settings.llm.onlyAdmins"]()}</p>}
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
  const m = useMessages();
  const errorText = useErrorText();
  /** A key that does not work is not saved: the sentence says why, and the form stays open. */
  const [refusal, setRefusal] = useState<string>();
  const save = useMutation(
    orpc.settings.setAiKey.mutationOptions({
      onSuccess: (answer) => {
        if (answer.ok) onDone();
        else setRefusal(answer.message);
      },
    }),
  );
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const model = String(form.get("model") ?? "").trim();
    const baseUrl = String(form.get("baseUrl") ?? "").trim();
    setRefusal(undefined);
    save.mutate({
      provider,
      apiKey: String(form.get("apiKey")),
      defaultModel: model || null,
      baseUrl: baseUrl || null,
    });
  };
  return (
    <form className="card stack" onSubmit={submit}>
      <strong>{m["web.settings.llm.keyFor"]({ provider: providerName(provider, m) })}</strong>
      <label className="field">
        <span>{m["web.settings.llm.apiKey"]()}</span>
        <input name="apiKey" type="password" required autoComplete="off" minLength={8} />
      </label>
      <label className="field">
        <span>{m["web.settings.llm.model"]()}</span>
        <input name="model" autoComplete="off" />
      </label>
      {provider === "openai_compatible" && (
        <label className="field">
          <span>{m["web.settings.llm.baseUrl"]()}</span>
          <input
            name="baseUrl"
            type="url"
            required
            placeholder={m["web.settings.llm.baseUrlPlaceholder"]()}
          />
        </label>
      )}
      <div className="row">
        <button type="submit" className="button" disabled={save.isPending}>
          {m["web.common.save"]()}
        </button>
        <button type="button" className="button button-quiet" onClick={onCancel}>
          {m["web.common.cancel"]()}
        </button>
      </div>
      {refusal && (
        <p className="callout callout-error" role="alert">
          {refusal}
        </p>
      )}
      {save.error && <p className="callout callout-error">{errorText(save.error)}</p>}
    </form>
  );
}

/** The `github` search parameter set by the API after the GitHub app installation, and its message. */
const GITHUB_RESULTS: Record<string, { tone: "ok" | "error"; text: WebMessageKey }> = {
  ok: { tone: "ok", text: "web.settings.github.result.ok" },
  "demande-envoyee": { tone: "ok", text: "web.settings.github.result.requestSent" },
  "etat-invalide": { tone: "error", text: "web.settings.github.result.invalidState" },
  "code-absent": { tone: "error", text: "web.settings.github.result.missingCode" },
  "installation-refusee": { tone: "error", text: "web.settings.github.result.installationRefused" },
};

function Github({ canManage, result }: { canManage: boolean; result: string | undefined }) {
  const m = useMessages();
  const { data } = useQuery({ ...orpc.settings.getGithub.queryOptions(), enabled: canManage });
  const message = result ? GITHUB_RESULTS[result] : undefined;
  return (
    <>
      <header className="stack-tight">
        <h2>{m["web.settings.section.github"]()}</h2>
        <p className="muted">{m["web.settings.github.intro"]()}</p>
      </header>
      {message && (
        <p className={`callout ${message.tone === "error" ? "callout-error" : ""}`}>
          {m[message.text]()}
        </p>
      )}
      {data?.mode === "local" ? (
        <p className="callout">{m["web.settings.github.localMode"]()}</p>
      ) : (
        <>
          <ul className="settings-list">
            {data?.installations.map((installation) => (
              <li key={installation.installationId} className="settings-row">
                <div>
                  <strong>{installation.accountLogin}</strong>
                  <div className="muted">
                    {installation.accountType === "User"
                      ? m["web.settings.github.personalAccount"]()
                      : m["web.settings.github.organizationAccount"]()}
                  </div>
                  {installation.tokenExpiredAt && (
                    <div className="callout callout-error" role="alert">
                      {m["web.settings.github.expired"]()}
                    </div>
                  )}
                </div>
                {installation.tokenExpiredAt && canManage && (
                  <InstallGithubButton configured={data?.configured ?? false} label={RENEW} />
                )}
              </li>
            ))}
            {data && data.installations.length === 0 && (
              <li className="settings-row muted">{m["web.settings.github.noAccount"]()}</li>
            )}
          </ul>
          {canManage ? (
            <InstallGithubButton configured={data?.configured ?? false} />
          ) : (
            <p className="muted">{m["web.settings.github.onlyAdmins"]()}</p>
          )}
        </>
      )}
    </>
  );
}

export function InstallGithubButton({
  configured,
  label = "web.settings.github.connect",
}: {
  configured: boolean;
  label?: WebMessageKey;
}) {
  const m = useMessages();
  const [error, setError] = useState<string>();
  if (!configured) {
    return <p className="callout callout-error">{m["web.settings.github.notConfigured"]()}</p>;
  }
  return (
    <>
      <button
        type="button"
        className="button"
        onClick={async () => {
          try {
            const { url } = await client.settings.startGithubInstall();
            window.location.assign(url);
          } catch {
            setError(m["web.settings.github.installFailed"]());
          }
        }}
      >
        {m[label]()}
      </button>
      {error && <p className="callout callout-error">{error}</p>}
    </>
  );
}

/** A section whose ticket has not landed yet: it says what it will be for (ux-rules.md, "No padlocks"). */
function Upcoming({ title, text }: { title: string; text: string }) {
  return (
    <>
      <h2>{title}</h2>
      <p className="muted">{text}</p>
    </>
  );
}

function Account({ me }: { me: Me }) {
  const m = useMessages();
  return (
    <>
      <h2>{m["web.settings.section.account"]()}</h2>
      <p>
        <strong>{me.user.name}</strong>
        <br />
        <span className="muted">{me.user.email}</span>
      </p>
      <SignInMethods email={me.user.email} />
      <div>
        <button
          type="button"
          className="button button-quiet"
          onClick={async () => {
            await authClient.signOut();
            window.location.assign("/");
          }}
        >
          {m["web.settings.account.signOut"]()}
        </button>
      </div>
    </>
  );
}

/**
 * The ways to sign in (KO-101): the address always works when the server sends emails; GitHub can be linked and
 * unlinked here, as long as one way in remains (the server refuses to unlink the last one).
 */
export function SignInMethods({ email }: { email: string }) {
  const m = useMessages();
  const queryClient = useQueryClient();
  const { data: config } = useQuery({ queryKey: ["server-config"], queryFn: fetchServerConfig });
  const accounts = useQuery({
    queryKey: ["auth", "accounts"],
    queryFn: async () => {
      const result = await authClient.listAccounts();
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
  });
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { error: returned, link } = useSearch({ from: "/" });
  // GitHub sent the person back from a link started here without linking (cancelled, or the account belongs to
  // someone else): said once. Any other `?error=` is not about this.
  const returnedFromLink = link === "github";
  const [linkFailed] = useState(returnedFromLink && returned !== undefined);
  useEffect(() => {
    if (returnedFromLink)
      void navigate({
        to: "/",
        search: (previous) => ({ ...previous, error: undefined, link: undefined }),
        replace: true,
      });
  }, [navigate, returnedFromLink]);
  const [problem, setProblem] = useState<string>();
  const github = accounts.data?.find((account) => account.providerId === "github");
  const unlink = useMutation({
    mutationFn: async (accountId: string) => {
      const result = await authClient.unlinkAccount({ accountId });
      // A real Error: `useErrorText` reads `message`, and keeps the Better Auth `code` to tell the failures apart.
      if (result.error)
        throw Object.assign(new Error(result.error.message ?? result.error.code), result.error);
    },
    onMutate: () => setProblem(undefined),
    onError: (error: { code?: string }) =>
      // Only the last way in is explained as such: any other failure says what it is.
      setProblem(
        error.code === "FAILED_TO_UNLINK_LAST_ACCOUNT"
          ? m["web.settings.account.unlinkRefused"]()
          : errorText(error),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["auth", "accounts"] }),
  });
  if (!config?.login.github && !github) return null;
  return (
    <section className="stack-tight" aria-labelledby="signin-methods">
      <h3 id="signin-methods">{m["web.settings.account.methods"]()}</h3>
      <ul className="settings-list">
        {config?.login.magicLink && (
          <li className="settings-row">
            <div>
              <strong>{m["web.settings.account.methodEmail"]()}</strong>
              <div className="muted">{email}</div>
            </div>
          </li>
        )}
        <li className="settings-row">
          <div>
            <strong>{GITHUB_NAME}</strong>
            <div className="muted">
              {github
                ? m["web.signIn.githubLinked"]()
                : m["web.settings.account.githubNotLinked"]()}
            </div>
          </div>
          {github ? (
            <button
              type="button"
              className="button button-quiet"
              disabled={unlink.isPending}
              onClick={() => unlink.mutate(github.id)}
            >
              {m["web.settings.account.githubUnlink"]()}
            </button>
          ) : (
            <button
              type="button"
              className="button button-quiet"
              onClick={() =>
                void authClient.linkSocial({
                  provider: "github",
                  callbackURL: "/?w=settings",
                  errorCallbackURL: "/?w=settings&link=github",
                })
              }
            >
              {m["web.settings.account.githubLink"]()}
            </button>
          )}
        </li>
      </ul>
      {problem && (
        <p className="callout callout-error" role="alert">
          {problem}
        </p>
      )}
      {linkFailed && !problem && (
        <p className="callout callout-error" role="alert">
          {m["web.settings.account.linkFailed"]()}
        </p>
      )}
    </section>
  );
}
