import { defineSeed } from "@koklo/kit";
import { S05_CHECK, S05_DESKTOP, S05_MOCKUP, S05_PHONE } from "./demo/fin-mockups.ts";
import { sanitizeDocument } from "./domain/sanitize.ts";
import { DOCUMENT_KIND, MOCKUP_KIND } from "./domain/spec.ts";

/** A sample document as `saveMockup` stores it: sanitized. */
const stored = (html: string) => {
  const result = sanitizeDocument(html);
  if (!result.ok) throw new Error("The sample mockup is above 512 KB.");
  return result.html;
};

/**
 * The Mockups module's demo data (KO-802). `mockups-relire` reproduces boards FinMaquettes and FinMaquettesOrdinateur:
 * board FinDesign's Design (`design-overview`) and S-05 "Vos coordonnées" drawn by Claude Code on Léa's machine, version
 * 2, on the phone and the desktop, to review.
 */
export const mockupsSeed = defineSeed({
  states: [
    {
      name: "mockups-relire",
      summary:
        "Board FinMaquettes: the Design of board FinDesign and S-05 drawn by Claude Code on phone and desktop, version 2, to review.",
      extends: "design-overview",
      async run({ world, spec }) {
        if (!spec) return;
        await spec.create(MOCKUP_KIND, {
          ...S05_MOCKUP,
          supports: [...S05_MOCKUP.supports],
          pushedBy: world.people.lea.id,
          at: new Date(Date.now() - 4 * 60_000).toISOString(),
          // Koklo's check as the save stored it (KO-803): three lines passed, the message not drawn.
          check: S05_CHECK,
        });
        await spec.create(DOCUMENT_KIND, {
          screen: "S-05",
          support: "phone",
          html: stored(S05_PHONE),
        });
        await spec.create(DOCUMENT_KIND, {
          screen: "S-05",
          support: "desktop",
          html: stored(S05_DESKTOP),
        });
      },
    },
  ],
});
