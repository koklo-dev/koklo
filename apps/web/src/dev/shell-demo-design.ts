import type { ModuleHost } from "@koklo/shell";

/**
 * The Design module's reads for /dev/shell (KO-701): `?open=design` opens its window on board FinDesign, Marie having
 * validated the design system on 3 February and the list of 14 screens on the 4th; `&design=empty` before anything is
 * proposed, with the client's logo place; `&design=proposed` on the design system Koklo has just proposed, to review
 * (board FinDesignProposition, KO-702), the window opening on its page; `accepted`, `sent` and `change` after it
 * (KO-703, below). `design.proposeSystem` and `design.dismissSystem` act in memory: proposing again answers the same system after a short wait, so the progress shows.
 * The window's other pages are placeholders until KO-704+.
 */
export type DesignDemo = "overview" | "empty" | "proposed" | "accepted" | "sent" | "change";

const DEMOS: readonly DesignDemo[] = ["empty", "proposed", "accepted", "sent", "change"];

/**
 * `&design=accepted` (KO-703): the proposal accepted by Léa, to send to Marie (board FinDesignPropositionAcceptee);
 * `sent`, sent to Marie on 4 February; `change`, Marie asked for a change the next morning. "Accepter" and "Envoyer à
 * Marie" act in memory.
 */
export const designDemoOf = (value: string | null): DesignDemo =>
  DEMOS.find((demo) => demo === value) ?? "overview";

/** The page the Design window opens on for a demo. */
export const designDemoAt = (demo: DesignDemo): string | undefined =>
  demo === "overview" || demo === "empty" ? undefined : "/system";

/** Where the reviewed system stands in a demo (KO-703). */
type Review = "proposed" | "accepted" | "sent" | "change";

const LEA = { by: "lea", name: "Léa Martin", at: "2027-02-04T09:00:00Z" };
const AWA = { by: "awa", name: "Awa Diallo", at: "2027-02-04T11:00:00Z" };
const CHANGE = {
  id: "00000000-0000-4000-8000-000000000703",
  text: "Le rose poudré est un peu pâle : pouvez-vous le rendre plus soutenu ?",
  at: "2027-02-05T08:30:00Z",
  author: "Marie Lefèvre",
  revision: 1,
  open: true,
};

/** The system of a demo as `design.system` gives it: Koklo's proposal, accepted by Léa, sent by Awa. */
function reviewedSystem(review: Review) {
  const system = proposedSystem();
  if (review === "proposed") return system;
  return {
    ...system,
    state: "accepted",
    accepted: LEA,
    sent: review === "accepted" ? null : AWA,
  };
}

