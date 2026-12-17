import { Icon } from "@koklo/ui";
import { useId } from "react";
import { useMessages } from "../lib/i18n.tsx";
import "./language-step.css";
import "./ai-key-step.css";
import { OrganizationMark } from "./organization-mark.tsx";
import { SignInFrame } from "./sign-in-screen.tsx";
import { type PersonView, personOf, useFocusOnMount } from "./welcome-screen.tsx";

/** What the onboarding set up, as the ready screen lists it. */
export interface ReadyRecap {
  readonly email: string;
  /** "Français · Paris": her language and the city of her time zone. */
  readonly languageAndTime: string;
  /** "koklo.app/atelier-lumiere". */
  readonly address: string;
  /** The provider whose key was saved. */
  readonly ai: string;
}

/**
 * FinMiseEnRoutePrete: the organization is ready (KO-104). It comes after a saved key; without one ("Plus tard") the
 * desktop opens straight away. The button opens the desktop.
 */
export function ReadyStep({
  person,
  organization,
  recap,
  onOpen,
}: {
  person: PersonView;
  organization: { name: string; logo: string | null; logoColor: string | null };
  recap: ReadyRecap;
  onOpen: () => void;
}) {
  const m = useMessages();
  const ids = useId();
  const title = useFocusOnMount<HTMLHeadingElement>();
  const rows = [
    { key: "account", label: m["web.ready.account"](), value: recap.email },
    { key: "language", label: m["web.ready.language"](), value: recap.languageAndTime },
    { key: "organization", label: m["web.ready.organization"](), value: recap.address },
    { key: "ai", label: m["web.ready.ai"](), value: recap.ai },
  ];
  return (
    <SignInFrame person={personOf(person)}>
      <section className="signin-card ready-card" aria-labelledby={`${ids}-title`}>
        <OrganizationMark
          name={organization.name}
          logo={organization.logo}
          logoColor={organization.logoColor}
          className="ready-mark"
        />
        <h1 className="ready-title" id={`${ids}-title`} ref={title} tabIndex={-1}>
          {m["web.ready.title"]({ organization: organization.name })}
        </h1>
        <p className="ready-lead">{m["web.ready.lead"]()}</p>
        <ul className="ready-recap" aria-label={m["web.ready.recap"]()}>
          {rows.map((row) => (
            <li key={row.key} className="ready-row">
              <Icon name="check_circle" size={20} className="ready-row-icon" />
              <span className="ready-row-label">{row.label}</span>
              <span className="ready-row-value">{row.value}</span>
            </li>
          ))}
        </ul>
        <button type="button" className="ready-open" onClick={onOpen}>
          {m["web.ready.open"]()}
        </button>
      </section>
    </SignInFrame>
  );
}
