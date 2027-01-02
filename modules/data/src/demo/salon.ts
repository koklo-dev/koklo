import type { DataFieldInput } from "../domain/tables.ts";

/**
 * The salon's data model of boards DaDonnees* (and FinDonneesTables, FinDonneesGroupe, FinDonneesTable, FinDonneesYaml):
 * 12 tables (63 fields) in 5 domains, with 13 links, and 3 sample sets. The seed writes it; the tests and the board
 * comparison read it.
 */

type Field = DataFieldInput;

const key = (): Field => ({
  name: "id",
  type: "uuid",
  primary: true,
  required: true,
  personal: false,
});
const field = (
  name: string,
  type: Field["type"],
  required: boolean,
  more: Partial<Pick<Field, "note" | "reference" | "personal">> = {},
): Field => ({ name, type, required, personal: false, ...more });
const ref = (name: string, table: string, required = true, note?: string): Field =>
  field(name, "uuid", required, { reference: table, ...(note ? { note } : {}) });

export const SALON_DOMAINS = [
  {
    id: "clientes",
    title: "Clientes",
    description: "Les personnes qui réservent, et ce qu’elles acceptent",
  },
  {
    id: "reservations",
    title: "Réservations",
    description: "Les rendez-vous, les créneaux libres et les fermetures",
  },
  { id: "salon", title: "Salon", description: "Ce que le salon propose, et qui y travaille" },
  { id: "messages", title: "Messages", description: "Les rappels envoyés aux clientes" },
  { id: "paiements", title: "Paiements", description: "Les acomptes payés en ligne, et rendus" },
] as const;

const enumField = (name: string, values: readonly string[], note: string): Field => ({
  ...field(name, "enum", true, { note }),
  values,
});

