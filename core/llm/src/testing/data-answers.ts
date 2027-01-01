/**
 * The simulated answer to Koklo proposing the data model (KO-1305, `data.propose`, `trace.purpose` `koklo-draft`), so the
 * development stack, the journeys and the API's tests propose without a key: the salon's 6 tables in 4 domains (boards
 * FinDonnees*), in French like the rest of the demo world, each with why Koklo proposes it. "Complet" adds the 3 sample
 * sets. The module's checks pass: every reference names a table proposed with it.
 */

/** The phrase of the Data module's instructions (`modules/data/src/agent/instructions.ts`) the fake recognises. */
export const DATA_INSTRUCTIONS_MARK = "You propose the data model of a web product";

interface Field {
  readonly name: string;
  readonly type: string;
  readonly primary: boolean;
  readonly required: boolean;
  readonly note: string;
  readonly reference: string;
  readonly personal: boolean;
}

const field = (
  name: string,
  type: string,
  required: boolean,
  more: Partial<Pick<Field, "note" | "reference" | "personal">> = {},
): Field => ({
  name,
  type,
  primary: false,
  required,
  note: "",
  reference: "",
  personal: false,
  ...more,
});
const key = (): Field => ({ ...field("id", "uuid", true), primary: true });
const ref = (name: string, table: string, required = true, note = ""): Field =>
  field(name, "uuid", required, { reference: table, note });

const table = (
  id: string,
  group: string,
  title: string,
  role: string,
  why: string,
  sources: string[],
  fields: Field[],
  relations: { target: string; cardinality: string }[] = [],
) => ({ id, group, why, title, role, fields, relations, sources });

const TABLES = [
  table(
    "rendez_vous",
    "reservations",
    "Rendez-vous",
    "Un rendez-vous pris par une cliente",
    "La réservation en ligne (F-004 à F-008) enregistre chaque rendez-vous pris.",
    ["F-004", "F-007", "F-008"],
    [
      key(),
      ref("cliente_id", "clientes"),
      ref("creneau_id", "creneaux"),
      ref("prestation_id", "prestations"),
      ref("employee_id", "employees", false, "Si la cliente a choisi"),
      field("statut", "text", true, { note: "confirmé, annulé, honoré, absent" }),
      field("rappel_envoye_le", "timestamp", false, { note: "Rempli par le rappel SMS" }),
      field("cree_le", "timestamp", true),
    ],
    [
      { target: "clientes", cardinality: "n-1" },
      { target: "creneaux", cardinality: "n-1" },
      { target: "prestations", cardinality: "n-1" },
      { target: "employees", cardinality: "n-1" },
    ],
  ),
  table(
    "creneaux",
    "reservations",
    "Créneaux",
    "Les plages ouvertes à la réservation",
    "« Choix du créneau » montre les heures libres de chaque employée (F-005).",
    ["F-005"],
    [
      key(),
      ref("employee_id", "employees"),
      field("debut", "timestamp", true),
      field("fin", "timestamp", true),
    ],
    [{ target: "employees", cardinality: "n-1" }],
  ),
  table(
    "clientes",
    "clientes",
    "Clientes",
    "Une cliente du salon",
    "« Vos coordonnées » demande nom, téléphone et e-mail, sans compte (F-007).",
    ["F-007"],
    [
      key(),
      field("prenom", "text", true, { note: "Pour le SMS", personal: true }),
      field("nom", "text", true, { personal: true }),
      field("telephone", "text", true, { note: "Sensible, chiffré", personal: true }),
      field("email", "text", false, { note: "Sensible", personal: true }),
      field("cree_le", "timestamp", true),
    ],
  ),
  table(
    "prestations",
    "salon",
    "Prestations",
    "Ce que le salon propose",
    "La liste des prestations, avec leur durée et leur prix (F-001, F-002).",
    ["F-001", "F-002"],
    [
      key(),
      field("nom", "text", true),
      field("duree_min", "integer", true, { note: "En minutes" }),
      field("prix_cents", "integer", true, { note: "En centimes" }),
      field("acompte_cents", "integer", true, { note: "1 000 = 10 €" }),
    ],
  ),
  table(
    "employees",
    "salon",
    "Employées",
    "Les personnes qui reçoivent les clientes",
    "La cliente peut choisir son employée, et l’agenda est tenu par employée (F-006, F-023).",
    ["F-006", "F-023"],
    [
      key(),
      field("prenom", "text", true, { personal: true }),
      field("role", "text", true, { note: "gérante ou coiffeuse" }),
      field("actif", "boolean", true),
    ],
  ),
  table(
    "acomptes",
    "paiements",
    "Acomptes",
    "L’acompte payé à la réservation",
    "L’acompte de 10 € est payé par Stripe à la réservation (F-016).",
    ["F-016"],
    [
      key(),
      ref("rendez_vous_id", "rendez_vous"),
      field("montant_cents", "integer", true),
      field("stripe_paiement", "text", true, { note: "Référence Stripe, jamais la carte" }),
    ],
    [{ target: "rendez_vous", cardinality: "1-1" }],
  ),
];

const DOMAINS = [
  {
    id: "reservations",
    title: "Réservations",
    description: "Les rendez-vous et les créneaux libres",
  },
  { id: "clientes", title: "Clientes", description: "Les personnes qui réservent" },
  { id: "salon", title: "Salon", description: "Ce que le salon propose, et qui y travaille" },
  { id: "paiements", title: "Paiements", description: "Les acomptes payés en ligne" },
];

const SAMPLES = [
  {
    id: "demo",
    why: "Pour essayer le site avec un salon qui ressemble au vrai.",
    title: "Salon de démo",
    content: "12 prestations, 3 employées, 40 rendez-vous",
    purpose: "Essais et recette",
    tables: ["prestations", "employees", "creneaux", "clientes", "rendez_vous"],
  },
  {
    id: "charge",
    why: "Le samedi est complet : l’agenda doit tenir.",
    title: "Semaine chargée",
    content: "400 rendez-vous, samedi complet",
    purpose: "Tests de charge",
    tables: ["creneaux", "clientes", "rendez_vous"],
  },
  {
    id: "limites",
    why: "Les noms accentués et les numéros étrangers cassent souvent les formulaires.",
    title: "Cas limites",
    content: "Noms accentués, numéros étrangers, minuit",
    purpose: "Tests automatiques",
    tables: ["clientes", "creneaux", "acomptes"],
  },
];

/** The salon's data model as Koklo answers it: "Complet" adds the sample sets. */
export function dataModelAnswer(system: string): Record<string, unknown> {
  const complete = system.includes('Depth: "Complet"');
  return {
    sections: {
      tables: { groups: DOMAINS, items: TABLES },
      samples: { items: complete ? SAMPLES : [] },
    },
    leftOut: [
      {
        title: "Historique des modifications",
        reason: "Utile plus tard, pour savoir qui a déplacé un rendez-vous.",
      },
      ...(complete ? [] : [{ title: "Jeux d’exemple", reason: "Ils viennent avec « Complet »." }]),
    ],
  };
}
