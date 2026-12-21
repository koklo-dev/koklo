import type { AiKeySaved } from "@koklo/contract";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";
import { AiKeyStep, type AiKeyStepProps } from "./ai-key-step.tsx";
import { ReadyStep } from "./ready-step.tsx";

/** The AI key step (KO-104) with the French texts of its boards, against a fake provider. */

afterEach(cleanup);

const AWA = { name: "Awa Diallo", email: "awa@atelier-lumiere.fr" };
const REFUSED =
  "Anthropic refuse cette clé. Vérifiez qu’elle est copiée en entier, ou créez-en une nouvelle.";
const KEY = "sk-ant-api03-SECRETKEY-0000-4f2a";

const saved = (apiKey: string, provider = "anthropic"): AiKeySaved => ({
  ok: true,
  model: "claude-sonnet-5-5",
  sentence: "I am ready to help.",
  credential: {
    provider: provider as "anthropic",
    hint: apiKey.slice(-4),
    defaultModel: null,
    baseUrl: null,
    invalidated: false,
    updatedAt: "2026-03-03T14:30:00.000Z",
  },
});

/** The fake provider: a key that contains `refused` is refused, a key that contains `down` cannot be checked. */
const fakeProvider = () =>
  vi.fn(async (values: { apiKey: string; provider: string }): Promise<AiKeySaved> => {
    if (values.apiKey.includes("down")) throw new Error("unreachable");
    if (values.apiKey.includes("refused"))
      return { ok: false, reason: "refused", message: REFUSED };
    return saved(values.apiKey, values.provider);
  });

function step(props: Partial<AiKeyStepProps> = {}) {
  const onSave = fakeProvider();
  const onLater = vi.fn();
  const onFinish = vi.fn();
  const view = render(
    <LocaleProvider locale="fr">
      <AiKeyStep person={AWA} onSave={onSave} onLater={onLater} onFinish={onFinish} {...props} />
    </LocaleProvider>,
  );
  return { onSave, onLater, onFinish, ...view };
}

const key = () => screen.getByLabelText("Clé API Anthropic") as HTMLInputElement;
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const verify = () => fireEvent.click(screen.getByRole("button", { name: "Vérifier la clé" }));

