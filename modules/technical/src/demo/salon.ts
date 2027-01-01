/**
 * The salon's technique of boards FinTechnique, FinTechniqueApi, FinTechniqueOperation and FinTechniqueEnv: 8 choices in
 * 4 roles' families, 8 operations of the API in 4 zones, 6 requirements in 3 categories, 3 environments, and the summary Marie reads (board FinMarieTechnique). The seed writes it; the tests and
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

/** The API's zones (board FinTechniqueApi). */
export const SALON_API_GROUPS = [
  { id: "creneaux", title: "Créneaux", description: "Voir ce qui est libre" },
  { id: "rendez-vous", title: "Rendez-vous", description: "Après la réservation" },
  { id: "paiement", title: "Paiement", description: "L’acompte" },
  { id: "salon", title: "Salon", description: "L’espace du salon" },
] as const;

/**
 * The salon's 8 operations (boards FinTechniqueApi and FinTechniqueOperation): their call, who calls them, their input and
 * output fields linked to the Data deliverable's fields (`rendez_vous.creneau_id`), and the features that call them.
 * The opening hours have no Data table: their fields carry their own type.
 */
export const SALON_OPERATIONS = [
  {
    id: "cre.list",
    group: "creneaux",
    title: "Lister les créneaux libres",
    call: "GET /creneaux",
    who: "Cliente",
    access: "read",
    input: [
      { name: "prestation_id", field: "prestations.id" },
      { name: "employee_id", field: "employees.id", required: false },
    ],
    output: [
      { name: "id", field: "creneaux.id" },
      { name: "debut", field: "creneaux.debut" },
      { name: "fin", field: "creneaux.fin" },
      { name: "employee_id", field: "creneaux.employee_id" },
    ],
    features: ["F-004"],
  },
  {
    id: "rdv.create",
    group: "creneaux",
    title: "Réserver un créneau",
    call: "POST /rendez-vous",
    who: "Cliente",
    access: "write",
    input: [
      { name: "creneau_id", field: "rendez_vous.creneau_id" },
      { name: "prestation_id", field: "rendez_vous.prestation_id" },
      { name: "employee_id", field: "rendez_vous.employee_id" },
      { name: "prenom", field: "clientes.prenom" },
      { name: "nom", field: "clientes.nom" },
      { name: "telephone", field: "clientes.telephone" },
      { name: "email", field: "clientes.email" },
    ],
    output: [
      { name: "id", field: "rendez_vous.id" },
      { name: "statut", field: "rendez_vous.statut" },
    ],
    features: ["F-005", "F-006", "F-007"],
  },
  {
    id: "rdv.get",
    group: "rendez-vous",
    title: "Voir un rendez-vous",
    call: "GET /rendez-vous/:id",
    who: "Cliente",
    access: "read",
    input: [{ name: "id", field: "rendez_vous.id" }],
    output: [
      { name: "id", field: "rendez_vous.id" },
      { name: "statut", field: "rendez_vous.statut" },
      { name: "debut", field: "creneaux.debut" },
      { name: "prestation", field: "prestations.nom" },
    ],
    features: ["F-008"],
  },
  {
    id: "rdv.cancel",
    group: "rendez-vous",
    title: "Annuler un rendez-vous",
    call: "POST /rendez-vous/:id/annuler",
    who: "Cliente",
    access: "write",
    input: [{ name: "id", field: "rendez_vous.id" }],
    output: [{ name: "statut", field: "rendez_vous.statut" }],
    features: ["F-010"],
  },
  {
    id: "acompte.create",
    group: "paiement",
    title: "Payer l’acompte",
    call: "POST /acomptes",
    who: "Cliente",
    access: "write",
    input: [{ name: "rendez_vous_id", field: "acomptes.rendez_vous_id" }],
    output: [
      { name: "id", field: "acomptes.id" },
      { name: "montant_cents", field: "acomptes.montant_cents" },
      { name: "paiement_url", type: "text", note: "La page de paiement Stripe" },
    ],
    features: ["F-016"],
  },
  {
    id: "stripe.hook",
    group: "paiement",
    title: "Recevoir la confirmation Stripe",
    call: "POST /webhooks/stripe",
    who: "Stripe",
    access: "write",
    input: [
      { name: "stripe_paiement", field: "acomptes.stripe_paiement" },
      { name: "statut", type: "text", note: "paye ou refuse" },
    ],
    output: [],
    features: ["F-016"],
  },
  {
    id: "agenda.get",
    group: "salon",
    title: "Voir l’agenda du jour",
    call: "GET /salon/agenda",
    who: "Employée",
    access: "read",
    input: [{ name: "jour", type: "date" }],
    output: [
      { name: "id", field: "rendez_vous.id" },
      { name: "debut", field: "creneaux.debut" },
      { name: "cliente", field: "clientes.prenom" },
      { name: "prestation", field: "prestations.nom" },
    ],
    features: ["F-023"],
  },
  {
    id: "horaires.set",
    group: "salon",
    title: "Changer les horaires",
    call: "PUT /salon/horaires",
    who: "Gérante",
    access: "write",
    input: [
      { name: "jour", type: "integer", note: "1 = lundi" },
      { name: "ouverture", type: "time" },
      { name: "fermeture", type: "time" },
    ],
    output: [],
    features: ["F-001"],
  },
] as const;

/** One of the salon's operations, its lists copied (the demo's are read only). */
export const salonOperation = (operation: (typeof SALON_OPERATIONS)[number]) => ({
  ...operation,
  input: operation.input.map((field) => ({ ...field })),
  output: operation.output.map((field) => ({ ...field })),
  features: [...operation.features],
});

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
