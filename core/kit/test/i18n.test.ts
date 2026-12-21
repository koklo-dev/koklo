import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  authorMessage,
  bindMessages,
  Conflict,
  createTranslator,
  errorMessage,
  Forbidden,
  Invalid,
  interfaceLanguage,
  kitMessages,
  messagesOf,
  NotFound,
  resolveLocale,
  textDirection,
} from "../src/index.ts";

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, `../src/messages/${locale}.json`), "utf8"));

describe("locale resolution (ADR 0007)", () => {
  it("takes the person's setting first, then the organization's, then the request's", () => {
    expect(resolveLocale(["fr-FR", "en-GB", "en-US"])).toBe("fr-FR");
    expect(resolveLocale([null, "en-GB", "fr-FR"])).toBe("en-GB");
    expect(resolveLocale([undefined, null, "fr-TG"])).toBe("fr-TG");
  });

  it("skips languages Koklo does not ship and malformed tags, and ends with en", () => {
    expect(resolveLocale(["de-DE", "not a tag", "en-CA"])).toBe("en-CA");
    expect(resolveLocale(["de-DE", "ja"])).toBe("en");
    expect(resolveLocale([])).toBe("en");
  });

  it("canonicalizes the tag and keeps its region for formats", () => {
    expect(resolveLocale(["FR-fr"])).toBe("fr-FR");
    expect(interfaceLanguage("fr-TG")).toBe("fr");
    expect(interfaceLanguage("pt-BR")).toBeUndefined();
    expect(interfaceLanguage(undefined)).toBeUndefined();
  });

  it("gives the writing direction for the document", () => {
    expect(textDirection("fr-FR")).toBe("ltr");
    expect(textDirection("en")).toBe("ltr");
    expect(textDirection("ar-EG")).toBe("rtl");
    expect(textDirection("he")).toBe("rtl");
    expect(textDirection("not a tag")).toBe("ltr");
  });
});

describe("translator (ctx.t)", () => {
  const translator = createTranslator([kitMessages]);

  it("renders every Kit error key in French and English from the catalogs", () => {
    const fr = translator.forLocale("fr-FR");
    const en = translator.forLocale("en-US");
    for (const error of [new NotFound(), new Forbidden(), new Conflict(), new Invalid()]) {
      const { key } = errorMessage(error);
      expect(translator.has(key)).toBe(true);
      expect(fr(errorMessage(error))).toBe(catalog("fr")[key]);
      expect(en(errorMessage(error))).toBe(catalog("en")[key]);
    }
    expect(en("kit.error.invalidInput")).toBe(catalog("en")["kit.error.invalidInput"]);
  });

  it("falls back to English for a language Koklo does not ship", () => {
    expect(translator.forLocale("de-DE")("kit.error.notFound")).toBe(
      catalog("en")["kit.error.notFound"],
    );
  });

  it("passes parameters, from the call or from a stored message", () => {
    const en = translator.forLocale("en");
    expect(en("kit.message.missing", { module: "idea" })).toBe("Action in idea");
    expect(en({ key: "kit.message.missing", params: { module: "notes" } })).toBe("Action in notes");
  });

  it("renders a generic text for a key no catalog has, never an error (KO-024)", () => {
    expect(translator.has("idea.log.published")).toBe(false);
    expect(translator.forLocale("fr")("idea.log.published")).toBe("Action dans idea");
    expect(createTranslator([]).forLocale("en")("idea.log.published")).toBe("idea.log.published");
  });

  it("looks a key up in every catalog, the first one winning", () => {
    const notes = { "notes.list.empty": () => "No notes yet." };
    const t = createTranslator([kitMessages, notes, { "notes.list.empty": () => "Shadowed" }]);
    expect(t.forLocale("en")("notes.list.empty")).toBe("No notes yet.");
  });
});

describe("bound messages", () => {
  it("binds a compiled catalog to one language, keys and inputs typed", () => {
    const fr = bindMessages(kitMessages, "fr-CA");
    const en = bindMessages(kitMessages, "en-GB");
    expect(fr["kit.error.forbidden"]()).toBe(catalog("fr")["kit.error.forbidden"]);
    expect(en["kit.message.missing"]({ module: "idea" })).toBe("Action in idea");
    expect(bindMessages(kitMessages, "ja")["kit.error.notFound"]()).toBe(
      catalog("en")["kit.error.notFound"],
    );
    expectTypeOf(en["kit.message.missing"]).parameters.toEqualTypeOf<
      [inputs: { module: NonNullable<unknown> }]
    >();
    expectTypeOf(en["kit.error.notFound"]).toBeCallableWith();
    // @ts-expect-error: a key that is not in the catalog
    expect(en["kit.error.unknown"]).toBeUndefined();
  });
});

describe("typed stored messages (KO-024)", () => {
  const message = messagesOf(kitMessages);

  it("builds the key and parameters a log entry, a notification or an email stores", () => {
    expect(message("kit.log.agentTokenCreated", { name: "CI" })).toEqual({
      key: "kit.log.agentTokenCreated",
      params: { name: "CI" },
    });
    expect(message("kit.log.notificationsAllRead")).toEqual({
      key: "kit.log.notificationsAllRead",
    });
    const t = createTranslator([kitMessages]);
    const ref = message("kit.email.invitation.subject", {
      inviter: "Awa",
      organization: "Atelier Lumière",
    });
    expect(t.forLocale("fr")(ref)).toBe("Awa vous invite dans Atelier Lumière sur Koklo");
    expect(t.forLocale("en")(ref)).toBe("Awa invites you to Atelier Lumière on Koklo");
  });

  it("checks the key and the parameters against the compiled catalog at build time", () => {
    expectTypeOf(message).toBeCallableWith("kit.message.missing", { module: "idea" });
    // @ts-expect-error: a key that is not in the catalog
    message("kit.log.unknown");
    // @ts-expect-error: a parameter the message needs is missing
    message("kit.message.missing", {});
    // @ts-expect-error: the message needs parameters
    message("kit.message.missing");
    // @ts-expect-error: a stored parameter is a JSON scalar, never an object or a date
    message("kit.message.missing", { module: new Date() });
  });
});

describe("activity authors (ADR 0005)", () => {
  const t = createTranslator([kitMessages]).forLocale("en");
  const lea = { kind: "person", userId: "lea" } as const;

  it("names the person, and says when their agent acted for them", () => {
    expect(t(authorMessage(lea, "screen", "Léa"))).toBe("Léa");
    expect(t(authorMessage({ kind: "agent", userId: "lea", agentId: "t1" }, "mcp", "Léa"))).toBe(
      "Léa, through their agent",
    );
    expect(t(authorMessage(lea, "agent", "Léa"))).toBe("Léa, through their agent");
    expect(createTranslator([kitMessages]).forLocale("fr")(authorMessage(lea, "mcp", "Léa"))).toBe(
      "Léa, via son agent",
    );
    expect(t(authorMessage({ kind: "system" }, null, ""))).toBe("Koklo");
  });
});
