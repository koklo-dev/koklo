import { LanguageStep, type LanguageStepVariant } from "../account/language-step.tsx";

/** The boards' people: Awa Diallo (agency owner), Léa Meyer (invited designer), Marie Laurent (client). */
const PEOPLE = {
  owner: { name: "Awa Diallo", email: "awa@atelier-lumiere.fr" },
  member: { name: "Léa Meyer", email: "lea@atelier-lumiere.fr" },
  client: { name: "Marie Laurent", email: "marie@salon-laurent.fr" },
} as const;

/** The line above the title of the member and client versions (organization and role, or the portal). */
const CONTEXTS = {
  owner: undefined,
  member: "Atelier Lumière · Designer",
  client: "Portail de réservation · Atelier Lumière",
} as const;

/** The boards' clock: 08:41 in Lomé, 09:41 in Paris. */
const BOARD_NOW = new Date("2026-03-03T08:41:00Z");

/**
 * /dev/language, development only: the step without an API, to compare with FinMiseEnRouteLangue (`?state=owner`, the
 * default), FinMiseEnRouteFuseau (`?state=search`, the owner's with the search open on "lom"), FinInvitationLangue
 * (`?state=member`) and FinMarieLangue (`?state=client`). The browser is French, in France, on Paris time.
 */
export function LanguagePage() {
  const state = new URLSearchParams(window.location.search).get("state");
  const variant: LanguageStepVariant =
    state === "member" ? "member" : state === "client" ? "client" : "owner";
  return (
    <LanguageStep
      variant={variant}
      person={PEOPLE[variant]}
      context={CONTEXTS[variant]}
      detected={{ locale: "fr-FR", timeZone: "Europe/Paris" }}
      now={BOARD_NOW}
      onConfirm={() => undefined}
      {...(state === "search" ? { demoQuery: "lom" } : {})}
    />
  );
}
