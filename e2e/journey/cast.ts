/**
 * The people of the journey, one cast per project so that both runs share one database without meeting: the same story
 * (an agency, a booking portal, a designer, a client) with its own addresses and its own organization name.
 */
export interface Cast {
  readonly organization: string;
  readonly project: string;
  readonly awa: { readonly email: string; readonly name: string };
  readonly lea: { readonly email: string; readonly name: string };
  readonly marie: {
    readonly email: string;
    readonly name: string;
    readonly company: string;
  };
}

export const CASTS: Readonly<Record<string, Cast>> = {
  "english-toronto": {
    organization: "Lumière Studio",
    project: "Booking portal",
    awa: { email: "awa@lumiere-studio.test", name: "Awa Diallo" },
    lea: { email: "lea@lumiere-studio.test", name: "Léa Martin" },
    marie: { email: "marie@salon-lumiere.test", name: "Marie Lefèvre", company: "Salon Lumière" },
  },
  french: {
    organization: "Atelier Lumière",
    project: "Portail de réservation",
    awa: { email: "awa@atelier-lumiere.test", name: "Awa Diallo" },
    lea: { email: "lea@atelier-lumiere.test", name: "Léa Martin" },
    marie: {
      email: "marie@salon-lumiere-fr.test",
      name: "Marie Lefèvre",
      company: "Salon Lumière Paris",
    },
  },
};

/** The cast of the framing journey (`framing.spec.ts`), which runs on its own database. */
export const FRAMING_CAST: Cast = {
  organization: "Atelier Lumière",
  project: "Portail de réservation",
  awa: { email: "awa@atelier-lumiere.test", name: "Awa Diallo" },
  lea: { email: "lea@atelier-lumiere.test", name: "Léa Martin" },
  marie: {
    email: "marie@salon-lumiere.test",
    name: "Marie Lefèvre",
    company: "Salon Lumière",
  },
};

/** The cast of the validation journey (`validation.spec.ts`, KO-509), which runs on its own database too. */
export const VALIDATION_CAST: Cast = FRAMING_CAST;

/** The cast of the versions journey (`versions.spec.ts`, KO-609), which runs on its own database too. */
export const VERSIONS_CAST: Cast = FRAMING_CAST;

/** The cast of the design journey (`design.spec.ts`, KO-711), which runs on its own database too. */
export const DESIGN_CAST: Cast = FRAMING_CAST;

/** The cast of the mockups journey (`mockups.spec.ts`, KO-811), which runs on its own database too. */
export const MOCKUPS_CAST: Cast = FRAMING_CAST;

/** The cast of the deliverables journey (`deliverables.spec.ts`, KO-1312), which runs on its own database too. */
export const DELIVERABLES_CAST: Cast = FRAMING_CAST;

/** The cast of the tickets journey (`tickets.spec.ts`, KO-913), which runs on its own database too. */
export const TICKETS_CAST: Cast = FRAMING_CAST;

/** The developer of the tickets journey, whose coding agent takes a ticket (KO-913). */
export const MOUSSA = { email: "moussa@atelier-lumiere.test", name: "Moussa Keita" } as const;

/** The cast of the acceptance journey (`acceptance.spec.ts`, KO-1013), which runs on its own database too. */
export const ACCEPTANCE_CAST: Cast = FRAMING_CAST;

/** The developer of the acceptance journey, who plays a scenario no test carries (KO-1013). */
export const KARIM = { email: "karim@atelier-lumiere.test", name: "Karim Benali" } as const;
