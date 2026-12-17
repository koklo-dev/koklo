import type { Role } from "@koklo/contract";
import { Icon } from "@koklo/ui";
import { useMessages } from "../lib/i18n.tsx";
import { ROLE_LABELS } from "../os/top-bar-services.ts";
import { SignInFrame } from "./sign-in-screen.tsx";

/** The first letters of a name, for the avatar: "Awa Diallo" gives "AD", "awa" gives "A". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : [words[0]];
  return letters
    .map((word) => (word ? Array.from(word)[0] : ""))
    .join("")
    .toLocaleUpperCase();
}

/** The name shown to the person: her first name, or the start of her address for a link sign-in (no name entered). */
export function firstNameOf(name: string, email: string): string {
  const shown = name.trim() || (email.split("@")[0] ?? email);
  return shown.split(/\s+/)[0] ?? shown;
}

export interface PersonView {
  readonly name: string;
  readonly email: string;
}

const personOf = (person: PersonView) => ({
  name: person.name.trim() || person.email,
  initials: initialsOf(person.name.trim() || person.email),
});

function Who({ person, title, detail }: { person: PersonView; title: string; detail: string }) {
  return (
    <div className="signin-who">
      <span className="signin-avatar" aria-hidden="true">
        {personOf(person).initials}
      </span>
      <div className="signin-who-text">
        <h1 className="signin-who-title" id="signin-title">
          {title}
        </h1>
        <span className="signin-who-detail">{detail}</span>
      </div>
    </div>
  );
}

/**
 * FinConnexionBienvenue: the first sign-in. The account is made; what is left is announced (language and time,
 * the organization, an AI key), each step on its own screen (KO-110, KO-103, KO-104).
 */
export function WelcomeView({
  person,
  onStart,
}: {
  person: PersonView;
  /** The next step. */
  onStart: () => void;
}) {
  const m = useMessages();
  const steps = [
    {
      key: "account",
      label: m["web.welcome.stepAccount"](),
      detail: m["web.welcome.stepAccountDetail"](),
      state: m["web.welcome.done"](),
    },
    {
      key: "language",
      label: m["web.welcome.stepLanguage"](),
      detail: m["web.welcome.stepLanguageDetail"](),
      state: m["web.welcome.stepNumber"]({ number: 2 }),
    },
    {
      key: "organization",
      label: m["web.welcome.stepOrganization"](),
      detail: m["web.welcome.stepOrganizationDetail"](),
      state: m["web.welcome.stepNumber"]({ number: 3 }),
    },
    {
      key: "ai",
      label: m["web.welcome.stepAi"](),
      detail: m["web.welcome.stepAiDetail"](),
      state: m["web.welcome.stepNumber"]({ number: 4 }),
    },
  ];
  return (
    <SignInFrame person={personOf(person)}>
      <section className="signin-card" aria-labelledby="signin-title">
        <Who
          person={person}
          title={m["web.welcome.title"]({ firstName: firstNameOf(person.name, person.email) })}
          detail={m["web.welcome.created"]({ email: person.email })}
        />
        <p className="signin-intro">{m["web.welcome.intro"]()}</p>
        <ol className="signin-steps">
          {steps.map((step, index) => (
            <li
              key={step.key}
              className={index === 0 ? "signin-step signin-step--done" : "signin-step"}
            >
              <Icon
                className="signin-step-icon"
                size={22}
                name={index === 0 ? "check_circle" : "radio_button_unchecked"}
              />
              <span className="signin-step-text">
                <span className="signin-step-label">{step.label}</span>
                <span className="signin-step-detail">{step.detail}</span>
              </span>
              <span className="signin-step-state">{step.state}</span>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="signin-primary signin-primary--compact signin-start"
          onClick={onStart}
        >
          {m["web.welcome.start"]()}
          <Icon name="arrow_forward" directional />
        </button>
      </section>
    </SignInFrame>
  );
}

/** The organization logos' colours, in the order of the list: the board's two, then three more. */
const LOGO_COLORS = ["#16141f", "#0e7490", "#db2777", "#7c3aed", "#b45309"] as const;

export interface OrganizationChoice {
  readonly id: string;
  readonly name: string;
  readonly role: Role;
  readonly projectCount: number;
}

/**
 * FinConnexionRetour: a person who belongs to several organizations picks where to start. Each row is a button.
 */
export function ChooseOrganizationView({
  person,
  organizations,
  pickingId,
  error,
  onPick,
  onOtherAddress,
}: {
  person: PersonView;
  organizations: readonly OrganizationChoice[];
  /** The organization being set as active: the buttons wait. */
  pickingId?: string | undefined;
  error?: string | undefined;
  onPick: (organizationId: string) => void;
  onOtherAddress: () => void;
}) {
  const m = useMessages();
  const waiting = pickingId !== undefined;
  return (
    <SignInFrame person={personOf(person)}>
      <section className="signin-card" aria-labelledby="signin-title">
        <Who
          person={person}
          title={m["web.back.title"]({ firstName: firstNameOf(person.name, person.email) })}
          detail={m["web.back.subtitle"]()}
        />
        <ul className="signin-orgs" aria-label={m["web.back.listLabel"]()}>
          {organizations.map((organization, index) => (
            <li key={organization.id}>
              <button
                type="button"
                className={index === 0 ? "signin-org signin-org--current" : "signin-org"}
                aria-disabled={waiting ? "true" : undefined}
                onClick={() => {
                  if (!waiting) onPick(organization.id);
                }}
              >
                <span
                  className="signin-org-logo"
                  aria-hidden="true"
                  style={{ background: LOGO_COLORS[index % LOGO_COLORS.length] }}
                >
                  {Array.from(organization.name.trim())[0]?.toLocaleUpperCase()}
                </span>
                <span className="signin-org-text">
                  <span className="signin-org-name">{organization.name}</span>
                  <span className="signin-org-detail">
                    {m["web.back.detail"]({
                      role: m[ROLE_LABELS[organization.role]](),
                      count: organization.projectCount,
                    })}
                  </span>
                </span>
                <Icon className="signin-org-chevron" name="chevron_right" directional />
              </button>
            </li>
          ))}
        </ul>
        {error ? (
          <p className="signin-error signin-error--org" role="alert">
            {error}
          </p>
        ) : null}
        <p className="signin-more signin-more--org">
          {m["web.back.notYou"]()}{" "}
          <button
            type="button"
            className="signin-quiet signin-quiet--strong"
            onClick={onOtherAddress}
          >
            {m["web.back.otherAddress"]()}
          </button>
        </p>
      </section>
    </SignInFrame>
  );
}
