import { describe, expect, it } from "vitest";
import { integrationChoiceOf } from "../src/lib/integration-choice.ts";

const choice = (specId: string, role: string, value?: string) => ({
  specId,
  role,
  status: value ? ("chosen" as const) : ("open" as const),
  ...(value ? { choice: value } : {}),
});
const CHOICES = [
  choice("ST-mail", "Prestataire d'envoi d'e-mails", "Brevo"),
  choice("ST-push", "Envoi des notifications push", "Firebase Cloud Messaging"),
  choice("ST-sms", "Fournisseur SMS"),
  choice("ST-temps-reel", "Client temps réel", "WebSocket"),
];
const of = (service: string, choices = CHOICES) =>
  integrationChoiceOf(service, choices)?.specId ?? null;

describe("choix de la stack qui couvre une intégration (TK-115i)", () => {
  it.each([
    ["Prestataire e-mail", "ST-mail"],
    ["Fournisseur d'emails", "ST-mail"],
    ["Service de notifications push", "ST-push"],
    ["Fournisseur SMS", "ST-sms"],
    ["Brevo", "ST-mail"],
    ["E-mails (Brevo)", "ST-mail"],
  ])("« %s » : %s", (service, expected) => {
    expect(of(service)).toBe(expected);
  });

  it.each(["Boîte e-mail de test", "Sentry", "Service externe", ""])(
    "« %s » : aucun choix",
    (service) => {
      expect(of(service)).toBeNull();
    },
  );

  it("deux rôles possibles : aucun, rien n'est deviné", () => {
    const two = [...CHOICES, choice("ST-modeles", "Modèles d'e-mails", "MJML")];
    expect(of("Prestataire e-mail", two)).toBeNull();
    expect(of("Brevo", two)).toBe("ST-mail");
  });
});
