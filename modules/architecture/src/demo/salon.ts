/**
 * The salon's architecture (no board yet, KO-1252): 10 components in the 4 layers, following the technique's stack
 * (`modules/technical/src/demo/salon.ts`), one decision per settled choice of that stack, the 3 flows of v0.1.0, and
 * the summary Marie reads. The seed writes it; the tests read it. Koklo's simulated proposal
 * (`core/llm/src/testing/architecture-answers.ts`) gives the same components and flows.
 */

export const SALON_LAYERS = [
  { id: "utilisateurs", title: "Utilisateurs", description: "Qui se sert du site" },
  { id: "applications", title: "Applications", description: "Ce que l’on ouvre" },
  { id: "services", title: "Services", description: "Ce qui travaille derrière" },
  {
    id: "donnees",
    title: "Données et externes",
    description: "Où tout est rangé, et ce qui vient d’ailleurs",
  },
] as const;

interface SalonComponent {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  readonly role: string;
  readonly technology?: string;
  readonly links: readonly { to: string; label: string; async?: true }[];
}

export const SALON_COMPONENTS: readonly SalonComponent[] = [
  {
    id: "clientes",
    group: "utilisateurs",
    title: "Clientes",
    role: "Réservent depuis leur téléphone",
    links: [{ to: "reservation", label: "Réservent, annulent" }],
  },
  {
    id: "equipe",
    group: "utilisateurs",
    title: "Équipe du salon",
    role: "Tient l’agenda et les prestations",
    links: [{ to: "salon", label: "Gère l’agenda" }],
  },
  {
    id: "reservation",
    group: "applications",
    title: "Site de réservation",
    role: "Choisir un créneau, payer l’acompte",
    technology: "React + Vite",
    links: [{ to: "api", label: "Appelle l’API" }],
  },
  {
    id: "salon",
    group: "applications",
    title: "Espace du salon",
    role: "L’agenda du jour, les clientes, les prestations",
    technology: "React + Vite",
    links: [{ to: "api", label: "Appelle l’API" }],
  },
  {
    id: "api",
    group: "services",
    title: "API",
    role: "Les règles de réservation, un contrat typé",
    technology: "Hono + oRPC",
    links: [
      { to: "base", label: "Lit et écrit" },
      { to: "stripe", label: "Crée le paiement de l’acompte" },
      { to: "taches", label: "Planifie le rappel", async: true },
    ],
  },
  {
    id: "taches",
    group: "services",
    title: "Tâches de fond",
    role: "Les rappels de la veille, sans personne",
    technology: "pg-boss",
    links: [
      { to: "base", label: "Lit les rendez-vous du lendemain" },
      { to: "sms", label: "Envoie le rappel", async: true },
    ],
  },
  {
    id: "base",
    group: "donnees",
    title: "Base de données",
    role: "Les 6 tables des Données, et la file des tâches",
    technology: "PostgreSQL 16",
    links: [],
  },
  {
    id: "stripe",
    group: "donnees",
    title: "Paiement",
    role: "Encaisse l’acompte de 10 €, aucune carte chez nous",
    technology: "Stripe",
    links: [{ to: "api", label: "Confirme le paiement", async: true }],
  },
  {
    id: "sms",
    group: "donnees",
    title: "Envoi de SMS",
    role: "Porte le rappel jusqu’au téléphone",
    technology: "Brevo",
    links: [{ to: "clientes", label: "Rappel de la veille", async: true }],
  },
  {
    id: "serveur",
    group: "donnees",
    title: "Serveur de l’agence",
    role: "Héberge le site, l’API, les tâches et la base",
    technology: "VPS + Dokploy",
    links: [],
  },
];

interface SalonDecision {
  readonly id: string;
  readonly title: string;
  readonly status: "accepted";
  readonly context: string;
  readonly decision: string;
  readonly consequences: string;
}