export const SALON_TABLES = [
  {
    id: "clientes",
    group: "clientes",
    title: "Clientes",
    role: "Une cliente du salon.",
    fields: [
      key(),
      field("prenom", "text", true, { note: "Pour le SMS", personal: true }),
      field("nom", "text", true, { personal: true }),
      field("telephone", "text", true, { note: "Chiffré, format E.164", personal: true }),
      field("email", "text", false, { note: "Facultatif", personal: true }),
      field("cree_le", "timestamp", true),
    ],
    relations: [],
    sources: ["F-004", "F-011"],
  },
  {
    id: "consentements",
    group: "clientes",
    title: "Consentements",
    role: "Ce que la cliente accepte de recevoir, et quand.",
    fields: [
      key(),
      ref("cliente_id", "clientes"),
      enumField("canal", ["sms", "email"], "sms ou email"),
      field("donne_le", "timestamp", true),
      field("retire_le", "timestamp", false, { note: "Vide tant qu’il tient" }),
    ],
    relations: [{ target: "clientes", cardinality: "n-1" }],
    sources: ["F-011"],
  },
  {
    id: "rendez_vous",
    group: "reservations",
    title: "Rendez-vous",
    role: "Un rendez-vous pris par une cliente, pour une prestation, sur un créneau.",
    fields: [
      key(),
      ref("cliente_id", "clientes"),
      ref("creneau_id", "creneaux", true, "Un créneau, un rendez-vous"),
      ref("prestation_id", "prestations"),
      ref("employee_id", "employees", false, "Si la cliente a choisi"),
      enumField(
        "statut",
        ["confirme", "annule", "honore", "absent"],
        "confirmé, annulé, honoré, absent",
      ),
      field("lien_annulation", "text", true, { note: "Long, à usage unique" }),
      field("rappel_envoye_le", "timestamp", false, { note: "Rempli par le rappel" }),
      field("cree_le", "timestamp", true),
    ],
    relations: [
      { target: "clientes", cardinality: "n-1" },
      { target: "creneaux", cardinality: "1-1" },
      { target: "prestations", cardinality: "n-1" },
      { target: "employees", cardinality: "n-1" },
    ],
    sources: ["F-004", "F-007", "F-015", "R-002"],
  },
  {
    id: "creneaux",
    group: "reservations",
    title: "Créneaux",
    role: "Une plage ouverte à la réservation.",
    fields: [
      key(),
      ref("employee_id", "employees"),
      field("debut", "timestamp", true),
      field("fin", "timestamp", true),
    ],
    relations: [{ target: "employees", cardinality: "n-1" }],
    sources: ["F-003"],
  },
  {
    id: "fermetures",
    group: "reservations",
    title: "Fermetures",
    role: "Un congé, un jour férié, un créneau bloqué.",
    fields: [
      key(),
      ref("employee_id", "employees", false, "Vide = tout le salon"),
      field("debut", "timestamp", true),
      field("fin", "timestamp", true),
      field("motif", "text", false),
    ],
    relations: [{ target: "employees", cardinality: "n-1" }],
    sources: ["F-017"],
  },
  {
    id: "employees",
    group: "salon",
    title: "Employées",
    role: "Les personnes qui reçoivent les clientes.",
    fields: [
      key(),
      field("prenom", "text", true, { personal: true }),
      enumField("role", ["gerante", "coiffeuse"], "gérante ou coiffeuse"),
      field("email", "text", true, { note: "Pour le lien de connexion", personal: true }),
      field("actif", "boolean", true),
    ],
    relations: [{ target: "prestations", cardinality: "n-n" }],
    sources: ["F-015", "F-019"],
  },
  {
    id: "horaires",
    group: "salon",
    title: "Horaires",
    role: "Les heures d’ouverture de chaque employée, jour par jour.",
    fields: [
      key(),
      ref("employee_id", "employees"),
      field("jour", "integer", true, { note: "1 = lundi" }),
      field("ouverture", "time", true),
      field("fermeture", "time", true),
    ],
    relations: [{ target: "employees", cardinality: "n-1" }],
    sources: ["F-018"],
  },
  {
    id: "prestations",
    group: "salon",
    title: "Prestations",
    role: "Ce que le salon propose, avec son prix et sa durée.",
    fields: [
      key(),
      ref("categorie_id", "categories"),
      field("nom", "text", true),
      field("duree_min", "integer", true, { note: "En minutes" }),
      field("prix_cents", "integer", true, { note: "En centimes" }),
      field("acompte_cents", "integer", true, { note: "1 000 = 10 €" }),
      field("active", "boolean", true),
    ],
    relations: [{ target: "categories", cardinality: "n-1" }],
    sources: ["F-001", "F-004"],
  },
  {
    id: "categories",
    group: "salon",
    title: "Catégories",
    role: "Coupe, couleur, soin : pour ranger les prestations.",
    fields: [key(), field("nom", "text", true), field("ordre", "integer", true)],
    relations: [],
    sources: ["F-001"],
  },
  {
    id: "rappels_sms",
    group: "messages",
    title: "Rappels SMS",
    role: "Chaque SMS envoyé la veille, et ce qu’il est devenu.",
    fields: [
      key(),
      ref("rendez_vous_id", "rendez_vous"),
      field("envoye_le", "timestamp", true),
      enumField("statut", ["envoye", "echoue"], "envoyé ou échoué"),
      field("brevo_id", "text", false, { note: "Référence Brevo" }),
    ],
    relations: [{ target: "rendez_vous", cardinality: "n-1" }],
    sources: ["F-011"],
  },
  {
    id: "acomptes",
    group: "paiements",
    title: "Acomptes",
    role: "L’acompte payé à la réservation.",
    fields: [
      key(),
      ref("rendez_vous_id", "rendez_vous"),
      field("montant_cents", "integer", true),
      field("stripe_paiement", "text", true, { note: "Référence, jamais la carte" }),
      field("paye_le", "timestamp", false),
    ],
    relations: [{ target: "rendez_vous", cardinality: "1-1" }],
    sources: ["F-008"],
  },
  {
    id: "remboursements",
    group: "paiements",
    title: "Remboursements",
    role: "Un acompte rendu, sur la carte d’origine.",
    fields: [
      key(),
      ref("acompte_id", "acomptes"),
      field("montant_cents", "integer", true),
      field("rembourse_le", "timestamp", true),
    ],
    relations: [{ target: "acomptes", cardinality: "n-1" }],
    sources: ["F-009"],
  },
] as const satisfies readonly {
  id: string;
  group: string;
  title: string;
  role: string;
  fields: readonly Field[];
  relations: readonly { target: string; cardinality: string }[];
  sources: readonly string[];
}[];

export const SALON_SAMPLES = [
  {
    id: "demo",
    title: "Salon de démo",
    content: "12 prestations, 3 employées, 40 rendez-vous sur 2 semaines",
    purpose: "Recette et essais de Marie",
    tables: [
      "categories",
      "prestations",
      "employees",
      "horaires",
      "creneaux",
      "clientes",
      "rendez_vous",
    ],
  },
  {
    id: "charge",
    title: "Semaine chargée",
    content: "400 rendez-vous, samedi complet, 20 annulations",
    purpose: "Tests de charge",
    tables: ["creneaux", "clientes", "rendez_vous", "acomptes", "remboursements"],
  },
  {
    id: "limites",
    title: "Cas limites",
    content: "Noms accentués, numéros étrangers, créneaux à minuit",
    purpose: "Tests automatiques",
    tables: ["clientes", "creneaux", "acomptes", "rappels_sms"],
  },
] as const;

/** When the Data deliverable was frozen for v0.1.0 on the boards: 6 Feb. (UTC, the demo's zone), as the Design. */
export const salonFrozenAt = (year = 2027) => `${year}-02-06T10:00:00.000Z`;

/**
 * The plain-language summary Marie reads in her `Votre projet` (board FinMarieDonnees, KO-1307), as Koklo wrote it when
 * the Data was frozen.
 */
export const SALON_SUMMARY = {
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
