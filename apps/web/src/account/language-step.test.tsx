import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatExample,
  LanguageStep,
  type LanguageStepProps,
  type LanguageStepVariant,
} from "./language-step.tsx";

/** "Langue et heure" (KO-110) with the French texts of its four boards. */

afterEach(cleanup);

const BOARD_NOW = new Date("2026-03-03T08:41:00Z");
const PEOPLE = {
  owner: { name: "Awa Diallo", email: "awa@atelier-lumiere.fr" },
  member: { name: "Léa Meyer", email: "lea@atelier-lumiere.fr" },
  client: { name: "Marie Laurent", email: "marie@salon-laurent.fr" },
} as const;
const CONTEXTS = {
  owner: undefined,
  member: "Atelier Lumière · Designer",
  client: "Portail de réservation · Atelier Lumière",
} as const;

function step(
  variant: LanguageStepVariant,
  props: Partial<LanguageStepProps> = {},
  detected = { locale: "fr-FR", timeZone: "Europe/Paris" },
) {
  const onConfirm = vi.fn();
  const view = render(
    <LanguageStep
      variant={variant}
      person={PEOPLE[variant]}
      context={CONTEXTS[variant]}
      detected={detected}
      now={BOARD_NOW}
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { onConfirm, ...view };
}

const searchField = () => screen.getByRole("combobox", { name: "Chercher une ville ou un pays" });
const zoneButton = () => screen.getByRole("button", { name: /Fuseau horaire/ });

describe("the owner's step (FinMiseEnRouteLangue)", () => {
  it("is filled from a fr-FR, Europe/Paris browser and saves it as it is", () => {
    const { onConfirm } = step("owner");
    expect(screen.getByRole("heading", { name: "Langue et heure" })).toBeTruthy();
    expect(screen.getByText("Étape 2 sur 4 · le compte est fait")).toBeTruthy();
    expect((screen.getByLabelText("Langue de Koklo") as HTMLSelectElement).value).toBe("fr");
    expect(screen.getByText("Votre navigateur", { exact: true })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Automatique" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(zoneButton().textContent).toContain("Paris");
    expect(zoneButton().textContent).toContain("UTC+1");
    expect(zoneButton().textContent).toContain("il est 09:41");
    const region = screen.getByLabelText("Région et formats") as HTMLSelectElement;
    expect(region.value).toBe("FR");
    expect(screen.getByText(/mardi 3 mars 2026 à 14:30/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(onConfirm).toHaveBeenCalledWith({
      locale: "fr-FR",
      timeZone: "Europe/Paris",
      formatRegion: "FR",
      timeZoneAutomatic: true,
    });
  });

  it("takes the focus on its title when it opens", () => {
    step("owner");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Langue et heure" }));
  });

  it("searches `lom`, picks Lomé, turns the switch off and saves Africa/Lome", () => {
    const { onConfirm } = step("owner");
    fireEvent.click(zoneButton());
    const search = searchField();
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "lom" } });
    expect(screen.getByRole("status").textContent).toBe("2 résultats");
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "LoméTogo · UTC+008:41",
      "ColomboSri Lanka · UTC+5:3014:11",
    ]);
    fireEvent.click(options[0] as HTMLElement);
    expect(screen.getByRole("switch", { name: "Automatique" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    expect(zoneButton().textContent).toContain("Lomé");
    expect(document.activeElement).toBe(zoneButton());
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ timeZone: "Africa/Lome", timeZoneAutomatic: false }),
    );
  });

  it("is driven by the keyboard: arrows move, Enter picks, Escape closes without picking", () => {
    const { onConfirm } = step("owner");
    fireEvent.click(zoneButton());
    const search = searchField();
    fireEvent.change(search, { target: { value: "lom" } });
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(search.getAttribute("aria-activedescendant")).toContain("Asia/Colombo");
    fireEvent.keyDown(search, { key: "ArrowUp" });
    expect(search.getAttribute("aria-activedescendant")).toContain("Africa/Lome");
    fireEvent.keyDown(search, { key: "Escape" });
    expect(screen.queryByRole("combobox", { name: "Chercher une ville ou un pays" })).toBeNull();
    expect(zoneButton().textContent).toContain("Paris");
    fireEvent.click(zoneButton());
    fireEvent.change(searchField(), { target: { value: "UTC+5:30" } });
    fireEvent.keyDown(searchField(), { key: "Enter" });
    expect(zoneButton().textContent).toContain("UTC+5:30");
    // Enter in the search never submitted the step.
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("says when nothing is found", () => {
    step("owner");
    fireEvent.click(zoneButton());
    fireEvent.change(searchField(), { target: { value: "zzzqq" } });
    expect(screen.getByRole("status").textContent).toBe("Aucun résultat");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByText(/Aucun fuseau pour « zzzqq »/)).toBeTruthy();
  });

  it("counts 50+ when the list is capped, and Tab clears the search", () => {
    step("owner");
    fireEvent.click(zoneButton());
    fireEvent.change(searchField(), { target: { value: "a" } });
    expect(screen.getByRole("status").textContent).toMatch(/^Plus de 50 résultats/);
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(50);
    fireEvent.blur(searchField(), { relatedTarget: document.body });
    fireEvent.click(zoneButton());
    expect((searchField() as HTMLInputElement).value).toBe("");
    expect(searchField().getAttribute("placeholder")).toBe("Ville, pays ou décalage (UTC+2)");
  });

  it("marks the active option as selected, and finds the old and French names", () => {
    step("owner");
    fireEvent.click(zoneButton());
    fireEvent.change(searchField(), { target: { value: "calcutta" } });
    const [first] = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(first?.textContent).toContain("Kolkata");
    expect(first?.getAttribute("aria-selected")).toBe("true");
    fireEvent.change(searchField(), { target: { value: "bruxelles" } });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")[0]?.textContent).toContain(
      "Brussels",
    );
  });

  it("turning automatic on again puts the browser's zone back", () => {
    step("owner");
    fireEvent.click(zoneButton());
    fireEvent.change(searchField(), { target: { value: "lome" } });
    fireEvent.keyDown(searchField(), { key: "Enter" });
    const automatic = screen.getByRole("switch", { name: "Automatique" });
    expect(automatic.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(automatic);
    expect(automatic.getAttribute("aria-checked")).toBe("true");
    expect(zoneButton().textContent).toContain("Paris");
  });

  it("re-renders at once in the language she picks, and keeps the region's formats", () => {
    const { onConfirm } = step("owner");
    fireEvent.change(screen.getByLabelText("Langue de Koklo"), { target: { value: "en" } });
    expect(screen.getByRole("heading", { name: "Language and time" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
    expect(screen.queryByText("Your browser", { exact: true })).toBeNull();
    expect(document.documentElement.lang).toBe("en-FR");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onConfirm).toHaveBeenCalledWith({
      locale: "en-FR",
      timeZone: "Europe/Paris",
      formatRegion: "FR",
      timeZoneAutomatic: true,
    });
  });

  it("changes the formats example with the region", () => {
    step("owner");
    fireEvent.change(screen.getByLabelText("Région et formats"), { target: { value: "US" } });
    expect(screen.getByText(/Dates, heures et montants :/).textContent).toMatch(/1\s234,56\s\$US/);
    expect(formatExample("fr", "FR").date).toBe("mardi 3 mars 2026 à 14:30");
    expect(formatExample("fr", "FR").amount).toMatch(/^1\s234,56\s€$/);
    expect(formatExample("en", "GB").amount).toBe("£1,234.56");
    // No leading zero in English: 2:30 PM.
    expect(formatExample("en", "US").date).toMatch(/at 2:30\s?PM$/);
    // A region with no known currency shows the date alone.
    expect(formatExample("fr", "AQ").amount).toBeUndefined();
  });

  it("falls back to UTC for a zone the browser cannot name, and to English for an unknown language", () => {
    const { onConfirm } = step("owner", {}, { locale: "de-DE", timeZone: "Etc/Unknown" });
    expect((screen.getByLabelText("Koklo language") as HTMLSelectElement).value).toBe("en");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onConfirm).toHaveBeenCalledWith({
      locale: "en-DE",
      timeZone: "UTC",
      formatRegion: "DE",
      timeZoneAutomatic: true,
    });
  });

  it("waits while saving, says a failure, and never saves twice", () => {
    const { onConfirm } = step("owner", { saving: true });
    const button = screen.getByRole("button", { name: "Enregistrement…" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
    cleanup();
    step("owner", { error: "Impossible d’enregistrer pour le moment. Réessayez." });
    expect(screen.getByRole("alert").textContent).toContain("Impossible d’enregistrer");
  });

  it("has no accessibility violation, with the list closed and open", async () => {
    const { container } = step("owner");
    const check = async () =>
      (await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations;
    expect(await check()).toEqual([]);
    fireEvent.click(zoneButton());
    fireEvent.change(searchField(), { target: { value: "lom" } });
    expect(await check()).toEqual([]);
  });
});

describe("the invited member's step (FinInvitationLangue)", () => {
  it("greets her, shows the organization and her role, and has its own button", () => {
    const { onConfirm } = step("member");
    expect(
      screen.getByRole("heading", { name: "Bonjour Léa, votre langue et votre heure" }),
    ).toBeTruthy();
    expect(screen.getByText("Atelier Lumière · Designer")).toBeTruthy();
    expect(screen.getByText(/Vérifiez ce que Koklo a repris de votre navigateur/)).toBeTruthy();
    expect(screen.queryByText(/Étape 2 sur 4/)).toBeNull();
    expect(screen.getByLabelText("Région et formats")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "C’est bon, ouvrir mon bureau" }));
    expect(onConfirm).toHaveBeenCalledWith({
      locale: "fr-FR",
      timeZone: "Europe/Paris",
      formatRegion: "FR",
      timeZoneAutomatic: true,
    });
  });
});

describe("the client's short version (FinMarieLangue)", () => {
  it("has the language and the time zone, no formats, and saves no region", () => {
    const { onConfirm } = step("client");
    expect(
      screen.getByRole("heading", { name: "Bonjour Marie, votre langue et votre heure" }),
    ).toBeTruthy();
    expect(screen.getByText("Portail de réservation · Atelier Lumière")).toBeTruthy();
    expect(screen.getByLabelText("Langue")).toBeTruthy();
    expect(
      screen.getByText("Les pages et les e-mails de votre projet seront dans cette langue."),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Les dates de vos validations et de la mise en ligne s’affichent à votre heure.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("Repris de votre navigateur. Vous pourrez les changer dans Mon compte."),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Région et formats")).toBeNull();
    expect(screen.queryByText(/Dates, heures et montants/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "C’est bon, continuer" }));
    expect(onConfirm).toHaveBeenCalledWith({
      locale: "fr-FR",
      timeZone: "Europe/Paris",
      timeZoneAutomatic: true,
    });
  });

  it("saves the bare language when she changes it", () => {
    const { onConfirm } = step("client");
    fireEvent.change(screen.getByLabelText("Langue"), { target: { value: "en" } });
    fireEvent.click(screen.getByRole("button", { name: "All good, continue" }));
    expect(onConfirm).toHaveBeenCalledWith({
      locale: "en-FR",
      timeZone: "Europe/Paris",
      timeZoneAutomatic: true,
    });
  });
});
