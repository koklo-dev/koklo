import { FormatProvider } from "@koklo/ui";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";
import { ChooseOrganizationView, firstNameOf, WelcomeView } from "./welcome-screen.tsx";

/** The welcome and the organization pick (KO-102), with the French texts of the boards. */

afterEach(cleanup);

const AWA = { name: "Awa Diallo", email: "awa@atelier-lumiere.fr" };
const DAY = 24 * 3_600_000;
const ORGANIZATIONS = [
  { id: "nord", name: "Studio Nord", role: "dev", projectCount: 1, lastOpenedAt: null },
  {
    id: "lumiere",
    name: "Atelier Lumière",
    role: "owner",
    projectCount: 3,
    lastOpenedAt: new Date(Date.now() - DAY).toISOString(),
  },
] as const;

const reader = (locale: string, ui: React.ReactNode) => (
  <LocaleProvider locale={locale}>
    <FormatProvider locale={locale} timeZone="Europe/Paris">
      {ui}
    </FormatProvider>
  </LocaleProvider>
);
const inFrench = (ui: React.ReactNode) => render(reader("fr", ui));

describe("FinConnexionBienvenue", () => {
  it("says the account is made and announces the three steps left", () => {
    const onStart = vi.fn();
    inFrench(<WelcomeView person={AWA} onStart={onStart} />);
    expect(screen.getByRole("heading", { name: "Bienvenue, Awa" })).toBeTruthy();
    expect(screen.getByText("Compte créé avec awa@atelier-lumiere.fr")).toBeTruthy();
    const steps = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      "check_circleVotre compteAvec votre e-mail, sans mot de passe à retenirfait",
      "radio_button_uncheckedLangue et heureProposées d’après votre navigateurétape 2",
      "radio_button_uncheckedVotre organisationLe nom de l’agence, son logo, la langue des projetsétape 3",
      "radio_button_uncheckedUne clé d’IA pour KokloOu plus tard, depuis Réglagesétape 4",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Commencer la mise en route" }));
    expect(onStart).toHaveBeenCalledOnce();
  });

  it("is in English for an English browser", () => {
    render(
      <LocaleProvider locale="en">
        <WelcomeView person={AWA} onStart={() => undefined} />
      </LocaleProvider>,
    );
    expect(screen.getByRole("heading", { name: "Welcome, Awa" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start setting up" })).toBeTruthy();
  });

  it("names a person who signed in by link from the start of her address", () => {
    inFrench(
      <WelcomeView
        person={{ name: "", email: "awa@atelier-lumiere.fr" }}
        onStart={() => undefined}
      />,
    );
    expect(screen.getByRole("heading", { name: "Bienvenue, awa" })).toBeTruthy();
    expect(firstNameOf("", "lea@x.fr")).toBe("lea");
  });

  it("puts the focus on the title when it opens", () => {
    inFrench(<WelcomeView person={AWA} onStart={() => undefined} />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Bienvenue, Awa" }));
  });

  it("has no accessibility violation", async () => {
    const { container } = inFrench(<WelcomeView person={AWA} onStart={() => undefined} />);
    const result = await act(() =>
      axe.run(container, { rules: { "color-contrast": { enabled: false } } }),
    );
    expect(result.violations).toEqual([]);
  });
});

describe("FinConnexionRetour", () => {
  it("lists the organizations with the role and the projects, and picks the one clicked", () => {
    const onPick = vi.fn();
    inFrench(
      <ChooseOrganizationView
        person={AWA}
        organizations={ORGANIZATIONS}
        onPick={onPick}
        onOtherAddress={() => undefined}
      />,
    );
    expect(screen.getByRole("heading", { name: "Bon retour, Awa" })).toBeTruthy();
    expect(screen.getByText("Choisissez où reprendre.")).toBeTruthy();
    const rows = within(screen.getByRole("list", { name: "Vos organisations" })).getAllByRole(
      "button",
    );
    // The one she opened last comes first and is the current one; the text says when, in her language.
    expect(rows.map((row) => row.textContent)).toEqual([
      "AAtelier LumièrePropriétaire · 3 projets · ouvert hierchevron_right",
      "SStudio NordDéveloppeur·euse · 1 projetchevron_right",
    ]);
    expect(rows.map((row) => row.getAttribute("aria-current"))).toEqual(["true", null]);
    fireEvent.click(rows[1] as HTMLElement);
    expect(onPick).toHaveBeenCalledWith("nord");
  });

  it("puts the focus on the title when it opens, and marks none current if she opened none", () => {
    inFrench(
      <ChooseOrganizationView
        person={AWA}
        organizations={ORGANIZATIONS.map((organization) => ({
          ...organization,
          lastOpenedAt: null,
        }))}
        onPick={() => undefined}
        onOtherAddress={() => undefined}
      />,
    );
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Bon retour, Awa" }));
    expect(
      screen.getAllByRole("button").filter((button) => button.getAttribute("aria-current")),
    ).toEqual([]);
  });

  it("says today, a date or the year, in her language and time zone", () => {
    const at = (days: number) => ({
      ...ORGANIZATIONS[0],
      lastOpenedAt: new Date(Date.now() - days * DAY).toISOString(),
    });
    render(
      reader(
        "en",
        <ChooseOrganizationView
          person={AWA}
          organizations={[at(0), { ...at(40), id: "old", name: "Old" }]}
          onPick={() => undefined}
          onOtherAddress={() => undefined}
        />,
      ),
    );
    const rows = within(screen.getByRole("list", { name: "Your organizations" }))
      .getAllByRole("button")
      .map((row) => row.textContent ?? "");
    expect(rows[0]).toContain("opened today");
    expect(rows[1]).toMatch(/opened on \w{3} \d{1,2}/);
  });

  it("waits while a pick is being saved, and says when it failed", () => {
    const onPick = vi.fn();
    const { rerender } = inFrench(
      <ChooseOrganizationView
        person={AWA}
        organizations={ORGANIZATIONS}
        pickingId="nord"
        onPick={onPick}
        onOtherAddress={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Atelier Lumière/ }));
    expect(onPick).not.toHaveBeenCalled();
    // A visible, announced busy state: the row being opened and a status line.
    expect(screen.getByRole("status").textContent).toBe("Ouverture de Studio Nord…");
    rerender(
      reader(
        "fr",
        <ChooseOrganizationView
          person={AWA}
          organizations={ORGANIZATIONS}
          error="Impossible d’ouvrir cette organisation. Réessayez."
          onPick={onPick}
          onOtherAddress={() => undefined}
        />,
      ),
    );
    expect(screen.getByRole("alert").textContent).toContain("Impossible d’ouvrir");
  });

  it("offers another address, and has no accessibility violation", async () => {
    const other = vi.fn();
    const { container } = inFrench(
      <ChooseOrganizationView
        person={AWA}
        organizations={ORGANIZATIONS}
        onPick={() => undefined}
        onOtherAddress={other}
      />,
    );
    const result = await act(() =>
      axe.run(container, { rules: { "color-contrast": { enabled: false } } }),
    );
    expect(result.violations).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Utiliser une autre adresse" }));
    expect(other).toHaveBeenCalledOnce();
  });
});
