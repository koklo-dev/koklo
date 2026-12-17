import type { Role } from "@koklo/contract";
import { daysBetween } from "@koklo/kit/format";
import { avatarToneOf, initialsOf } from "@koklo/shell";
import { Icon, useFormat } from "@koklo/ui";
import { type RefObject, useEffect, useRef } from "react";
import { useMessages } from "../lib/i18n.tsx";
import { ROLE_LABELS } from "../os/top-bar-services.ts";
import { OrganizationMark } from "./organization-mark.tsx";
import { SignInFrame } from "./sign-in-screen.tsx";

/** The name shown to the person: her first name, or the start of her address for a link sign-in (no name entered). */
export function firstNameOf(name: string, email: string): string {
  const shown = name.trim() || (email.split("@")[0] ?? email);
  return shown.split(/\s+/)[0] ?? shown;
}

export interface PersonView {
  readonly name: string;
  readonly email: string;
}

export const personOf = (person: PersonView) => ({
  name: person.name.trim() || person.email,
  initials: initialsOf(person.name.trim() || person.email),
});

/** Puts the focus on an element when the screen opens, so a keyboard or a screen reader starts at its title. */
export function useFocusOnMount<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}

function Who({ person, title, detail }: { person: PersonView; title: string; detail: string }) {
  const heading = useFocusOnMount<HTMLHeadingElement>();
  return (
    <div className="signin-who">
      <span
        className="signin-avatar ko-shell-avatar"
        data-tone={avatarToneOf(personOf(person).name)}
        aria-hidden="true"
      >
        {personOf(person).initials}
      </span>
      <div className="signin-who-text">
        <h1 className="signin-who-title" id="signin-title" ref={heading} tabIndex={-1}>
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

export interface OrganizationChoice {
  readonly id: string;
  readonly name: string;
  /** Its logo and the colour of its mark, as the organization has them (KO-103); none: its initial on the theme's ink. */
  readonly logo?: string | null | undefined;
  readonly logoColor?: string | null | undefined;
  readonly role: Role;
  readonly projectCount: number;
  /** When she last opened it (ISO 8601); null if never. */
  readonly lastOpenedAt: string | null;
}

/** The organizations, the one she opened last first (never opened ones keep the order they come in). */
export function byLastOpened(organizations: readonly OrganizationChoice[]): OrganizationChoice[] {
  const when = (organization: OrganizationChoice) =>
    organization.lastOpenedAt ? Date.parse(organization.lastOpenedAt) : Number.NEGATIVE_INFINITY;
  return [...organizations].sort((a, b) => when(b) - when(a));
}

/** "ouvert hier": the day she last opened the organization, in her language and time zone (ADR 0007). */
function useOpenedWhen() {
  const m = useMessages();
  const format = useFormat();
  return (iso: string, now: Date = new Date()): string => {
    const days = daysBetween(format.calendarDateOf(iso), format.calendarDateOf(now));
    if (days <= 1) {
      const when = new Intl.RelativeTimeFormat(format.locale, { numeric: "auto" }).format(
        -Math.max(days, 0),
        "day",
      );
      return m["web.back.opened"]({ when });
    }
    const sameYear =
      format.calendarDateOf(iso).slice(0, 4) === format.calendarDateOf(now).slice(0, 4);
    const date = format.date(iso, {
      day: "numeric",
      month: "short",
      ...(sameYear ? {} : { year: "numeric" }),
    });
    return m["web.back.openedOn"]({ date });
  };
}

/**
 * FinConnexionRetour: a person who belongs to several organizations picks where to start, the one she opened last
 * first and marked as the current one. Each row is a button.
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
  const openedWhen = useOpenedWhen();
  const waiting = pickingId !== undefined;
  const ordered = byLastOpened(organizations);
  const opening = ordered.find((organization) => organization.id === pickingId);
  return (
    <SignInFrame person={personOf(person)}>
      <section className="signin-card" aria-labelledby="signin-title">
        <Who
          person={person}
          title={m["web.back.title"]({ firstName: firstNameOf(person.name, person.email) })}
          detail={m["web.back.subtitle"]()}
        />
        <ul className="signin-orgs" aria-label={m["web.back.listLabel"]()} aria-busy={waiting}>
          {ordered.map((organization, index) => {
            const detail = m["web.back.detail"]({
              role: m[ROLE_LABELS[organization.role]](),
              count: organization.projectCount,
            });
            const current = index === 0 && organization.lastOpenedAt !== null;
            return (
              <li key={organization.id}>
                <button
                  type="button"
                  className={current ? "signin-org signin-org--current" : "signin-org"}
                  aria-disabled={waiting ? "true" : undefined}
                  aria-current={current ? "true" : undefined}
                  onClick={() => {
                    if (!waiting) onPick(organization.id);
                  }}
                >
                  <OrganizationMark
                    name={organization.name}
                    logo={organization.logo}
                    logoColor={organization.logoColor}
                    className="signin-org-logo"
                  />
                  <span className="signin-org-text">
                    <span className="signin-org-name">{organization.name}</span>
                    <span className="signin-org-detail">
                      {organization.lastOpenedAt
                        ? m["web.back.detailOpened"]({
                            detail,
                            opened: openedWhen(organization.lastOpenedAt),
                          })
                        : detail}
                    </span>
                  </span>
                  <Icon
                    className={
                      organization.id === pickingId
                        ? "signin-org-chevron signin-org-chevron--busy"
                        : "signin-org-chevron"
                    }
                    name={organization.id === pickingId ? "progress_activity" : "chevron_right"}
                    directional={organization.id !== pickingId}
                  />
                </button>
              </li>
            );
          })}
        </ul>
        <p className="signin-opening" role="status">
          {opening ? m["web.back.opening"]({ name: opening.name }) : null}
        </p>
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
