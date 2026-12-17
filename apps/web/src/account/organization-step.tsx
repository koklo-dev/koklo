import type { SlugCheck } from "@koklo/contract";
import { interfaceLanguage, isValidSlug, LOCALES, slugFromName, slugFromTyping } from "@koklo/kit";
import { Icon } from "@koklo/ui";
import { ORPCError } from "@orpc/client";
import { type ChangeEvent, type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useMessages } from "../lib/i18n.tsx";
import { isLogoType, type PreparedLogo, prepareLogo } from "../lib/logo.ts";
import { nativeName } from "./language-step.tsx";
import { OrganizationMark } from "./organization-mark.tsx";
import "./language-step.css";
import "./organization-step.css";
import { SignInFrame } from "./sign-in-screen.tsx";
import { type PersonView, personOf, useFocusOnMount } from "./welcome-screen.tsx";

/**
 * The organization step of the onboarding (KO-103, FinMiseEnRouteOrganisation and FinMiseEnRouteAdresse): its name, its
 * logo (optional), its address, suggested from the name and checked while she types, and the language of its projects.
 */

/** The step the owner is on in the onboarding. */
export const ORGANIZATION_STEP = { step: 3, total: 4 } as const;

/** The host the address is shown under, when the screen does not know its own. */
export const DEFAULT_HOST = "koklo.app";

const BARS = [0, 1, 2, 3] as const;

/** How long the address waits after the last key before it is checked. */
const CHECK_DELAY_MS = 300;

/** What the person has filled in: kept when she goes back to the previous step and returns. */
export interface OrganizationDraft {
  readonly name: string;
  readonly slug: string;
  /** She typed the address herself: it stops following the name. */
  readonly slugTouched: boolean;
  /** The language of the projects, a code of the interface languages. */
  readonly language: string;
  readonly logo: PreparedLogo | null;
}

/** What the step asks for: the arguments of `team.createOrganization`. */
export interface OrganizationValues {
  readonly name: string;
  readonly slug: string;
  /** Left out when it is the owner's own language: the API takes hers. */
  readonly defaultLocale?: string;
  readonly logo?: string;
  readonly logoColor?: string;
}

/** What is known of the typed address. */
type AddressState =
  | { readonly kind: "idle" }
  | { readonly kind: "checking" }
  | { readonly kind: "free" }
  | { readonly kind: "taken"; readonly slug: string; readonly suggestion: string | null }
  | { readonly kind: "invalid" }
  /** The check could not run: she can go on, the creation checks again. */
  | { readonly kind: "unchecked" };

const isSlugTaken = (error: unknown) =>
  error instanceof ORPCError &&
  (error.data as { key?: string } | undefined)?.key === "kit.error.slugTaken";

export interface OrganizationStepProps {
  readonly person: PersonView;
  /** The owner's language: the projects' language starts there. */
  readonly ownerLocale: string;
  /** Shown before the address; the page's own host. */
  readonly host?: string;
  readonly initial?: OrganizationDraft | undefined;
  readonly checkSlug: (slug: string) => Promise<SlugCheck>;
  /** Creates the organization; a refusal is thrown (an address taken meanwhile is told, any other is "try again"). */
  readonly onCreate: (values: OrganizationValues) => Promise<void>;
  /** Back to the language step, with what she filled in. */
  readonly onBack: (draft: OrganizationDraft) => void;
}

