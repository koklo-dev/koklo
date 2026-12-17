import type { AiKeySaved, LlmProvider } from "@koklo/contract";
import { Icon } from "@koklo/ui";
import { type ChangeEvent, type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useMessages } from "../lib/i18n.tsx";
import { AI_PROVIDERS, providerName, providerNote } from "./ai-providers.ts";
import "./language-step.css";
import "./organization-step.css";
import "./ai-key-step.css";
import { SignInFrame } from "./sign-in-screen.tsx";
import { type PersonView, personOf, useFocusOnMount } from "./welcome-screen.tsx";

/**
 * The AI key step of the onboarding (KO-104, FinMiseEnRouteIA, FinMiseEnRouteCleRefusee, FinMiseEnRouteCleOK): one of
 * six providers, the organization's key, checked with a test sentence. A key that does not work is not saved and the
 * sentence says why; a key that works is saved, and from then on the screen only knows its last four characters.
 * "Plus tard" skips it: the desktop opens and Koklo says it needs a key when she opens it.
 */

/** The step the owner is on in the onboarding. */
export const AI_STEP = { step: 4, total: 4 } as const;

const BARS = [0, 1, 2, 3] as const;

/** What the address of a server of her own starts with. */
const URL_PLACEHOLDER = "https://";

/** What `settings.setAiKey` is given. */
export interface AiKeyValues {
  readonly provider: LlmProvider;
  readonly apiKey: string;
  readonly defaultModel: string | null;
  readonly baseUrl: string | null;
}

/** What is left of the key once it is saved: the last four characters, and what it was tried with. */
export interface SavedAiKey {
  readonly provider: LlmProvider;
  readonly hint: string;
  readonly model: string;
}

export interface AiKeyStepProps {
  readonly person: PersonView;
  /** Tries the key and saves it if it works; a thrown error is "could not check", a refusal comes back as an answer. */
  readonly onSave: (values: AiKeyValues) => Promise<AiKeySaved>;
  /** "Plus tard": on to the desktop without a key. */
  readonly onLater: () => void;
  /** "Terminer", once a key is saved. */
  readonly onFinish: (saved: SavedAiKey) => void;
}

type Phase =
  | { readonly kind: "idle" }
  | { readonly kind: "checking" }
  | { readonly kind: "refused"; readonly message: string }
  | { readonly kind: "failed" }
  | { readonly kind: "saved"; readonly saved: SavedAiKey };

/** The key as the screen shows it once it is saved: dots, then the last four characters. */
const MASK = "••••••••••••";

/** Phones: the box has no room for the model next to the badge, so the model goes to the help line. */
const NARROW = "(max-width: 520px)";

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia?.(NARROW).matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.(NARROW);
    if (!query) return;
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}

