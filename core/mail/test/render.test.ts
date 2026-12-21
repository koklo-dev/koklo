import { resolvePreferences } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { brandOfOrganization, KOKLO_BRAND, readableOn, renderMail } from "../src/index.ts";

const fr = resolvePreferences({
  person: { locale: "fr-FR", formatRegion: null, timeZone: "Africa/Lome" },
});
const en = resolvePreferences({
  person: { locale: "en-GB", formatRegion: null, timeZone: "Europe/London" },
});
const options = (preferences: typeof fr, brand = KOKLO_BRAND) => ({
  email: "awa@example.com",
  preferences,
  brand,
});

describe("the sign-in email", () => {
  const content = {
    template: "signIn",
    url: "https://koklo.test/api/auth/magic-link/verify?token=abc",
    code: "123456",
    expiresInMinutes: 15,
  } as const;

  it("holds the link and the 6-digit code in ONE email, in French", async () => {
    const mail = await renderMail(content, options(fr));
    expect(mail.subject).toBe("Votre lien de connexion à Koklo");
    expect(mail.html).toContain('lang="fr"');
    expect(mail.html).toContain(`href="${content.url}"`);
    expect(mail.html).toContain("Se connecter à Koklo");
    // The code is written in two groups of three, as FinConnexionEmailLien shows it.
    expect(mail.html).toContain("123 456");
    expect(mail.text).toContain(
      "Voici votre lien pour entrer dans Koklo. Pas de mot de passe à retenir.",
    );
    expect(mail.text).toContain("Sur un autre appareil, tapez ce code");
    expect(mail.text).toContain("Le lien et le code sont valables 15 minutes, une seule fois.");
    expect(mail.text).toContain(content.url);
    expect(mail.text).toContain("123 456");
  });

  it("is written in English for an English reader", async () => {
    const mail = await renderMail(content, options(en));
    expect(mail.subject).toBe("Your Koklo sign-in link");
    expect(mail.html).toContain('lang="en"');
    expect(mail.text).toContain("valid for 15 minutes");
    expect(mail.text).toContain("Sign in");
  });

  it("has no code section when the sign-in has no code", async () => {
    const { code: _code, ...linkOnly } = content;
    const mail = await renderMail(linkOnly, options(en));
    expect(mail.text).not.toContain("type this code");
    expect(mail.text).toContain("The link is valid for 15 minutes, once only.");
    expect(mail.text).toContain(content.url);
  });
});

describe("the invitation", () => {
  const content = {
    template: "invitation",
    inviter: "Awa",
    organization: "Atelier Lumière",
    url: "https://koklo.test/?invitation=i1",
    expiresAt: "2026-12-24T23:30:00Z",
  } as const;

  it("shows the expiry in the invitee's time zone", async () => {
    const lome = await renderMail(content, options(fr));
    expect(lome.subject).toBe("Awa vous invite dans Atelier Lumière sur Koklo");
    expect(lome.text).toContain("24 décembre 2026 à 23:30");
    const auckland = await renderMail(
      content,
      options(
        resolvePreferences({
          person: { locale: "en-GB", formatRegion: null, timeZone: "Pacific/Auckland" },
        }),
      ),
    );
    expect(auckland.subject).toBe("Awa invites you to Atelier Lumière on Koklo");
    expect(auckland.text).toContain("25 December 2026 at 12:30");
  });
});

describe("the client code", () => {
  it("gives the code and no link", async () => {
    const mail = await renderMail(
      {
        template: "clientCode",
        organization: "Atelier Lumière",
        code: "654321",
        expiresInMinutes: 10,
      },
      options(fr),
    );
    expect(mail.subject).toBe("Votre code de connexion à Atelier Lumière : 654321");
    expect(mail.html).not.toContain("<a ");
    expect(mail.text).toContain("654321");
    expect(mail.text).toContain("valable 10 minutes");
  });
});

describe("a module's notice", () => {
  it("is rendered from the catalog it is given, in the recipient's language", async () => {
    const catalog = {
      "notes.mail.title": (_: unknown, o?: { locale?: string }) =>
        o?.locale === "fr" ? "Une note vous attend" : "A note is waiting",
    };
    const content = {
      template: "notice",
      subject: { key: "notes.mail.title" },
      body: { key: "notes.mail.title" },
    } as const;
    expect((await renderMail(content, { ...options(fr), catalogs: [catalog] })).subject).toBe(
      "Une note vous attend",
    );
    expect((await renderMail(content, { ...options(en), catalogs: [catalog] })).subject).toBe(
      "A note is waiting",
    );
  });
});

describe("the organization's colours", () => {
  const signIn = { template: "signIn", url: "https://koklo.test/x", expiresInMinutes: 15 } as const;

  it("wears the organization's accent when it has one, Koklo's violet otherwise", async () => {
    const own = await renderMail(
      signIn,
      options(fr, brandOfOrganization('{"brandColor":"#0B7A53"}')),
    );
    expect(own.html).toContain("#0b7a53");
    expect(own.html).not.toContain("#4a2bb8");
    const koklo = await renderMail(signIn, options(fr));
    expect(koklo.html).toContain("#4a2bb8");
  });

  it("ignores a colour that is not #rrggbb", () => {
    for (const metadata of [
      null,
      "",
      "not json",
      '{"brandColor":"red"}',
      '{"brandColor":"#fff"}',
      "null",
    ]) {
      expect(brandOfOrganization(metadata)).toEqual(KOKLO_BRAND);
    }
  });

  it("writes the button text in whichever of night and white reads better", () => {
    expect(readableOn("#4a2bb8")).toBe("#ffffff");
    expect(readableOn("#ffe08a")).toBe("#16112b");
  });
});
