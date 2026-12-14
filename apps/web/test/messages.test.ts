import { bindMessages } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import * as webMessages from "../src/generated/paraglide/messages/_index.js";

describe("plural forms (KO-013)", () => {
  it.each([
    ["fr-FR", 0, "0 conflit à résoudre"],
    ["fr-FR", 1, "1 conflit à résoudre"],
    ["fr-FR", 3, "3 conflits à résoudre"],
    ["en-US", 0, "0 conflicts to resolve"],
    ["en-US", 1, "1 conflict to resolve"],
    ["en-US", 3, "3 conflicts to resolve"],
  ])("in %s, %i gives “%s”", (locale, count, text) => {
    expect(bindMessages(webMessages, locale)["web.sync.conflicts"]({ count })).toBe(text);
  });

  it("formats the number inside the sentence in the reader's locale", () => {
    const fr = bindMessages(webMessages, "fr-FR");
    const en = bindMessages(webMessages, "en-US");
    expect(fr["web.signIn.linkSent"]({ email: "awa@example.com", minutes: 1 })).toBe(
      "Un lien de connexion vient de partir vers awa@example.com. Il est valable 1 minute.",
    );
    expect(en["web.signIn.linkSent"]({ email: "awa@example.com", minutes: 10 })).toBe(
      "A sign-in link is on its way to awa@example.com. It is valid for 10 minutes.",
    );
  });
});