export function AiKeyStep({ person, onSave, onLater, onFinish }: AiKeyStepProps) {
  const m = useMessages();
  const ids = useId();
  const title = useFocusOnMount<HTMLHeadingElement>();
  const keyInput = useRef<HTMLInputElement>(null);
  const urlInput = useRef<HTMLInputElement>(null);
  const modelInput = useRef<HTMLInputElement>(null);
  const finishButton = useRef<HTMLButtonElement>(null);
  const narrow = useNarrow();

  const [provider, setProvider] = useState<LlmProvider>("anthropic");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  /** What is missing on a try with an empty field: said once she tries, not while she is still typing. */
  const [missing, setMissing] = useState<"key" | "server" | null>(null);

  const server = provider === "openai_compatible";
  const saved = phase.kind === "saved" ? phase.saved : null;
  const checking = phase.kind === "checking";
  const name = providerName(provider, m);

  // Once the key is saved the next action is "Terminer": the focus goes there, where the keyboard is needed next.
  useEffect(() => {
    if (saved) finishButton.current?.focus();
  }, [saved]);

  const pick = (next: LlmProvider) => {
    if (next === provider || checking || saved) return;
    setProvider(next);
    // Another provider, another key: what was typed or refused does not carry over, nor the server's address or model.
    setApiKey("");
    setBaseUrl("");
    setModel("");
    setPhase({ kind: "idle" });
    setMissing(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (checking || saved) return;
    if (apiKey.trim() === "") {
      setMissing("key");
      keyInput.current?.focus();
      return;
    }
    if (server && (baseUrl.trim() === "" || model.trim() === "")) {
      setMissing("server");
      (baseUrl.trim() === "" ? urlInput : modelInput).current?.focus();
      return;
    }
    setMissing(null);
    setPhase({ kind: "checking" });
    try {
      const answer = await onSave({
        provider,
        apiKey: apiKey.trim(),
        // The model and the address belong to a server of her own only; the other providers use their own.
        defaultModel: server ? model.trim() || null : null,
        baseUrl: server ? baseUrl.trim() : null,
      });
      if (answer.ok) {
        // The key is not kept here any more: from now on only its last four characters are known.
        setApiKey("");
        setPhase({
          kind: "saved",
          saved: { provider, hint: answer.credential.hint, model: answer.model },
        });
      } else {
        setPhase({ kind: "refused", message: answer.message });
        keyInput.current?.focus();
      }
    } catch {
      setPhase({ kind: "failed" });
      keyInput.current?.focus();
    }
  };

  const refused = phase.kind === "refused";
  const keyProblem = refused || phase.kind === "failed" || missing === "key";
  const keyHelpId = `${ids}-key-help`;
  const serverHelpId = `${ids}-server-help`;
  const keyMessage =
    phase.kind === "refused"
      ? phase.message
      : phase.kind === "failed"
        ? m["web.aiStep.checkFailed"]()
        : missing === "key"
          ? m["web.aiStep.keyRequired"]()
          : null;

  return (
    <SignInFrame person={personOf(person)}>
      <section
        className={
          server
            ? "signin-card langstep-card aistep-card aistep-card--server"
            : "signin-card langstep-card aistep-card"
        }
        aria-labelledby={`${ids}-title`}
      >
        <header className="langstep-head">
          <div className="langstep-bars" aria-hidden="true">
            {BARS.map((bar) => (
              <span
                key={bar}
                className={
                  bar < AI_STEP.step - 1
                    ? "langstep-bar langstep-bar--done"
                    : bar === AI_STEP.step - 1
                      ? "langstep-bar langstep-bar--now"
                      : "langstep-bar"
                }
              />
            ))}
          </div>
          <span className="langstep-context">
            {m["web.aiStep.progress"]({ step: AI_STEP.step, total: AI_STEP.total })}
          </span>
          <h1 className="langstep-title" id={`${ids}-title`} ref={title} tabIndex={-1}>
            {m["web.aiStep.title"]()}
          </h1>
          <p className="langstep-lead">{m["web.aiStep.lead"]()}</p>
        </header>

        <form className="aistep-form" noValidate onSubmit={submit}>
          <fieldset className="aistep-providers">
            <legend className="ko-visually-hidden">{m["web.aiStep.providers"]()}</legend>
            {AI_PROVIDERS.map((id) => {
              const note = providerNote(id, m);
              const on = id === provider;
              return (
                <label
                  key={id}
                  className={on ? "aistep-provider aistep-provider--on" : "aistep-provider"}
                >
                  {/* A native radio group: one stop, the arrow keys move along it, the browser announces "n of 6". */}
                  <input
                    type="radio"
                    name={`${ids}-provider`}
                    className="ko-visually-hidden"
                    value={id}
                    checked={on}
                    disabled={(checking || saved !== null) && !on}
                    onChange={() => pick(id)}
                  />
                  <span className="aistep-provider-name">{providerName(id, m)}</span>
                  {/* Empty when there is no note: its gap keeps the name where the board puts it. */}
                  <span className="aistep-provider-note">{note}</span>
                </label>
              );
            })}
          </fieldset>

          {server ? (
            <div className="aistep-server">
              <div className="langstep-field">
                <label className="langstep-label" htmlFor={`${ids}-url`}>
                  {m["web.aiStep.serverUrlLabel"]()}
                </label>
                <input
                  ref={urlInput}
                  id={`${ids}-url`}
                  className="orgstep-input"
                  type="url"
                  value={baseUrl}
                  placeholder={URL_PLACEHOLDER}
                  autoComplete="off"
                  spellCheck={false}
                  readOnly={saved !== null}
                  aria-invalid={missing === "server" && baseUrl.trim() === "" ? "true" : undefined}
                  aria-describedby={serverHelpId}
                  onChange={(event) => setBaseUrl(event.target.value)}
                />
              </div>
              <div className="langstep-field">
                <label className="langstep-label" htmlFor={`${ids}-model`}>
                  {m["web.aiStep.serverModelLabel"]()}
                </label>
                <input
                  ref={modelInput}
                  id={`${ids}-model`}
                  className="orgstep-input"
                  value={model}
                  autoComplete="off"
                  spellCheck={false}
                  readOnly={saved !== null}
                  aria-invalid={missing === "server" && model.trim() === "" ? "true" : undefined}
                  aria-describedby={serverHelpId}
                  onChange={(event) => setModel(event.target.value)}
                />
              </div>
              <span
                id={serverHelpId}
                className={missing === "server" ? "langstep-help aistep-problem" : "langstep-help"}
              >
                {missing === "server"
                  ? m["web.aiStep.serverRequired"]()
                  : `${m["web.aiStep.serverUrlHint"]()} ${m["web.aiStep.serverModelHint"]()}`}
              </span>
            </div>
          ) : null}

          <div className="langstep-field aistep-key">
            <label className="langstep-label" id={`${ids}-key-label`} htmlFor={`${ids}-key`}>
              {server
                ? m["web.aiStep.keyLabelServer"]()
                : m["web.aiStep.keyLabel"]({ provider: name })}
            </label>
            <div
              className={
                keyProblem
                  ? "aistep-keybox aistep-keybox--bad"
                  : saved
                    ? "aistep-keybox aistep-keybox--ok"
                    : "aistep-keybox"
              }
            >
              {saved ? (
                // Text, not an input value: the last four characters stay in view whatever the width.
                <output
                  id={`${ids}-key`}
                  className="aistep-keyvalue"
                  aria-live="off"
                  aria-describedby={`${keyHelpId} ${ids}-key-ends`}
                >
                  <span aria-hidden="true">{MASK}</span>
                  <span className="aistep-hint" data-testid="ai-key-hint">
                    {saved.hint}
                  </span>
                  <span id={`${ids}-key-ends`} className="ko-visually-hidden">
                    {m["web.aiStep.keyEnds"]({ hint: saved.hint })}
                  </span>
                </output>
              ) : (
                <input
                  ref={keyInput}
                  id={`${ids}-key`}
                  type="password"
                  value={apiKey}
                  autoCapitalize="none"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={keyProblem ? "true" : "false"}
                  aria-describedby={keyHelpId}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => {
                    setApiKey(event.target.value);
                    if (phase.kind === "refused" || phase.kind === "failed")
                      setPhase({ kind: "idle" });
                    if (missing === "key") setMissing(null);
                  }}
                />
              )}
              {saved ? (
                <span className="aistep-verified">
                  {narrow ? null : <span className="aistep-model">{saved.model}</span>}
                  <Icon name="check_circle" size={18} className="aistep-verified-icon" />
                  {m["web.aiStep.verifiedBadge"]()}
                </span>
              ) : null}
            </div>
            <div id={keyHelpId} aria-live="polite" className="aistep-keyhelp">
              {keyMessage ? (
                <span className="aistep-problem">{keyMessage}</span>
              ) : saved ? (
                <span className="langstep-help">
                  {m["web.aiStep.verifiedHelp"]()}
                  {narrow ? <span className="aistep-model-help"> {saved.model}</span> : null}
                </span>
              ) : (
                <span className="langstep-help">
                  {server
                    ? m["web.aiStep.keyHintServer"]()
                    : m["web.aiStep.keyHint"]({ provider: name })}
                </span>
              )}
            </div>
            <span className="ko-visually-hidden" role="status">
              {saved
                ? m["web.aiStep.announceVerified"]({ provider: name, model: saved.model })
                : checking
                  ? m["web.aiStep.verifying"]()
                  : ""}
            </span>
          </div>

          <p className="aistep-lock">
            <Icon name="lock" size={16} />
            <span>{m["web.aiStep.lock"]()}</span>
          </p>

          <div className="orgstep-actions aistep-actions">
            {saved ? (
              <button
                ref={finishButton}
                type="button"
                className="langstep-primary"
                onClick={() => onFinish(saved)}
              >
                {m["web.aiStep.finish"]()}
                <Icon name="arrow_forward" directional size={18} />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="aistep-later"
                  onClick={onLater}
                  disabled={checking}
                >
                  {m["web.aiStep.later"]()}
                </button>
                <button
                  type="submit"
                  className="langstep-primary"
                  aria-disabled={checking ? "true" : undefined}
                >
                  {checking ? m["web.aiStep.verifying"]() : m["web.aiStep.verify"]()}
                  <Icon
                    name={checking ? "progress_activity" : "arrow_forward"}
                    className={checking ? "signin-spin" : undefined}
                    directional={!checking}
                    size={18}
                  />
                </button>
              </>
            )}
          </div>
          {saved ? null : <p className="aistep-laternote">{m["web.aiStep.laterNote"]()}</p>}
        </form>
      </section>
    </SignInFrame>
  );
}
