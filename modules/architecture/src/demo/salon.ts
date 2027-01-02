/**
 * The salon's architecture, on boards DaArchi to DaArchiDecision: 3 people and 8 components in the 4 layers, following
 * the technique's stack (`modules/technical/src/demo/salon.ts`), the 12 exchanges between them, 4 decisions with the
 * options set aside, the 3 flows of v0.1.0 drawn as sequences, and the summary Marie reads. The seed writes it; the
 * tests read it. A component names the Data tables it owns (`modules/data/src/demo/salon.ts`) and the features it
 * serves.
 */

export const SALON_LAYERS = [
  { id: "utilisateurs", title: "Utilisateurs", description: "Qui se sert du site" },
  { id: "applications", title: "Applications", description: "Ce que l’on ouvre" },
  { id: "services", title: "Services", description: "Ce qui travaille derrière" },
  {
    id: "donnees",
    title: "Données et services externes",
    description: "Où tout est rangé, et ce qui vient d’ailleurs",
  },
] as const;

type Kind = "person" | "app" | "service" | "store" | "queue" | "ext";

interface SalonComponent {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  readonly kind: Kind;
  readonly role: string;
  readonly technology?: string;
  readonly owns?: readonly string[];
  readonly serves?: readonly string[];
  readonly links: readonly { to: string; label: string; async?: true }[];
}

export const SALON_COMPONENTS: readonly SalonComponent[] = [
  {
    id: "cliente",
    group: "utilisateurs",
    title: "Cliente",
    kind: "person",
    role: "Réserve depuis son téléphone",
    links: [{ to: "site", label: "HTTPS" }],
  },
  {
    id: "employee",
    group: "utilisateurs",
    title: "Employée",
    kind: "person",
    role: "Consulte son agenda du jour",
    links: [{ to: "espace", label: "HTTPS" }],
  },
  {
    id: "gerante",
    group: "utilisateurs",
    title: "Gérante",
    kind: "person",
    role: "Tient les horaires, l’équipe et les prestations",
    links: [{ to: "espace", label: "HTTPS" }],
  },
  {
    id: "site",
    group: "applications",
    title: "Site de réservation",
    kind: "app",
    role: "Le site public où les clientes choisissent une prestation, un créneau, et paient l’acompte. Pensé d’abord pour le téléphone.",
    technology: "React + Vite",
    serves: ["F-001", "F-003", "F-004", "F-007", "F-008"],
    links: [{ to: "api", label: "contrat typé" }],
  },
  {
    id: "espace",
    group: "applications",
    title: "Espace du salon",
    kind: "app",
    role: "L’espace de l’équipe du salon : agenda du jour, fermetures, horaires, équipe. Même application que le site, sur /salon.",
    technology: "React + Vite",
    serves: ["F-015", "F-017", "F-018", "F-019"],
    links: [{ to: "api", label: "contrat typé" }],
  },
  {
    id: "api",
    group: "services",
    title: "API",
    kind: "service",
    role: "Le cœur du site : applique les règles de réservation, garde les créneaux, encaisse les acomptes par Stripe et planifie les rappels.",
    technology: "Hono + oRPC",
    owns: [
      "clientes",
      "consentements",
      "rendez_vous",
      "creneaux",
      "fermetures",
      "prestations",
      "categories",
      "employees",
      "horaires",
      "acomptes",
      "remboursements",
    ],
    serves: [
      "F-001",
      "F-003",
      "F-004",
      "F-007",
      "F-008",
      "F-009",
      "F-015",
      "F-017",
      "F-018",
      "F-019",
    ],
    links: [
      { to: "stripe", label: "crée, rembourse" },
      { to: "base", label: "SQL" },
      { to: "taches", label: "planifie", async: true },
    ],
  },
  {
    id: "taches",
    group: "services",
    title: "Tâches de fond",
    kind: "queue",
    role: "Ce qui tourne sans personne : le rappel SMS de la veille à 18 h, le ménage des créneaux bloqués, l’effacement après 3 ans.",
    technology: "pg-boss",
    owns: ["rappels_sms"],
    serves: ["F-011"],
    links: [
      { to: "base", label: "file pg-boss" },
      { to: "brevo", label: "SMS la veille" },
    ],
  },
  {
    id: "stripe",
    group: "donnees",
    title: "Stripe",
    kind: "ext",
    role: "Encaisse les acomptes et les rembourse. Aucune carte ne passe par le site.",
    technology: "Stripe Checkout",
    serves: ["F-008", "F-009"],
    links: [{ to: "api", label: "webhook", async: true }],
  },
  {
    id: "base",
    group: "donnees",
    title: "PostgreSQL",
    kind: "store",
    role: "Toutes les tables du modèle de données, et la file des tâches de fond.",
    technology: "PostgreSQL 16",
    links: [{ to: "sauvegardes", label: "chaque nuit", async: true }],
  },
  {
    id: "brevo",
    group: "donnees",
    title: "Brevo",
    kind: "ext",
    role: "Envoie les SMS de rappel et les e-mails de connexion.",
    technology: "Brevo",
    serves: ["F-011"],
    links: [],
  },
  {
    id: "sauvegardes",
    group: "donnees",
    title: "Sauvegardes",
    kind: "ext",
    role: "Une copie chiffrée de la base, chaque nuit, gardée 30 jours hors du serveur.",
    technology: "Cloudflare R2",
    links: [],
  },
];

