import type { DataFieldInput } from "../domain/tables.ts";

/**
 * The salon's data model of boards FinDonnees, FinDonneesTables, FinDonneesGroupe, FinDonneesTable and FinDonneesYaml:
 * 6 tables (31 fields) in 4 domains, and 3 sample sets. The seed writes it; the tests and the board comparison read it.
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
    id: "reservations",
    title: "Réservations",
    description: "Les rendez-vous et les créneaux libres",
  },
  { id: "clientes", title: "Clientes", description: "Les personnes qui réservent" },
  { id: "salon", title: "Salon", description: "Ce que le salon propose, et qui y travaille" },
  { id: "paiements", title: "Paiements", description: "Les acomptes payés en ligne" },
] as const;

export const SALON_TABLES = [
  {
    id: "rendez_vous",
    group: "reservations",
    title: "Rendez-vous",
    role: "Un rendez-vous pris par une cliente",
    fields: [
      key(),
      ref("cliente_id", "clientes"),
      ref("creneau_id", "creneaux"),
      ref("prestation_id", "prestations"),
      ref("employee_id", "employees", false, "Si la cliente a choisi"),
      field("statut", "text", true, { note: "confirmé, annulé, honoré, absent" }),
      field("rappel_envoye_le", "timestamp", false, { note: "Rempli par le rappel SMS" }),
      field("cree_le", "timestamp", true),
    ],
    relations: [
      { target: "clientes", cardinality: "n-1" },
      { target: "creneaux", cardinality: "n-1" },
      { target: "prestations", cardinality: "n-1" },
      { target: "employees", cardinality: "n-1" },
    ],
  },
  {
    id: "creneaux",
    group: "reservations",
    title: "Créneaux",
    role: "Les plages ouvertes à la réservation",
    fields: [
      key(),
      ref("employee_id", "employees"),
      field("debut", "timestamp", true),
      field("fin", "timestamp", true),
    ],
    relations: [{ target: "employees", cardinality: "n-1" }],
  },
  {
    id: "clientes",
    group: "clientes",
    title: "Clientes",
    role: "Une cliente du salon",
    fields: [
      key(),
      field("prenom", "text", true, { note: "Pour le SMS", personal: true }),
      field("nom", "text", true, { personal: true }),
      field("telephone", "text", true, { note: "Sensible, chiffré", personal: true }),
      field("email", "text", false, { note: "Sensible", personal: true }),
      field("cree_le", "timestamp", true),
    ],
    relations: [],
  },
  {
    id: "prestations",
    group: "salon",
    title: "Prestations",
    role: "Ce que le salon propose",
    fields: [
      key(),
      field("nom", "text", true),
      field("duree_min", "integer", true, { note: "En minutes" }),
      field("prix_cents", "integer", true, { note: "En centimes" }),
      field("acompte_cents", "integer", true, { note: "1 000 = 10 €" }),
    ],
    relations: [],
  },
  {
    id: "employees",
    group: "salon",
    title: "Employées",
    role: "Les personnes qui reçoivent les clientes",
    fields: [
      key(),
      field("prenom", "text", true, { personal: true }),
      field("role", "text", true, { note: "gérante ou coiffeuse" }),
      field("actif", "boolean", true),
    ],
    relations: [],
  },
  {
    id: "acomptes",
    group: "paiements",
    title: "Acomptes",
    role: "L’acompte payé à la réservation",
    fields: [
      key(),
      ref("rendez_vous_id", "rendez_vous"),
      field("montant_cents", "integer", true),
      field("stripe_paiement", "text", true, { note: "Référence Stripe, jamais la carte" }),
    ],
    relations: [{ target: "rendez_vous", cardinality: "1-1" }],
  },
] as const satisfies readonly {
  id: string;
  group: string;
  title: string;
  role: string;
  fields: readonly Field[];
  relations: readonly { target: string; cardinality: string }[];
}[];

export const SALON_SAMPLES = [
  {
    id: "demo",
    title: "Salon de démo",
    content: "12 prestations, 3 employées, 40 rendez-vous",
    purpose: "Essais et recette",
    tables: ["prestations", "employees", "creneaux", "clientes", "rendez_vous"],
  },
  {
    id: "charge",
    title: "Semaine chargée",
    content: "400 rendez-vous, samedi complet",
    purpose: "Tests de charge",
    tables: ["creneaux", "clientes", "rendez_vous"],
  },
  {
    id: "limites",
    title: "Cas limites",
    content: "Noms accentués, numéros étrangers, minuit",
    purpose: "Tests automatiques",
    tables: ["clientes", "creneaux", "acomptes"],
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
