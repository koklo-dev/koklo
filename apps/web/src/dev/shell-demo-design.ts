import type { ModuleHost } from "@koklo/shell";

/**
 * The Design module's reads for /dev/shell (KO-701): `?open=design` opens its window on board FinDesign, Marie having
 * validated the design system on 3 February and the list of 14 screens on the 4th; `&design=empty` before anything is
 * proposed, with the client's logo place. The window's pages other than the overview are placeholders until KO-704+.
 */
export type DesignDemo = "overview" | "empty";

export const designDemoOf = (value: string | null): DesignDemo =>
  value === "empty" ? "empty" : "overview";

const koklo = (at: string) => ({ by: "koklo", name: null, at });
const marie = (at: string) => ({ by: "marie", name: "Marie Lefèvre", at });

function overview(demo: DesignDemo, logo: string | null) {
  if (demo === "empty") {
    return {
      canWrite: true,
      empty: true,
      system: null,
      supports: [],
      list: null,
      screens: { total: 0, validated: 0, withClient: 0, toReview: 0 },
      journeys: [],
      version: "0.1.0",
      frozenFor: null,
      client: null,
      logo,
    };
  }
  return {
    canWrite: true,
    empty: false,
    system: {
      state: "validated",
      proposed: koklo("2027-01-31T10:00:00Z"),
      accepted: koklo("2027-02-01T10:00:00Z"),
      validated: marie("2027-02-03T10:00:00Z"),
      revision: 2,
      colors: [
        { name: "Prune", value: "#4A2545" },
        { name: "Rose poudré", value: "#F3D9D6" },
        { name: "Crème", value: "#FBF6F1" },
        { name: "Or", value: "#C08A3E" },
        { name: "Encre", value: "#1D1B1F" },
      ],
    },
    supports: [
      { id: "phone", priority: "first", width: 390, clientValidates: true },
      { id: "desktop", priority: "then", width: 1280, clientValidates: true },
      { id: "tablet", priority: "excluded", width: 834, clientValidates: false },
    ],
    list: {
      state: "validated",
      proposed: koklo("2027-02-03T10:00:00Z"),
      accepted: koklo("2027-02-04T10:00:00Z"),
      validated: marie("2027-02-04T10:00:00Z"),
    },
    screens: { total: 14, validated: 3, withClient: 1, toReview: 1 },
    journeys: [
      { id: "P-resa", title: "Réserver", count: 7 },
      { id: "P-apres", title: "Après la réservation", count: 2 },
      { id: "P-salon", title: "Espace du salon", count: 5 },
    ],
    version: "0.1.0",
    frozenFor: null,
    client: "Marie",
    logo,
  };
}

/** Answers `design.overview` and `design.setLogo` (kept in memory) for the demo project. */
export function withDemoDesign(host: ModuleHost, demo: DesignDemo): ModuleHost {
  let logo: string | null = null;
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
      const answer = (value: unknown) => Promise.resolve(value as Output);
      if (operation === "design.overview") return answer(overview(demo, logo));
      if (operation === "design.setLogo") {
        logo = (input as { logo: string | null }).logo;
        return answer({ logo });
      }
      return host.call<Output>(operation, input);
    },
  };
}