interface SalonDecision {
  readonly id: string;
  readonly title: string;
  readonly status: "accepted";
  readonly context: string;
  readonly decision: string;
  /** One consequence a line: `+ ` a gain, `- ` a cost. */
  readonly consequences: string;
  readonly alternatives: readonly { option: string; reason: string }[];
  readonly plain: string;
  readonly components: readonly string[];
}

/** One decision per settled choice that shapes the schema, each with the options set aside and its words for Marie. */
export const SALON_DECISIONS: readonly SalonDecision[] = [
  {
    id: "ADR-001",
    title: "Une seule API typée pour le site et l’espace du salon",
    status: "accepted",
    context:
      "Le site des clientes et l’espace du salon lisent et écrivent les mêmes réservations. Deux serveurs feraient deux fois les mêmes règles, avec le risque qu’elles divergent.",
    decision:
      "Une seule API, au contrat typé et généré depuis la fiche technique. Le site et l’espace du salon l’appellent tous les deux.",
    consequences: [
      "+ Une règle de réservation n’existe qu’à un endroit",
      "+ Le contrat casse à la compilation, pas en production",
      "- Un changement de contrat touche les deux applications à la fois",
    ].join("\n"),
    alternatives: [
      {
        option: "Deux API séparées",
        reason: "Les règles de réservation seraient écrites deux fois",
      },
      {
        option: "Accès direct à la base depuis l’espace",
        reason: "Aucune règle ne serait vérifiée",
      },
    ],
    plain:
      "Le site et votre espace passent par le même moteur : ce que vous voyez dans l’agenda est toujours ce que vos clientes ont réservé.",
    components: ["site", "espace", "api"],
  },
  {
    id: "ADR-002",
    title: "Les tâches de fond dans PostgreSQL, avec pg-boss",
    status: "accepted",
    context:
      "Le site doit envoyer un SMS la veille de chaque rendez-vous, libérer les créneaux bloqués sans paiement et effacer les données après 3 ans. Il faut une file de tâches fiable, sans ajouter de serveur à surveiller sur le VPS de l’agence.",
    decision:
      "Les tâches vivent dans PostgreSQL, gérées par pg-boss. L’API les planifie dans la même transaction que la réservation ; les Tâches de fond les exécutent.",
    consequences: [
      "+ Une réservation et son rappel sont enregistrés ensemble, ou pas du tout",
      "+ Rien de plus à héberger ni à sauvegarder",
      "- La base porte un peu plus de charge (quelques centaines de tâches par jour)",
      "- Si un jour le volume explose, il faudra une vraie file (Redis, SQS)",
    ].join("\n"),
    alternatives: [
      {
        option: "Redis + BullMQ",
        reason: "Un serveur de plus à héberger, surveiller et sauvegarder",
      },
      {
        option: "Cron sur le serveur",
        reason: "Pas de reprise si le serveur redémarre pendant l’envoi",
      },
    ],
    plain:
      "Les rappels SMS partent même si le serveur redémarre : ils sont enregistrés avec le rendez-vous.",
    components: ["api", "taches", "base"],
  },
  {
    id: "ADR-003",
    title: "Le paiement chez Stripe, aucune carte chez nous",
    status: "accepted",
    context: "Le salon encaisse un acompte de 10 € à la réservation et doit pouvoir le rendre.",
    decision:
      "Stripe Checkout encaisse ; le site garde seulement la référence du paiement. La confirmation arrive par webhook.",
    consequences: [
      "+ Aucune donnée de carte à protéger",
      "+ 3-D Secure inclus",
      "- Frais Stripe par paiement",
    ].join("\n"),
    alternatives: [
      { option: "Paiement sur place", reason: "Ne réduit pas les rendez-vous non honorés" },
    ],
    plain: "Les cartes de vos clientes ne passent jamais par votre site.",
    components: ["api", "stripe"],
  },
  {
    id: "ADR-004",
    title: "Les SMS par Brevo",
    status: "accepted",
    context:
      "Un SMS de rappel la veille, en France, au meilleur prix avec une bonne délivrabilité.",
    decision: "Brevo envoie les SMS et les e-mails de connexion.",
    consequences: [
      "+ Prix et délivrabilité en France",
      "+ Un seul fournisseur pour les SMS et les e-mails",
      "- Dépendance à un fournisseur",
    ].join("\n"),
    alternatives: [{ option: "Twilio", reason: "Plus cher en France" }],
    plain: "Les rappels partent par un service français reconnu.",
    components: ["taches", "brevo"],
  },
];

