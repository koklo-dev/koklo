import { ChooseOrganizationView, WelcomeView } from "../account/welcome-screen.tsx";

/** The boards' person: Awa Diallo, who has just made her account. */
const AWA = { name: "Awa Diallo", email: "awa@atelier-lumiere.fr" };

/** Her two organizations on FinConnexionRetour. */
const ORGANIZATIONS = [
  { id: "lumiere", name: "Atelier Lumière", role: "owner", projectCount: 3 },
  { id: "nord", name: "Studio Nord", role: "dev", projectCount: 1 },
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
