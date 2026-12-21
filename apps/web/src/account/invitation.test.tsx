import { FormatProvider } from "@koklo/ui";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";
import {
  ArrivalView,
  ClosedInvitationView,
  ExpiredInvitationView,
  type InvitationFacts,
  InvitationView,
  WrongAccountView,
} from "./invitation-screen.tsx";

/** The invitation page (KO-303), with the French texts of the boards. */

afterEach(cleanup);

const LEA = { name: "Léa Martin", email: "lea@atelier-lumiere.fr" };
const FACTS: InvitationFacts = {
  state: "pending",
  email: LEA.email,
  role: "designer",
  organization: { name: "Atelier Lumière", logo: null, logoColor: null },
  inviter: "Awa Diallo",
  expiresAt: "2026-02-09T09:14:00Z",
  project: null,
};
const nothing = () => undefined;

const inFrench = (ui: React.ReactNode) =>
  render(
    <LocaleProvider locale="fr">
      <FormatProvider locale="fr" timeZone="Europe/Paris">
        {ui}
      </FormatProvider>
    </LocaleProvider>,
  );

const open = (overrides: Partial<React.ComponentProps<typeof InvitationView>> = {}) =>
  inFrench(
    <InvitationView
      invitation={FACTS}
      email={LEA.email}
      signedIn={false}
      methods={{ github: true, magicLink: true }}
      busy="idle"
      onJoin={nothing}
      onGithub={nothing}
      onDecline={nothing}
      {...overrides}
    />,
  );

describe("FinInvitationAccepter", () => {
  it("names the team, the role and the invited address, and offers the link and GitHub", () => {
    const onJoin = vi.fn();
    const onGithub = vi.fn();
    open({ onJoin, onGithub });
    expect(
      screen.getByRole("heading", { level: 1, name: "Rejoindre Atelier Lumière" }),
    ).toBeTruthy();
    expect(screen.getByText(/Awa Diallo vous invite comme/)).toBeTruthy();
    expect(screen.getAllByText(new RegExp(LEA.email)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Rejoindre Atelier Lumière" }));
    expect(onJoin).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: /GitHub/ }));
    expect(onGithub).toHaveBeenCalledOnce();
  });

  it("puts the keyboard on the title", () => {
    open();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });

  it("offers no GitHub when the server has none", () => {
    open({ methods: { github: false, magicLink: true } });
    expect(screen.queryByRole("button", { name: /GitHub/ })).toBeNull();
  });

  it("says what went wrong in an alert", () => {
    open({ error: "Un souci" });
    expect(screen.getByRole("alert").textContent).toBe("Un souci");
  });

  it("has no accessibility violation", async () => {
    const { container } = open();
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
  });
});

describe("FinInvitationExpiree", () => {
  it("lets the person ask for a new invitation, once", () => {
    const onAsk = vi.fn();
    inFrench(<ExpiredInvitationView invitation={FACTS} state="idle" onAsk={onAsk} />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Cette invitation a expiré" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Demander un nouveau lien à Awa" }));
    expect(onAsk).toHaveBeenCalledOnce();
  });

  it("confirms the request without saying who received it beyond the team", () => {
    inFrench(<ExpiredInvitationView invitation={FACTS} state="asked" onAsk={nothing} />);
    expect(screen.getByText(/Demande envoyée/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Demander un nouveau lien/ })).toBeNull();
  });
});

describe("closed and wrong-account states", () => {
  it.each(["canceled", "accepted", "unavailable"] as const)("says %s in one sentence", (state) => {
    const onOpen = vi.fn();
    inFrench(<ClosedInvitationView state={state} onOpen={onOpen} />);
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button").at(-1) as HTMLElement);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("names both addresses when she is signed in with another one", () => {
    inFrench(
      <WrongAccountView
        invited={LEA.email}
        current="awa@atelier-lumiere.fr"
        person={{ name: "Awa Diallo", email: "awa@atelier-lumiere.fr" }}
        switching={false}
        onSwitch={nothing}
        onOpen={nothing}
      />,
    );
    expect(document.body.textContent).toContain(LEA.email);
    expect(document.body.textContent).toContain("awa@atelier-lumiere.fr");
  });
});

describe("FinInvitationArrivee", () => {
  it("says she is part of the team and opens the desktop", () => {
    const onOpen = vi.fn();
    inFrench(
      <ArrivalView
        person={LEA}
        organization="Atelier Lumière"
        memberRole="designer"
        languageAndTime="Français · Paris"
        signedInWith="email"
        onOpen={onOpen}
      />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Bienvenue, Léa");
    expect(document.body.textContent).toContain("Vous faites partie de l’équipe Atelier Lumière.");
    expect(document.body.textContent).toContain("Français · Paris");
    fireEvent.click(screen.getByRole("button", { name: /bureau/i }));
    expect(onOpen).toHaveBeenCalledOnce();
  });
});
