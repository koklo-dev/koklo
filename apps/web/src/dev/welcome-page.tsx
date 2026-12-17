import { ChooseOrganizationView, WelcomeView } from "../account/welcome-screen.tsx";

/** The boards' person: Awa Diallo, who has just made her account. */
const AWA = { name: "Awa Diallo", email: "awa@atelier-lumiere.fr" };

/** Her two organizations on FinConnexionRetour. */
const ORGANIZATIONS = [
  {
    id: "lumiere-1",
    name: "Atelier Lumière",
    role: "owner",
    projectCount: 3,
    // Yesterday, whatever the day: the board says "ouvert hier".
    lastOpenedAt: new Date(Date.now() - 24 * 3_600_000).toISOString(),
  },
  { id: "nord-1", name: "Studio Nord", role: "dev", projectCount: 1, lastOpenedAt: null },
] as const;

/**
 * /dev/welcome, development only: the two screens without an API, to compare with the boards FinConnexionBienvenue
 * (`?state=first`, the default) and FinConnexionRetour (`?state=back`).
 */
export function WelcomePage() {
  const query = new URLSearchParams(window.location.search);
  const nothing = () => undefined;
  if (query.get("state") === "back") {
    return (
      <ChooseOrganizationView
        person={AWA}
        organizations={ORGANIZATIONS}
        onPick={nothing}
        onOtherAddress={nothing}
      />
    );
  }
  return <WelcomeView person={AWA} onStart={nothing} />;
}