interface SalonStep {
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly async?: true;
  readonly reply?: true;
  readonly branch?: string;
}

interface SalonFlow {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly steps: readonly SalonStep[];
}

const PAID = "Paiement réussi";
const REFUSED = "Paiement refusé";

export const SALON_FLOWS: readonly SalonFlow[] = [
  {
    id: "reserver",
    title: "Réserver un créneau",
    description:
      "De la cliente qui choisit un créneau au rendez-vous confirmé, ou au créneau libéré.",
    steps: [
      { from: "cliente", to: "site", label: "Choisit une prestation et un créneau" },
      { from: "site", to: "api", label: "rdv.create (créneau, prestation)" },
      { from: "api", to: "base", label: "Bloque le créneau 10 min" },
      { from: "api", to: "stripe", label: "Crée le paiement de l’acompte" },
      { from: "stripe", to: "site", label: "Page de paiement", reply: true },
      { from: "cliente", to: "stripe", label: "Paie 10 €" },
      { from: "stripe", to: "api", label: "Webhook : paiement réussi", async: true, branch: PAID },
      { from: "api", to: "base", label: "Confirme le rendez-vous", branch: PAID },
      {
        from: "api",
        to: "taches",
        label: "Planifie le rappel (veille, 18 h)",
        async: true,
        branch: PAID,
      },
      { from: "site", to: "cliente", label: "Rendez-vous confirmé", reply: true, branch: PAID },
      {
        from: "stripe",
        to: "api",
        label: "Webhook : paiement refusé",
        async: true,
        branch: REFUSED,
      },
      { from: "api", to: "base", label: "Libère le créneau", branch: REFUSED },
      {
        from: "site",
        to: "cliente",
        label: "Paiement refusé, créneau libéré",
        reply: true,
        branch: REFUSED,
      },
    ],
  },
  {
    id: "annuler",
    title: "Annuler un rendez-vous",
    description: "La cliente annule depuis le lien de son rappel ; l’acompte lui est rendu.",
    steps: [
      { from: "cliente", to: "site", label: "Ouvre le lien d’annulation" },
      { from: "site", to: "api", label: "rdv.cancel (lien)" },
      { from: "api", to: "base", label: "Annule et libère le créneau" },
      { from: "api", to: "stripe", label: "Rembourse l’acompte" },
      { from: "site", to: "cliente", label: "Annulation confirmée", reply: true },
    ],
  },
  {
    id: "rappel",
    title: "Rappel de la veille",
    description: "La veille à 18 h, chaque cliente reçoit son rappel avec le lien d’annulation.",
    steps: [
      { from: "taches", to: "base", label: "Rendez-vous de demain, non annulés" },
      { from: "taches", to: "brevo", label: "Envoie le SMS", async: true },
      { from: "brevo", to: "cliente", label: "SMS avec le lien d’annulation", async: true },
      { from: "taches", to: "base", label: "Note le rappel envoyé" },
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
      text: "Le site et ses données sont sur le serveur de l’agence, avec une copie chiffrée chaque nuit.",
    },
  ],
} as const;
