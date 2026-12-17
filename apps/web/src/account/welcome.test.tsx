import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";
import { ChooseOrganizationView, firstNameOf, initialsOf, WelcomeView } from "./welcome-screen.tsx";

/** The welcome and the organization pick (KO-102), with the French texts of the boards. */

afterEach(cleanup);

const AWA = { name: "Awa Diallo", email: "awa@atelier-lumiere.fr" };
const ORGANIZATIONS = [
  { id: "lumiere", name: "Atelier Lumière", role: "owner", projectCount: 3 },
  { id: "nord", name: "Studio Nord", role: "dev", projectCount: 1 },
] as const;

const inFrench = (ui: React.ReactNode) => render(<LocaleProvider locale="fr">{ui}</LocaleProvider>);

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
    expect(initialsOf("")).toBe("");
    expect(firstNameOf("", "lea@x.fr")).toBe("lea");
    expect(initialsOf("Awa Diallo")).toBe("AD");
    expect(initialsOf("awa")).toBe("A");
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
    expect(rows.map((row) => row.textContent)).toEqual([
      "AAtelier LumièrePropriétaire · 3 projetschevron_right",
      "SStudio NordDéveloppeur · 1 projetchevron_right",
    ]);
    fireEvent.click(rows[1] as HTMLElement);
    expect(onPick).toHaveBeenCalledWith("nord");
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
    rerender(
      <LocaleProvider locale="fr">
        <ChooseOrganizationView
          person={AWA}
          organizations={ORGANIZATIONS}
          error="Impossible d’ouvrir cette organisation. Réessayez."
          onPick={onPick}
          onOtherAddress={() => undefined}
        />
      </LocaleProvider>,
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