describe("the providers", () => {
  it("offers the six of the board, Anthropic chosen, as one group of radio buttons", () => {
    step();
    const group = screen.getByRole("group", { name: "Fournisseur d’IA" });
    const radios = Array.from(group.querySelectorAll<HTMLInputElement>("input[type=radio]"));
    expect(radios).toHaveLength(6);
    expect(radios.map((radio) => radio.checked)).toEqual([true, false, false, false, false, false]);
    expect(screen.getByText("Recommandé")).toBeTruthy();
    expect(screen.getByText("Hébergé en Europe")).toBeTruthy();
    expect(screen.getByText("Plusieurs modèles")).toBeTruthy();
    expect(screen.getByText("Compatible OpenAI")).toBeTruthy();
  });

  it("changes the key's label and forgets what was typed for another provider", () => {
    step();
    type(key(), "typed-for-anthropic");
    fireEvent.click(screen.getByRole("radio", { name: "OpenAI" }));
    expect((screen.getByLabelText("Clé API OpenAI") as HTMLInputElement).value).toBe("");
  });

  it("forgets the server's address and model when the provider changes, and sends them for a server only", async () => {
    const { onSave } = step();
    fireEvent.click(screen.getByRole("radio", { name: /Votre serveur/ }));
    type(screen.getByLabelText("Adresse du serveur"), "https://llm.example.test/v1");
    type(screen.getByLabelText("Modèle"), "local-1");
    fireEvent.click(screen.getByRole("radio", { name: "OpenAI" }));
    fireEvent.click(screen.getByRole("radio", { name: /Votre serveur/ }));
    expect((screen.getByLabelText("Adresse du serveur") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Modèle") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByRole("radio", { name: "OpenAI" }));
    type(screen.getByLabelText("Clé API OpenAI"), "sk-openai-0000-9999");
    verify();
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    // Nothing of the server leaks to OpenAI.
    expect(onSave).toHaveBeenCalledWith({
      provider: "openai",
      apiKey: "sk-openai-0000-9999",
      defaultModel: null,
      baseUrl: null,
    });
  });

  it("asks a server of her own for its address and model, and sends them", async () => {
    const { onSave } = step();
    fireEvent.click(screen.getByRole("radio", { name: /Votre serveur/ }));
    type(screen.getByLabelText("Clé d’accès de votre serveur"), "local-key-0000-9999");
    verify();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Donnez l’adresse du serveur et le nom du modèle.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Adresse du serveur"));
    type(screen.getByLabelText("Adresse du serveur"), "https://llm.example.test/v1");
    type(screen.getByLabelText("Modèle"), "local-1");
    verify();
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave).toHaveBeenCalledWith({
      provider: "openai_compatible",
      apiKey: "local-key-0000-9999",
      defaultModel: "local-1",
      baseUrl: "https://llm.example.test/v1",
    });
  });
});

describe("an invalid key (FinMiseEnRouteCleRefusee)", () => {
  it("shows the sentence on the key, keeps the step, and the key is not shown as saved", async () => {
    const { onFinish } = step();
    type(key(), "sk-ant-refused-0000-4f2a");
    verify();
    await screen.findByText(REFUSED);
    expect(key().getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(key());
    expect(screen.queryByText("Vérifiée")).toBeNull();
    expect(screen.queryByRole("button", { name: "Terminer" })).toBeNull();
    expect(screen.getByRole("button", { name: "Plus tard" })).toBeTruthy();
    expect(onFinish).not.toHaveBeenCalled();
  });

  it("goes away when she types again, and a good key then passes", async () => {
    step();
    type(key(), "sk-ant-refused-0000-4f2a");
    verify();
    await screen.findByText(REFUSED);
    type(key(), KEY);
    expect(screen.queryByText(REFUSED)).toBeNull();
    verify();
    await screen.findByText("Vérifiée");
  });

  it("when the check cannot be done, says so and keeps what she typed", async () => {
    step();
    type(key(), "sk-ant-down-0000-4f2a");
    verify();
    await screen.findByText("La vérification n’a pas pu avoir lieu. Réessayez dans un instant.");
    expect(key().value).toBe("sk-ant-down-0000-4f2a");
  });

  it("an empty key is said and does not call the API", () => {
    const { onSave } = step();
    verify();
    expect(screen.getByText("Collez votre clé pour la vérifier.")).toBeTruthy();
    expect(document.activeElement).toBe(key());
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe("a saved key (FinMiseEnRouteCleOK)", () => {
  it("shows only its last four characters, the model, and the focus goes to Terminer", async () => {
    const { container, onFinish } = step();
    type(key(), KEY);
    verify();
    await screen.findByText("Vérifiée");
    // The last four characters are text, not a scrolling value, and a screen reader hears them.
    expect(screen.getByTestId("ai-key-hint").textContent).toBe("4f2a");
    expect(key().getAttribute("aria-describedby")).toContain(
      screen.getByText("Se termine par 4f2a").id,
    );
    // Nothing of the key stays on the page, in the markup or in a field.
    expect(container.innerHTML).not.toContain("SECRETKEY");
    expect(container.innerHTML).not.toContain("sk-ant");
    expect(screen.getByText("claude-sonnet-5-5")).toBeTruthy();
    expect(screen.getByText("Koklo a pu écrire une phrase de test avec cette clé.")).toBeTruthy();
    const finish = screen.getByRole("button", { name: "Terminer" });
    // Focus moves in an effect after the result renders: wait for it instead of reading it at once.
    await waitFor(() => expect(document.activeElement).toBe(finish));
    fireEvent.click(finish);
    expect(onFinish).toHaveBeenCalledWith({
      provider: "anthropic",
      hint: "4f2a",
      model: "claude-sonnet-5-5",
    });
  });

  it("announces the verified key to a screen reader", async () => {
    step();
    type(key(), KEY);
    verify();
    await screen.findByText("Vérifiée");
    // The saved key's own box is an <output> (a status role, kept silent with aria-live off): the announcement is the other.
    const announced = screen.getAllByRole("status").filter((node) => node.tagName === "SPAN");
    expect(announced.map((node) => node.textContent)).toEqual([
      "Clé vérifiée. Anthropic répond avec le modèle claude-sonnet-5-5.",
    ]);
  });

  it("the key goes to the API once, with the provider chosen", async () => {
    const { onSave } = step();
    type(key(), KEY);
    verify();
    await screen.findByText("Vérifiée");
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({
      provider: "anthropic",
      apiKey: KEY,
      defaultModel: null,
      baseUrl: null,
    });
  });
});

describe("Plus tard", () => {
  it("skips the key: nothing is sent and the desktop is next", () => {
    const { onSave, onLater } = step();
    fireEvent.click(screen.getByRole("button", { name: "Plus tard" }));
    expect(onLater).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Sans clé, vous créez vos projets, mais Koklo ne peut pas encore écrire avec vous.",
      ),
    ).toBeTruthy();
  });
});

describe("the screen", () => {
  it("puts the focus on its title, with the step in words, and no Retour (the organization exists)", () => {
    step();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Une clé d’IA pour Koklo" }),
    );
    expect(screen.getByText("Étape 4 sur 4")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retour" })).toBeNull();
  });

  it("has no accessibility violation, empty, refused or saved", async () => {
    const { container } = step();
    expect((await axe.run(container)).violations).toEqual([]);
    type(key(), "sk-ant-refused-0000-4f2a");
    verify();
    await screen.findByText(REFUSED);
    expect((await axe.run(container)).violations).toEqual([]);
    type(key(), KEY);
    verify();
    await screen.findByText("Vérifiée");
    await act(async () => undefined);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});

describe("the ready screen (FinMiseEnRoutePrete)", () => {
  it("names the organization, lists what is set up and opens the desktop", async () => {
    const onOpen = vi.fn();
    const { container } = render(
      <LocaleProvider locale="fr">
        <ReadyStep
          person={AWA}
          organization={{ name: "Atelier Lumière", logo: null, logoColor: null }}
          recap={{
            email: AWA.email,
            languageAndTime: "Français · Paris",
            address: "koklo.app/atelier-lumiere",
            ai: "Anthropic",
          }}
          onOpen={onOpen}
        />
      </LocaleProvider>,
    );
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Atelier Lumière est prête" }),
    );
    for (const text of ["Votre compte", "Langue et heure", "Organisation", "IA de Koklo"]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.getByText("koklo.app/atelier-lumiere")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir mon bureau" }));
    expect(onOpen).toHaveBeenCalledOnce();
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
