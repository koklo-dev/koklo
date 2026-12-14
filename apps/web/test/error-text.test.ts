import { createTranslator, kitMessages } from "@koklo/kit";
import { ORPCError } from "@orpc/client";
import { describe, expect, it } from "vitest";
import { errorMessageOf } from "../src/lib/i18n.tsx";

const t = (locale: string) => createTranslator([kitMessages]).forLocale(locale);

describe("the text of a refused call on screen (KO-026)", () => {
  it("translates a rate-limited operation call in the reader's language", () => {
    const error = new ORPCError("TOO_MANY_REQUESTS", {
      message: "kit.error.rateLimited",
      data: { key: "kit.error.rateLimited", params: { seconds: 42 } },
    });
    const message = errorMessageOf(error);
    expect(message).toEqual({ key: "kit.error.rateLimited", params: { seconds: 42 } });
    if (!message) throw new Error("message");
    expect(t("fr-FR")(message)).toBe(
      "Trop de demandes en peu de temps. Réessayez dans 42 secondes.",
    );
    expect(t("en")(message)).toBe("Too many requests in a short time. Try again in 42 seconds.");
  });

  it("translates the monthly AI budget refusal, and a rate-limited sign-in route", () => {
    const budget = errorMessageOf({ data: { key: "kit.error.aiBudgetReached", params: {} } });
    if (!budget) throw new Error("budget");
    expect(t("en")(budget)).toContain("AI budget for this month");
    const signIn = errorMessageOf({
      status: 429,
      key: "kit.error.rateLimited",
      params: { seconds: 1 },
    });
    if (!signIn) throw new Error("sign-in");
    expect(t("fr")(signIn)).toBe("Trop de demandes en peu de temps. Réessayez dans 1 seconde.");
  });

  it("finds no key in an error that carries none", () => {
    expect(errorMessageOf(new Error("boom"))).toBeUndefined();
    expect(errorMessageOf(null)).toBeUndefined();
  });
});