export function OrganizationStep({
  person,
  ownerLocale,
  host = DEFAULT_HOST,
  initial,
  checkSlug,
  onCreate,
  onBack,
}: OrganizationStepProps) {
  const m = useMessages();
  const ids = useId();
  const title = useFocusOnMount<HTMLHeadingElement>();
  const nameInput = useRef<HTMLInputElement>(null);
  const slugInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const logoButton = useRef<HTMLButtonElement>(null);
  const ownerLanguage = interfaceLanguage(ownerLocale) ?? LOCALES[0];

  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(initial?.slugTouched ?? false);
  const [language, setLanguage] = useState<string>(initial?.language ?? ownerLanguage);
  const [logo, setLogo] = useState<PreparedLogo | null>(initial?.logo ?? null);
  const [logoProblem, setLogoProblem] = useState<string>();
  const [logoNote, setLogoNote] = useState<string>();
  const [address, setAddress] = useState<AddressState>({ kind: "idle" });
  /** Errors on a field show once she has left it or tried to continue, not while she is still typing. */
  const [attempted, setAttempted] = useState(false);
  const [addressLeft, setAddressLeft] = useState(false);
  const [nameProblem, setNameProblem] = useState(false);
  const [creating, setCreating] = useState(false);
  /** Continue was pressed while the address was being checked: it goes on when the answer comes. */
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);

  const draft = (): OrganizationDraft => ({ name, slug, slugTouched, language, logo });

  /** Checks the address, once she has stopped typing; an older answer never replaces a newer question. */
  const [recheck, setRecheck] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the check runs for the address and for "recheck", not for the function's identity
  useEffect(() => {
    if (slug === "") {
      setAddress({ kind: "idle" });
      return;
    }
    if (!isValidSlug(slug)) {
      setAddress({ kind: "invalid" });
      return;
    }
    // The flag of another address is stale: it never stays once the address differs from the flagged one.
    setAddress((current) =>
      current.kind === "taken" && current.slug === slug ? current : { kind: "checking" },
    );
    let current = true;
    const timer = window.setTimeout(
      () => {
        checkSlug(slug).then(
          (result) => {
            if (!current) return;
            setAddress(
              result.status === "free"
                ? { kind: "free" }
                : result.status === "taken"
                  ? { kind: "taken", slug, suggestion: result.suggestion }
                  : { kind: "invalid" },
            );
          },
          () => {
            if (current) setAddress({ kind: "unchecked" });
          },
        );
      },
      recheck > 0 ? 0 : CHECK_DELAY_MS,
    );
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [slug, recheck]);

  const changeName = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setName(value);
    if (value.trim() !== "") setNameProblem(false);
    if (!slugTouched) setSlug(slugFromName(value));
  };

  const changeSlug = (event: ChangeEvent<HTMLInputElement>) => {
    const value = slugFromTyping(event.target.value);
    setSlug(value);
    // Emptied: it follows the name again.
    setSlugTouched(value !== "");
    if (value === "") setSlug(slugFromName(name));
  };

  const takeSuggestion = (suggestion: string) => {
    setSlug(suggestion);
    setSlugTouched(true);
    setAddress({ kind: "checking" });
    slugInput.current?.focus();
  };

  const pickLogo = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setLogoProblem(undefined);
    setLogoNote(undefined);
    if (!isLogoType(file.type)) {
      setLogoProblem(m["web.orgStep.logoWrongType"]());
      return;
    }
    try {
      setLogo(await prepareLogo(file));
      setLogoNote(m["web.orgStep.logoSet"]());
    } catch {
      // A picture the browser cannot read is refused like one that is too heavy: nothing is thrown at the screen.
      setLogoProblem(m["web.orgStep.logoRefused"]());
    }
  };

  const removeLogo = () => {
    setLogo(null);
    setLogoProblem(undefined);
    setLogoNote(m["web.orgStep.logoRemoved"]());
    logoButton.current?.focus();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creating) return;
    setAttempted(true);
    setFailed(false);
    if (name.trim() === "") {
      setNameProblem(true);
      nameInput.current?.focus();
      return;
    }
    if (address.kind === "checking") {
      // The check of this very address has not answered: the creation waits for it (see the effect below).
      setWaiting(true);
      setCreating(true);
      return;
    }
    if (address.kind === "invalid" || address.kind === "idle" || address.kind === "taken") {
      slugInput.current?.focus();
      return;
    }
    await create();
  };

  /** Creates the organization with what is on the screen; the address has been checked (or the check is unreachable). */
  const create = async () => {
    setCreating(true);
    try {
      await onCreate({
        name: name.trim(),
        slug,
        ...(language === ownerLanguage ? {} : { defaultLocale: language }),
        ...(logo
          ? { logo: logo.logo, ...(logo.logoColor ? { logoColor: logo.logoColor } : {}) }
          : {}),
      });
    } catch (error) {
      setCreating(false);
      if (isSlugTaken(error)) {
        // Taken between the check and the creation: asked again, so the suggestion shows.
        setAddress({ kind: "checking" });
        setRecheck((count) => count + 1);
        slugInput.current?.focus();
      } else {
        setFailed(true);
      }
      return;
    }
    // The screen goes on to the next step: it leaves this one, nothing more to do here.
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: it runs when the check answers, with what is on the screen then
  useEffect(() => {
    if (!waiting || address.kind === "checking") return;
    setWaiting(false);
    if (address.kind === "free" || address.kind === "unchecked") {
      void create();
      return;
    }
    setCreating(false);
    slugInput.current?.focus();
  }, [waiting, address]);

  const showAddressProblem = address.kind === "invalid" && (attempted || addressLeft);
  const taken = address.kind === "taken";
  const addressHelpId = `${ids}-address-help`;
  const nameProblemId = `${ids}-name-problem`;
  const brokenAddress = taken || showAddressProblem;

  const languages = LOCALES.map((code) => ({ code, label: nativeName(code) }));
  const selectedLanguage = languages.find((entry) => entry.code === language);

  return (
    <SignInFrame person={personOf(person)}>
      <section className="signin-card langstep-card" aria-labelledby={`${ids}-title`}>
        <header className="langstep-head">
          <div className="langstep-bars" aria-hidden="true">
            {BARS.map((bar) => (
              <span
                key={bar}
                className={
                  bar < ORGANIZATION_STEP.step - 1
                    ? "langstep-bar langstep-bar--done"
                    : bar === ORGANIZATION_STEP.step - 1
                      ? "langstep-bar langstep-bar--now"
                      : "langstep-bar"
                }
              />
            ))}
          </div>
          <span className="langstep-context">
            {m["web.orgStep.progress"]({
              step: ORGANIZATION_STEP.step,
              total: ORGANIZATION_STEP.total,
            })}
          </span>
          <h1 className="langstep-title" id={`${ids}-title`} ref={title} tabIndex={-1}>
            {m["web.orgStep.title"]()}
          </h1>
          <p className="langstep-lead">{m["web.orgStep.lead"]()}</p>
        </header>
        <form className="langstep-form orgstep-form" noValidate onSubmit={submit}>
          <div className="orgstep-logo">
            <OrganizationMark
              name={name}
              logo={logo?.logo}
              logoColor={logo?.logoColor}
              className="orgstep-mark"
            />
            <span className="orgstep-logo-text">
              <span className="orgstep-logo-buttons">
                <button
                  ref={logoButton}
                  type="button"
                  className="orgstep-pill"
                  aria-describedby={`${ids}-logo-hint`}
                  onClick={() => logoInput.current?.click()}
                >
                  {logo ? m["web.orgStep.changeLogo"]() : m["web.orgStep.addLogo"]()}
                </button>
                {logo ? (
                  <button type="button" className="orgstep-pill" onClick={removeLogo}>
                    {m["web.orgStep.removeLogo"]()}
                  </button>
                ) : null}
              </span>
              <span
                className={logoProblem ? "orgstep-logo-hint orgstep-problem" : "orgstep-logo-hint"}
                id={`${ids}-logo-hint`}
              >
                {logoProblem ?? m["web.orgStep.logoHint"]()}
              </span>
              <input
                ref={logoInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="ko-visually-hidden"
                tabIndex={-1}
                aria-hidden="true"
                data-testid="logo-file"
                onChange={(event) => void pickLogo(event)}
              />
            </span>
          </div>

          <div className="langstep-field">
            <label className="langstep-label" htmlFor={`${ids}-name`}>
              {m["web.orgStep.nameLabel"]()}
            </label>
            <input
              ref={nameInput}
              id={`${ids}-name`}
              className="orgstep-input"
              value={name}
              autoComplete="organization"
              aria-invalid={nameProblem ? "true" : undefined}
              aria-describedby={nameProblem ? nameProblemId : undefined}
              onChange={changeName}
            />
            {nameProblem ? (
              <span className="orgstep-problem" id={nameProblemId}>
                <span className="orgstep-problem-message">
                  <Icon name="error" size={16} />
                  <span className="orgstep-problem-text">{m["web.orgStep.nameRequired"]()}</span>
                </span>
              </span>
            ) : null}
          </div>

          <div className="langstep-field">
            <label className="langstep-label" htmlFor={`${ids}-address`}>
              {m["web.orgStep.slugLabel"]()}
            </label>
            <div
              className={
                brokenAddress ? "orgstep-address orgstep-address--taken" : "orgstep-address"
              }
            >
              <span className="orgstep-host" aria-hidden="true">
                {host}/
              </span>
              <input
                ref={slugInput}
                id={`${ids}-address`}
                value={slug}
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={brokenAddress ? "true" : "false"}
                aria-describedby={addressHelpId}
                aria-label={`${m["web.orgStep.slugLabel"]()}, ${host}/`}
                onChange={changeSlug}
                onBlur={() => setAddressLeft(true)}
              />
            </div>
            <div id={addressHelpId} className="orgstep-live" aria-live="polite">
              {taken ? (
                <span className="orgstep-problem">
                  <span className="orgstep-problem-message">
                    <Icon name="error" size={16} />
                    <span className="orgstep-problem-text">{m["web.orgStep.slugTaken"]()}</span>
                  </span>
                  {address.suggestion ? (
                    <button
                      type="button"
                      className="orgstep-suggestion"
                      aria-label={m["web.orgStep.useSlug"]({ slug: address.suggestion })}
                      onClick={() => takeSuggestion(address.suggestion ?? "")}
                    >
                      {address.suggestion}
                    </button>
                  ) : null}
                </span>
              ) : showAddressProblem ? (
                <span className="orgstep-problem">
                  <span className="orgstep-problem-message">
                    <Icon name="error" size={16} />
                    <span className="orgstep-problem-text">{m["web.orgStep.slugInvalid"]()}</span>
                  </span>
                </span>
              ) : (
                <span className="langstep-help">
                  {address.kind === "unchecked"
                    ? m["web.orgStep.slugUnchecked"]()
                    : m["web.orgStep.slugHelp"]()}
                </span>
              )}
              <span className="ko-visually-hidden">
                {address.kind === "free"
                  ? m["web.orgStep.slugFree"]()
                  : address.kind === "checking"
                    ? m["web.orgStep.slugChecking"]()
                    : ""}
              </span>
            </div>
          </div>

          <div className="langstep-field">
            <label className="langstep-label" htmlFor={`${ids}-language`}>
              {m["web.orgStep.languageLabel"]()}
            </label>
            <div className="langstep-select">
              <select
                id={`${ids}-language`}
                value={language}
                aria-describedby={`${ids}-language-help`}
                onChange={(event) => setLanguage(event.target.value)}
              >
                {languages.map((entry) => (
                  <option key={entry.code} value={entry.code} lang={entry.code}>
                    {entry.label}
                  </option>
                ))}
              </select>
              <span className="langstep-control" aria-hidden="true">
                <span className="langstep-control-text">{selectedLanguage?.label}</span>
                <Icon className="langstep-chevron" name="expand_more" size={20} />
              </span>
            </div>
            <span className="langstep-help" id={`${ids}-language-help`}>
              {m["web.orgStep.languageHelp"]()}
            </span>
          </div>

          <p className="ko-visually-hidden" role="status">
            {logoNote}
          </p>
          {failed ? (
            <p className="signin-error langstep-error" role="alert">
              {m["web.orgStep.createFailed"]()}
            </p>
          ) : null}
          <div className="orgstep-actions">
            <button type="button" className="orgstep-back" onClick={() => onBack(draft())}>
              <Icon name="arrow_back" size={18} directional />
              {m["web.orgStep.back"]()}
            </button>
            <button
              type="submit"
              className="langstep-primary"
              aria-disabled={creating ? "true" : undefined}
            >
              {creating ? m["web.orgStep.creating"]() : m["web.orgStep.continue"]()}
              <Icon
                name={creating ? "progress_activity" : "arrow_forward"}
                className={creating ? "signin-spin" : undefined}
                directional={!creating}
                size={18}
              />
            </button>
          </div>
        </form>
      </section>
    </SignInFrame>
  );
}
