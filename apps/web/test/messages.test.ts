import { bindMessages } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import * as webMessages from "../src/generated/paraglide/messages/_index.js";

describe("plural forms (KO-013)", () => {
  // The sync's "N conflicts to resolve" moved to the shell with the sync state (KO-019): its plural test too.
  it("formats the number inside the sentence in the reader's locale", () => {
    const fr = bindMessages(webMessages, "fr-FR");
    const en = bindMessages(webMessages, "en-US");
    expect(fr["web.signIn.sentText"]({ email: "awa@example.com", minutes: 1 })).toBe(
      "Un lien de connexion est parti à awa@example.com. Il est valable 1 minute.",
    );
    expect(en["web.signIn.sentText"]({ email: "awa@example.com", minutes: 15 })).toBe(
      "A sign-in link is on its way to awa@example.com. It is valid for 15 minutes.",
    );
    expect(fr["web.signIn.codeWrong"]({ left: 1 })).toContain("il reste 1 essai.");
    expect(fr["web.signIn.codeWrong"]({ left: 2 })).toContain("il reste 2 essais.");
  });
});
