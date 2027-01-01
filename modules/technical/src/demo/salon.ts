/**
 * The salon's technique of boards FinTechnique and FinTechniqueEnv: 8 choices in 4 roles' families, 6 requirements in 3
 * categories, 3 environments, and the summary Marie reads (board FinMarieTechnique). The seed writes it; the tests and
 * the board comparison read it.
 */

export const SALON_STACK_GROUPS = [
  { id: "interface", title: "Interface", description: "Ce que voient les clientes et le salon" },
  { id: "serveur", title: "Serveur", description: "L’API et les tâches de fond" },
  { id: "donnees", title: "Données", description: "Où tout est rangé" },
  { id: "externes", title: "Services externes", description: "Ce que le site utilise ailleurs" },
] as const;

export const SALON_REQUIREMENT_GROUPS = [
  { id: "performance", title: "Performance", description: "La vitesse" },
  { id: "disponibilite", title: "Disponibilité", description: "Le site répond" },
  { id: "accessibilite", title: "Accessibilité", description: "Pour tout le monde" },
] as const;

export const SALON_CHOICES = [
  {
    id: "reservation",
    group: "interface",
    role: "Site de réservation",
    status: "chosen",
    choice: "React + Vite",
    why: "Rapide sur téléphone, un seul code",
  },
  {
    id: "salon",
    group: "interface",
    role: "Espace du salon",
    status: "chosen",
    choice: "React + Vite",
    why: "La même application, sur /salon",
  },
  {
    id: "api",
    group: "serveur",
    role: "API",
    status: "chosen",
    choice: "Hono + oRPC",
    why: "Contrat typé, généré depuis la fiche",
  },
  {
    id: "taches",
    group: "serveur",
    role: "Tâches",
    status: "chosen",
    choice: "pg-boss",
    why: "Les rappels SMS de la veille",
  },
  {
    id: "base",
    group: "donnees",
    role: "Base",
    status: "chosen",
    choice: "PostgreSQL 16",
    why: "Fiable, et les tâches y vivent aussi",
  },
  {
    id: "sms",
    group: "externes",
    role: "SMS",
    status: "chosen",
    choice: "Brevo",
    why: "Tranché le 5 févr. : prix et délivrabilité en France",
  },
  {
    id: "paiement",
    group: "externes",
    role: "Paiement",
    status: "chosen",
    choice: "Stripe",
    why: "Aucune carte chez nous",
  },
  {
    id: "hebergement",
    group: "externes",
    role: "Hébergement",
    status: "chosen",
    choice: "VPS + Dokploy",
    why: "Le VPS de l’agence, déploiement par tag",
  },
] as const;

/** The SMS still to settle while the technique is framed (`technical-salon`): `À trancher` between two options. */
export const SALON_OPEN_SMS = {
  id: "sms",
  group: "externes",
  role: "SMS",
  status: "open",
  options: ["Brevo", "Twilio"],
  why: "Le prix et la délivrabilité en France décideront",
} as const;

export const SALON_REQUIREMENTS = [
  {
    id: "NFR-001",
    group: "performance",
    title: "Choix du créneau s’affiche vite sur téléphone",
    target: "Moins de 2 s en 4G",
  },
  {
    id: "NFR-002",
    group: "performance",
    title: "Plusieurs clientes réservent en même temps",
    target: "100 à la fois",
  },
  {
    id: "NFR-003",
    group: "disponibilite",
    title: "Le site est en ligne",
    target: "99,5 % par mois",
  },
  {
    id: "NFR-004",
    group: "disponibilite",
    title: "Les données sont sauvegardées",
    target: "Chaque nuit, 30 jours",
  },
  {
    id: "NFR-005",
    group: "accessibilite",
    title: "Le parcours de réservation est accessible",
    target: "RGAA, niveau AA",
  },
  {
    id: "NFR-006",
    group: "accessibilite",
    title: "Tout se fait au clavier",
    target: "Vérifié en recette",
  },
] as const;

export const SALON_ENVIRONMENTS = [
  {
    id: "dev",
    title: "Développement",
    address: "localhost:5173",
    deployment: "Sur le poste, non suivi",
    dataSet: "Jeu « Cas limites »",
    secrets: [],
    notes: "Clés de test seulement",
  },
  {
    id: "recette",
    title: "Recette",
    address: "recette.salon-lumiere.fr",
    deployment: "À chaque fusion sur develop",
    dataSet: "Jeu « Salon de démo »",
    secrets: ["STRIPE_KEY", "BREVO_KEY", "DATABASE_URL"],
    notes: "STRIPE_KEY en mode test",
  },
  {
    id: "prod",
    title: "Production",
    address: "reserver.salon-lumiere.fr",
    deployment: "Au tag vX.Y.Z, après la recette signée",
    dataSet: "Les vraies, sauvegardées chaque nuit",
    secrets: ["STRIPE_KEY", "BREVO_KEY", "DATABASE_URL"],
  },
] as const;

/** When the technique of boards FinTechnique* was frozen for v0.1.0 (`Figé le 6 févr.`). */
export const salonFrozenAt = (year = 2027) => `${year}-02-06T10:00:00.000Z`;

/**
 * The plain-language summary Marie reads in her `Votre projet` (board FinMarieTechnique), as Koklo wrote it when the
 * technique was frozen.
 */
export const SALON_SUMMARY = {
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