/** One decision per settled choice of the technique's stack (the site and the salon's space share React + Vite). */
export const SALON_DECISIONS: readonly SalonDecision[] = [
  {
    id: "ADR-001",
    title: "Une API typée dont le contrat est généré",
    status: "accepted",
    context: "Le site de réservation et l’espace du salon appellent les mêmes opérations.",
    decision:
      "L’API est écrite avec Hono + oRPC ; chaque contrat est généré depuis la fiche de l’opération.",
    consequences:
      "Aucun champ deviné par l’agent de code ; une opération change d’abord dans sa fiche.",
  },
  {
    id: "ADR-002",
    title: "PostgreSQL range tout",
    status: "accepted",
    context: "Six tables, des rendez-vous qui ne doivent jamais se perdre.",
    decision: "Une seule base PostgreSQL 16, sauvegardée chaque nuit.",
    consequences: "Un seul service de données à surveiller ; les tâches de fond y vivent aussi.",
  },
  {
    id: "ADR-003",
    title: "Hébergé sur le serveur de l’agence",
    status: "accepted",
    context: "L’agence héberge ses sites sur son serveur et déploie par tag.",
    decision:
      "Le site, l’API, les tâches et la base tournent sur le VPS de l’agence, avec Dokploy.",
    consequences: "Pas de facture d’hébergement en plus ; l’agence assure les sauvegardes.",
  },
  {
    id: "ADR-004",
    title: "L’acompte est payé chez Stripe",
    status: "accepted",
    context: "Un acompte de 10 € est demandé à la réservation.",
    decision: "Le paiement passe par Stripe, qui confirme par un webhook.",
    consequences:
      "Aucune carte bancaire chez nous ; une réservation attend la confirmation de Stripe.",
  },
  {
    id: "ADR-005",
    title: "Une seule application pour les clientes et le salon",
    status: "accepted",
    context: "Le site de réservation et l’espace du salon partagent l’agenda et les prestations.",
    decision: "Une application React + Vite, l’espace du salon sur /salon.",
    consequences: "Un seul code à maintenir ; l’espace du salon demande une connexion.",
  },
  {
    id: "ADR-006",
    title: "Les SMS partent par Brevo",
    status: "accepted",
    context: "Le rappel de la veille passe par un service d’envoi de SMS.",
    decision: "Brevo envoie les SMS, pour son prix et sa délivrabilité en France.",
    consequences:
      "Une clé d’API Brevo par environnement ; un SMS non délivré est visible chez Brevo.",
  },
  {
    id: "ADR-007",
    title: "Les tâches de fond vivent dans la base",
    status: "accepted",
    context: "Le rappel de la veille part sans que personne n’y pense.",
    decision: "Les tâches sont planifiées avec pg-boss, dans PostgreSQL.",
    consequences: "Pas de file de messages en plus ; une tâche ratée est rejouée.",
  },
];

interface SalonFlow {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly steps: readonly { from: string; to: string; label: string; async?: true }[];
}

export const SALON_FLOWS: readonly SalonFlow[] = [
  {
    id: "reserver",
    title: "Réserver un créneau avec acompte",
    description: "De la cliente qui choisit un créneau au rendez-vous enregistré.",
    steps: [
      { from: "clientes", to: "reservation", label: "Choisit un créneau" },
      { from: "reservation", to: "api", label: "POST /rendez-vous" },
      { from: "api", to: "stripe", label: "Crée le paiement de l’acompte" },
      { from: "stripe", to: "api", label: "Confirme le paiement", async: true },
      { from: "api", to: "base", label: "Enregistre le rendez-vous" },
      { from: "api", to: "taches", label: "Planifie le rappel de la veille", async: true },
    ],
  },
  {
    id: "rappel",
    title: "Rappel SMS la veille",
    description: "La veille à 18 h, chaque cliente reçoit son rappel.",
    steps: [
      { from: "taches", to: "base", label: "Lit les rendez-vous du lendemain" },
      { from: "taches", to: "sms", label: "Envoie le SMS", async: true },
      { from: "sms", to: "clientes", label: "Reçoit le rappel", async: true },
    ],
  },
  {
    id: "annuler",
    title: "Annulation",
    description: "La cliente annule depuis le lien de son rappel.",
    steps: [
      { from: "clientes", to: "reservation", label: "Annule depuis le lien" },
      { from: "reservation", to: "api", label: "POST /rendez-vous/:id/annuler" },
      { from: "api", to: "base", label: "Libère le créneau" },
      { from: "api", to: "stripe", label: "Rembourse l’acompte, plus de 24 h avant" },
      { from: "api", to: "taches", label: "Retire le rappel", async: true },
    ],
  },
];

/** When the salon's architecture was frozen for v0.1.0 (the same day as the technique). */
export const salonFrozenAt = (year = 2027) => `${year}-02-06T10:00:00.000Z`;

/** The plain-language summary Marie reads in her `Votre projet`, as Koklo wrote it when the architecture was frozen. */
export const SALON_SUMMARY = {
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