const COLORS = [
  { name: "Prune", value: "#4A2545", usage: "Repris du logo du salon" },
  { name: "Rose poudré", value: "#F3D9D6", usage: "Fonds de sélection" },
  { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
  { name: "Or", value: "#C08A3E", usage: "Petits détails" },
  { name: "Encre", value: "#1D1B1F", usage: "Texte" },
];

const component = (name: string, role: string, tokens: string[], states: string[]) => ({
  name,
  role,
  tokens,
  states,
});

/** The design system of board FinDesignProposition, as `design.system` gives it. */
function proposedSystem() {
  return {
    revision: 1,
    state: "proposed",
    proposed: koklo("2027-02-03T09:12:00Z"),
    accepted: null as typeof LEA | null,
    sent: null as typeof AWA | null,
    validated: null,
    colors: COLORS,
    typography: {
      titles: {
        font: "Fraunces",
        fallback: "Georgia",
        weight: 400,
        sizes: { phone: 28, desktop: 32 },
        lineHeight: 1.15,
      },
      text: {
        font: "Inter",
        fallback: "system-ui",
        weight: 400,
        sizes: { phone: 15, desktop: 16 },
        lineHeight: 1.5,
      },
    },
    components: [
      component("Bouton principal", "L’action de l’écran", ["Prune", "Crème"], ["pressed"]),
      component("Bouton secondaire", "Une action de plus, moins forte", ["Prune"], ["pressed"]),
      component("Champ de saisie", "Ce que la cliente écrit", ["Encre"], ["error"]),
      component("Case à cocher", "Accepter, recevoir un rappel", ["Prune"], ["checked"]),
      component("Puce de jour", "Le jour du rendez-vous", ["Rose poudré"], ["selected"]),
      component("Bouton d’heure", "Un créneau libre", ["Prune"], ["selected"]),
      component("Barre d’étapes", "Où en est la réservation", ["Prune"], ["current"]),
      component("Carte de prestation", "Une prestation, sa durée, son prix", ["Or"], []),
    ],
    why: [
      "Le prune vient du logo que Marie a déposé avec l’idée.",
      "Un titre avec empattement donne le ton d’un salon, le texte reste très lisible.",
      "Téléphone d’abord : 8 clientes sur 10 réservent depuis leur téléphone (idée, page « Pour qui »).",
      "8 composants suffisent pour les 28 fonctionnalités de v0.1.0.",
    ],
    sample: { title: "Choisissez un créneau", text: "Coupe femme · 45 min · 38 €" },
    basis: { logo: true, features: 28 },
  };
}

const koklo = (at: string) => ({ by: "koklo", name: null, at });
const marie = (at: string) => ({ by: "marie", name: "Marie Lefèvre", at });

function overview(demo: DesignDemo, logo: string | null, proposed: boolean, review: Review) {
  if (demo === "empty" || (demo !== "overview" && !proposed)) {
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
  if (demo !== "overview") {
    const system = reviewedSystem(review);
    return {
      ...validatedOverview(logo),
      system: {
        state: system.state,
        proposed: system.proposed,
        accepted: system.accepted,
        sent: system.sent,
        validated: null,
        revision: 1,
        colors: COLORS.map(({ name, value }) => ({ name, value })),
        changeRequested: review === "change",
      },
      list: null,
      screens: { total: 14, validated: 0, withClient: 0, toReview: 0 },
      client: null,
    };
  }
  return validatedOverview(logo);
}

/** Board FinDesign's overview: the system and the list validated by Marie, 3 screens on 14. */
function validatedOverview(logo: string | null) {
  return {
    canWrite: true,
    empty: false,
    system: {
      state: "validated",
      proposed: koklo("2027-01-31T10:00:00Z"),
      accepted: koklo("2027-02-01T10:00:00Z"),
      sent: koklo("2027-02-01T10:00:00Z"),
      validated: marie("2027-02-03T10:00:00Z"),
      revision: 2,
      colors: [
        { name: "Prune", value: "#4A2545" },
        { name: "Rose poudré", value: "#F3D9D6" },
        { name: "Crème", value: "#FBF6F1" },
        { name: "Or", value: "#C08A3E" },
        { name: "Encre", value: "#1D1B1F" },
      ],
      changeRequested: false,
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
      sent: null,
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

/**
 * Answers `design.overview`, `design.system`, `design.setLogo`, `design.proposeSystem`, `design.dismissSystem`,
 * `design.acceptSystem` and `design.sendSystem` (kept in memory) for the demo project.
 */
export function withDemoDesign(host: ModuleHost, demo: DesignDemo): ModuleHost {
  let logo: string | null = null;
  let proposed = demo !== "overview" && demo !== "empty";
  let review: Review = demo === "overview" || demo === "empty" ? "proposed" : demo;
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
      const answer = (value: unknown) => Promise.resolve(value as Output);
      if (operation === "design.overview") return answer(overview(demo, logo, proposed, review));
      if (operation === "design.system") {
        if (demo === "overview") return host.call<Output>(operation, input);
        return answer({
          canWrite: true,
          system: proposed ? reviewedSystem(review) : null,
          client: "Marie",
          changes: review === "change" ? [CHANGE] : [],
        });
      }
      if (operation === "design.acceptSystem") {
        review = "accepted";
        return answer({ system: reviewedSystem(review) });
      }
      if (operation === "design.sendSystem") {
        review = "sent";
        return answer({ sentAt: AWA.at, client: "Marie" });
      }
      if (operation === "design.proposeSystem") {
        // Koklo takes a moment, as a model run does, so the progress shows.
        return new Promise<Output>((resolve) =>
          setTimeout(() => {
            proposed = true;
            resolve({ system: proposedSystem(), supportsProposed: false, notices: [] } as Output);
          }, 1500),
        );
      }
      if (operation === "design.dismissSystem") {
        proposed = false;
        return answer({ dismissed: true });
      }
      if (operation === "design.setLogo") {
        logo = (input as { logo: string | null }).logo;
        return answer({ logo });
      }
      return host.call<Output>(operation, input);
    },
  };
}
