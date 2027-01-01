/**
 * The salon's API as Koklo proposes it with the technique (KO-1309, `technical.propose`): 8 operations in 4 zones (board
 * FinTechniqueApi), each field linked to the Data deliverable's field it carries (`rendez_vous.creneau_id`), the fields
 * of their own typed, and the features that call each one.
 */

/** A field of an operation as Koklo writes it: the Data field it carries, else its own type. */
const data = (name: string, field: string, required = true) => ({
  name,
  field,
  type: "",
  required,
});
const own = (name: string, type: string, required = true) => ({ name, field: "", type, required });

/** An operation as Koklo writes it (KO-1309). */
const operation = (
  id: string,
  group: string,
  title: string,
  call: string,
  who: string,
  why: string,
  fields: {
    input: ReturnType<typeof data>[];
    output: ReturnType<typeof data>[];
    features: string[];
  },
) => ({
  id,
  group,
  why,
  title,
  call,
  who,
  access: call.startsWith("GET ") ? "read" : "write",
  ...fields,
});

export const API_GROUPS = [
  { id: "creneaux", title: "Créneaux", description: "Voir ce qui est libre" },
  { id: "rendez-vous", title: "Rendez-vous", description: "Après la réservation" },
  { id: "paiement", title: "Paiement", description: "L’acompte" },
  { id: "salon", title: "Salon", description: "L’espace du salon" },
];

export const OPERATIONS = [
  operation(
    "cre.list",
    "creneaux",
    "Lister les créneaux libres",
    "GET /creneaux",
    "Cliente",
    "La cliente voit ce qui est libre (F-004).",
    {
      input: [data("prestation_id", "prestations.id"), data("employee_id", "employees.id", false)],
      output: [
        data("id", "creneaux.id"),
        data("debut", "creneaux.debut"),
        data("fin", "creneaux.fin"),
        data("employee_id", "creneaux.employee_id"),
      ],
      features: ["F-004"],
    },
  ),
  operation(
    "rdv.create",
    "creneaux",
    "Réserver un créneau",
    "POST /rendez-vous",
    "Cliente",
    "La cliente réserve sans compte (F-005 à F-007).",
    {
      input: [
        data("creneau_id", "rendez_vous.creneau_id"),
        data("prestation_id", "rendez_vous.prestation_id"),
        data("employee_id", "rendez_vous.employee_id", false),
        data("prenom", "clientes.prenom"),
        data("nom", "clientes.nom"),
        data("telephone", "clientes.telephone"),
        data("email", "clientes.email", false),
      ],
      output: [data("id", "rendez_vous.id"), data("statut", "rendez_vous.statut")],
      features: ["F-005", "F-006", "F-007"],
    },
  ),
  operation(
    "rdv.get",
    "rendez-vous",
    "Voir un rendez-vous",
    "GET /rendez-vous/:id",
    "Cliente",
    "La confirmation montre le rendez-vous (F-008).",
    {
      input: [data("id", "rendez_vous.id")],
      output: [
        data("id", "rendez_vous.id"),
        data("statut", "rendez_vous.statut"),
        data("debut", "creneaux.debut"),
        data("prestation", "prestations.nom"),
      ],
      features: ["F-008"],
    },
  ),
  operation(
    "rdv.cancel",
    "rendez-vous",
    "Annuler un rendez-vous",
    "POST /rendez-vous/:id/annuler",
    "Cliente",
    "Le lien du SMS annule jusqu’à 2 h avant (F-010).",
    {
      input: [data("id", "rendez_vous.id")],
      output: [data("statut", "rendez_vous.statut")],
      features: ["F-010"],
    },
  ),
  operation(
    "acompte.create",
    "paiement",
    "Payer l’acompte",
    "POST /acomptes",
    "Cliente",
    "L’acompte de 10 € est payé en ligne (F-016).",
    {
      input: [data("rendez_vous_id", "acomptes.rendez_vous_id")],
      output: [
        data("id", "acomptes.id"),
        data("montant_cents", "acomptes.montant_cents"),
        own("paiement_url", "text"),
      ],
      features: ["F-016"],
    },
  ),
  operation(
    "stripe.hook",
    "paiement",
    "Recevoir la confirmation Stripe",
    "POST /webhooks/stripe",
    "Stripe",
    "Stripe confirme le paiement de l’acompte (F-016).",
    {
      input: [data("stripe_paiement", "acomptes.stripe_paiement"), own("statut", "text")],
      output: [],
      features: ["F-016"],
    },
  ),
  operation(
    "agenda.get",
    "salon",
    "Voir l’agenda du jour",
    "GET /salon/agenda",
    "Employée",
    "L’équipe voit sa journée (F-023).",
    {
      input: [own("jour", "date")],
      output: [
        data("id", "rendez_vous.id"),
        data("debut", "creneaux.debut"),
        data("cliente", "clientes.prenom"),
        data("prestation", "prestations.nom"),
      ],
      features: ["F-023"],
    },
  ),
  operation(
    "horaires.set",
    "salon",
    "Changer les horaires",
    "PUT /salon/horaires",
    "Gérante",
    "La gérante ouvre et ferme le salon (F-001).",
    {
      input: [own("jour", "integer"), own("ouverture", "time"), own("fermeture", "time")],
      output: [],
      features: ["F-001"],
    },
  ),
];
