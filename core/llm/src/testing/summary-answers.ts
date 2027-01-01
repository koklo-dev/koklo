/**
 * The simulated answers to Koklo writing a deliverable's plain-language summary for the client (KO-1307,
 * `<module>.writeSummary`, `trace.purpose` `koklo-draft`), so the development stack, the journeys and the API's tests
 * write it without a key: Marie's words of boards FinMarieDonnees and FinMarieTechnique, and of the architecture, in French like the rest of the
 * demo world.
 */

/** The first words of the Kit's frame of every summary (`core/kit/src/deliverable-summary.ts`). */
export const SUMMARY_INSTRUCTIONS_MARK = "You write the plain-language summary of one deliverable";
/** The phrase of the Data module's summary instructions (`modules/data/src/agent/summary.ts`). */
export const DATA_SUMMARY_MARK = "The deliverable is the data model";
/** The phrase of the Technical module's summary instructions (`modules/technical/src/agent/summary.ts`, KO-1308). */
export const TECHNICAL_SUMMARY_MARK = "The deliverable is the technical stack";
/** The phrase of the Architecture module's summary instructions (`modules/architecture/src/agent/summary.ts`, KO-1310). */
export const ARCHITECTURE_SUMMARY_MARK = "The deliverable is the architecture";

/** Board FinMarieDonnees: what the site keeps about her customers, and what it does not. */
export const DATA_SUMMARY_ANSWER = {
  lead: "Ce que le site garde sur vos clientes, et ce qu’il ne garde pas.",
  points: [
    {
      title: "Ce qui est gardé",
      text: "Le nom, le téléphone, l’e-mail et les rendez-vous de chaque cliente.",
    },
    {
      title: "Ce qui ne l’est jamais",
      text: "Les cartes bancaires : le paiement passe par Stripe, pas par le site.",
    },
    { title: "Où", text: "Sur des serveurs en France, sauvegardés chaque nuit." },
    { title: "Combien de temps", text: "Une cliente sans rendez-vous depuis 3 ans est effacée." },
  ],
} as const;

/** Board FinMarieTechnique: how her site is built and put online. */
export const TECHNICAL_SUMMARY_ANSWER = {
  lead: "Comment votre site est construit et mis en ligne.",
  points: [
    {
      title: "Un site, pas une application",
      text: "Il marche sur téléphone et sur ordinateur, sans rien à installer.",
    },
    { title: "Son adresse", text: "reserver.salon-lumiere.fr" },
    {
      title: "Une version de test d’abord",
      text: "Chaque nouveauté passe par recette.salon-lumiere.fr, où vous l’essayez avant la mise en ligne.",
    },
    {
      title: "Les services utilisés",
      text: "Stripe pour l’acompte, un service d’envoi pour les SMS de rappel.",
    },
  ],
} as const;

/** How her site is cut into parts, and what happens when a customer books (KO-1310, no board yet). */
export const ARCHITECTURE_SUMMARY_ANSWER = {
  lead: "Comment votre site est découpé, et ce qui se passe quand une cliente réserve.",
  points: [
    {
      title: "Deux portes, un seul site",
      text: "Vos clientes réservent d’un côté, votre équipe tient l’agenda de l’autre : c’est le même site.",
    },
    {
      title: "Une réservation, pas à pas",
      text: "La cliente choisit un créneau, paie l’acompte chez Stripe, puis le rendez-vous est enregistré.",
    },
    {
      title: "Le rappel part tout seul",
      text: "La veille, un SMS part vers chaque cliente sans que personne n’y pense.",
    },
    {
      title: "Tout chez l’agence",
      text: "Le site et ses données sont sur le serveur de l’agence, sauvegardés chaque nuit.",
    },
  ],
} as const;

/** The summary Koklo answers for the deliverable its instructions name. */
export function summaryAnswer(system: string): Record<string, unknown> {
  const answer = system.includes(TECHNICAL_SUMMARY_MARK)
    ? TECHNICAL_SUMMARY_ANSWER
    : system.includes(ARCHITECTURE_SUMMARY_MARK)
      ? ARCHITECTURE_SUMMARY_ANSWER
      : DATA_SUMMARY_ANSWER;
  return { lead: answer.lead, points: answer.points.map((point) => ({ ...point })) };
}
