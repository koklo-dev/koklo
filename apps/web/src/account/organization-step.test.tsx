import type { SlugCheck } from "@koklo/contract";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";
import { OrganizationStep, type OrganizationStepProps } from "./organization-step.tsx";

/** The organization step (KO-103) with the French texts of its boards. */

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const AWA = { name: "Awa Diallo", email: "awa@atelier-lumiere.fr" };

const checkWith = (taken: string[]) =>
  vi.fn(
    async (slug: string): Promise<SlugCheck> =>
      taken.includes(slug)
        ? { slug, status: "taken", suggestion: `${slug}-paris` }
        : { slug, status: "free", suggestion: null },
  );

function step(props: Partial<OrganizationStepProps> = {}) {
  const onCreate = vi.fn(async () => undefined);
  const onBack = vi.fn();
  const checkSlug = props.checkSlug ?? checkWith(["atelier-lumiere"]);
  const view = render(
    <LocaleProvider locale="fr">
      <OrganizationStep
        person={AWA}
        ownerLocale="fr-FR"
        checkSlug={checkSlug}
        onCreate={onCreate}
        onBack={onBack}
        {...props}
      />
    </LocaleProvider>,
  );
  return { onCreate, onBack, checkSlug, ...view };
}

const name = () => screen.getByRole("textbox", { name: "Nom de l’organisation" });
const address = () => screen.getByRole("textbox", { name: /^Adresse/ });
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const settle = () => act(() => vi.advanceTimersByTimeAsync(400));

describe("the address", () => {
  it("is suggested from the name, until she types her own", async () => {
    step();
    type(name(), "Atelier Nord");
    expect((address() as HTMLInputElement).value).toBe("atelier-nord");
    type(address(), "mon-agence");
    type(name(), "Atelier Nord Paris");
    expect((address() as HTMLInputElement).value).toBe("mon-agence");
    // Emptied, it follows the name again.
    type(address(), "");
    expect((address() as HTMLInputElement).value).toBe("atelier-nord-paris");
  });

  it("tidies what she types: lowercase, no accents, no forbidden characters", () => {
    step();
    type(address(), "Ça Va_Bien");
    expect((address() as HTMLInputElement).value).toBe("ca-va-bien");
  });

  it("says when it is taken and suggests another one (FinMiseEnRouteAdresse)", async () => {
    const { checkSlug } = step();
    type(name(), "Atelier Lumière");
    await settle();
    expect(checkSlug).toHaveBeenCalledWith("atelier-lumiere");
    expect(screen.getByText("Cette adresse est déjà prise.")).toBeTruthy();
    expect(address().getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("button", { name: "Utiliser atelier-lumiere-paris" }).textContent).toBe(
      "atelier-lumiere-paris",
    );
  });

  it("takes the suggestion with a click, puts the focus back on the field and checks it", async () => {
    const { checkSlug } = step();
    type(name(), "Atelier Lumière");
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Utiliser atelier-lumiere-paris" }));
    expect((address() as HTMLInputElement).value).toBe("atelier-lumiere-paris");
    expect(document.activeElement).toBe(address());
    await settle();
    expect(checkSlug).toHaveBeenLastCalledWith("atelier-lumiere-paris");
    expect(screen.queryByText("Cette adresse est déjà prise.")).toBeNull();
    expect(address().getAttribute("aria-invalid")).toBe("false");
  });

  it("does not ask the API while she is still typing, and only about a well-formed address", async () => {
    const { checkSlug } = step();
    type(address(), "a");
    type(address(), "ab-");
    await settle();
    expect(checkSlug).not.toHaveBeenCalled();
    type(address(), "ab-c");
    await settle();
    expect(checkSlug).toHaveBeenCalledTimes(1);
  });

  it("drops the taken flag as soon as the address differs, and waits for the check before creating", async () => {
    const { onCreate } = step();
    type(name(), "Atelier Lumière");
    await settle();
    expect(screen.getByText("Cette adresse est déjà prise.")).toBeTruthy();
    type(address(), "atelier-nord");
    expect(screen.queryByText("Cette adresse est déjà prise.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Continuer|Création/ }));
    expect(onCreate).not.toHaveBeenCalled();
    await settle();
    await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ slug: "atelier-nord" }));
  });

  it("lets her go on when the check fails: the creation checks again", async () => {
    const { onCreate } = step({ checkSlug: vi.fn(async () => Promise.reject(new Error("down"))) });
    type(name(), "Atelier Nord");
    await settle();
    expect(screen.getByText(/n’a pas pu être vérifiée/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
  });
});

describe("continuing", () => {
  it("creates with the name, the address and nothing else when the language is hers", async () => {
    const { onCreate } = step();
    type(name(), "  Atelier Nord ");
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledWith({ name: "Atelier Nord", slug: "atelier-nord" }),
    );
  });

  it("sends the project language when it is not hers", async () => {
    const { onCreate } = step();
    type(name(), "Atelier Nord");
    fireEvent.change(screen.getByLabelText("Langue des projets"), { target: { value: "en" } });
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledWith({
        name: "Atelier Nord",
        slug: "atelier-nord",
        defaultLocale: "en",
      }),
    );
  });

  it("starts the projects' language on the owner's", () => {
    step({ ownerLocale: "en-GB" });
    expect((screen.getByLabelText("Langue des projets") as HTMLInputElement).value).toBe("en");
  });

  it("does not create without a name, and says so", () => {
    const { onCreate } = step();
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(screen.getByText("Donnez un nom à votre organisation.")).toBeTruthy();
    expect(document.activeElement).toBe(name());
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("does not create an address that is taken", async () => {
    const { onCreate } = step();
    type(name(), "Atelier Lumière");
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(document.activeElement).toBe(address());
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("says when the creation fails, and creates once while it runs", async () => {
    let fail: (reason: Error) => void = () => undefined;
    const onCreate = vi.fn(() => new Promise<void>((_, reject) => (fail = reject)));
    step({ onCreate });
    type(name(), "Atelier Nord");
    await settle();
    const button = screen.getByRole("button", { name: "Continuer" });
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Création…" }));
    expect(onCreate).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("refused")));
    expect((await screen.findByRole("alert")).textContent).toBe("La création a échoué. Réessayez.");
  });

  it("goes back with what she typed", () => {
    const { onBack } = step();
    type(name(), "Atelier Nord");
    fireEvent.click(screen.getByRole("button", { name: "Retour" }));
    expect(onBack).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Atelier Nord", slug: "atelier-nord", language: "fr" }),
    );
  });
});

describe("the screen", () => {
  it("puts the focus on its title, with the step in words", () => {
    step();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Votre organisation" }),
    );
    expect(screen.getByText("Étape 3 sur 4")).toBeTruthy();
  });

  it("has no accessibility violation, empty or with a taken address", async () => {
    vi.useRealTimers();
    const { container } = step();
    expect((await axe.run(container)).violations).toEqual([]);
    type(name(), "Atelier Lumière");
    await waitFor(() => expect(screen.getByText("Cette adresse est déjà prise.")).toBeTruthy());
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
