import type { SlugCheck } from "@koklo/contract";
import { type OrganizationDraft, OrganizationStep } from "../account/organization-step.tsx";

/** The boards' person: Awa Diallo, who has just confirmed her language and time zone. */
const AWA = { name: "Awa Diallo", email: "awa@atelier-lumiere.fr" };

/** What FinMiseEnRouteOrganisation and FinMiseEnRouteAdresse show typed in. */
const FILLED: OrganizationDraft = {
  name: "Atelier Lumière",
  slug: "atelier-lumiere",
  slugTouched: false,
  language: "fr",
  logo: null,
};

const TAKEN = "atelier-lumiere";
const SUGGESTION = "atelier-lumiere-paris";

/** A check without an API: one address is taken, and the demo asks for the answer. */
function checkWithout(taken: boolean) {
  return async (slug: string): Promise<SlugCheck> =>
    taken && slug === TAKEN
      ? { slug, status: "taken", suggestion: SUGGESTION }
      : { slug, status: "free", suggestion: null };
}

/**
 * /dev/organization, development only: the step without an API, to compare with FinMiseEnRouteOrganisation
 * (`?state=free`, the default: filled in, the address free), FinMiseEnRouteAdresse (`?state=taken`: the address is
 * taken, with its suggestion) and, for the browser tests, `?state=empty` (nothing typed; `atelier-lumiere` is taken).
 * `?fail=1` makes the creation fail.
 */
export function OrganizationPage() {
  const query = new URLSearchParams(window.location.search);
  const state = query.get("state");
  return (
    <OrganizationStep
      person={AWA}
      ownerLocale="fr-FR"
      initial={state === "empty" ? undefined : FILLED}
      checkSlug={checkWithout(state === "taken" || state === "empty")}
      onCreate={async () => {
        if (query.get("fail")) throw new Error("refused");
        document.title = "created";
      }}
      onBack={() => {
        document.title = "back";
      }}
    />
  );
}
