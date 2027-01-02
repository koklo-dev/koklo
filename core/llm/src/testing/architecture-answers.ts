/**
 * The simulated answer to Koklo proposing the architecture (KO-1310, `architecture.propose`, `trace.purpose`
 * `koklo-draft`), so the development stack, the journeys and the API's tests propose without a key: the salon's 10
 * components in 4 layers following its stack, one decision per settled choice of the stack it was given (two roles
 * with the same choice share one; a role still to settle gets none), and the 3 flows of v0.1.0, in French like the rest
 * of the demo world, each with why Koklo proposes it. "Complet" adds monitoring.
 */

import { openRolesOf, settledChoicesOf } from "./architecture-prompt.ts";

export { openRolesOf, settledChoicesOf };

/** The phrase of the Architecture module's instructions (`modules/architecture/src/agent/instructions.ts`). */
export const ARCHITECTURE_INSTRUCTIONS_MARK = "You propose the architecture of a web product";

const LAYERS = [
  { id: "utilisateurs", title: "Utilisateurs", description: "Qui se sert du site" },
  { id: "applications", title: "Applications", description: "Ce que l’on ouvre" },
  { id: "services", title: "Services", description: "Ce qui travaille derrière" },
  {
    id: "donnees",
    title: "Données et services externes",
    description: "Où tout est rangé, et ce qui vient d’ailleurs",
  },
];

type Link = { to: string; label: string; async: boolean };
const link = (to: string, label: string, async = false): Link => ({ to, label, async });

// What each component is, so the schema draws the people, the database and the outside services as such.
const kindOf = (id: string, group: string) =>
  ({ utilisateurs: "person", applications: "app" })[group] ??
  { taches: "queue", base: "store" }[id] ??
  (group === "donnees" ? "ext" : "service");

const component = (
  id: string,
  group: string,
  title: string,
  role: string,
  technology: string,
  links: Link[],
  why: string,
) => ({ id, group, why, title, kind: kindOf(id, group), role, technology, links });
const COMPONENTS = [
  component(
    "clientes",
    "utilisateurs",
    "Clientes",
    "Réservent depuis leur téléphone",
    "",
    [link("reservation", "Réservent, annulent")],
    "Les clientes réservent en ligne (F-004 à F-008).",
  ),
  component(
    "equipe",
    "utilisateurs",
    "Équipe du salon",
    "Tient l’agenda et les prestations",
    "",
    [link("salon", "Gère l’agenda")],
    "L’équipe tient l’agenda du salon (F-023).",
  ),
  component(
    "reservation",
    "applications",
    "Site de réservation",
    "Choisir un créneau, payer l’acompte",
    "React + Vite",
    [link("api", "Appelle l’API")],
    "Le rôle « Site de réservation » de la stack.",
  ),
  component(
    "salon",
    "applications",
    "Espace du salon",
    "L’agenda du jour, les clientes, les prestations",
    "React + Vite",
    [link("api", "Appelle l’API")],
    "Le rôle « Espace du salon » de la stack.",
  ),
  component(
    "api",
    "services",
    "API",
    "Les règles de réservation, un contrat typé",
    "Hono + oRPC",
    [
      link("base", "Lit et écrit"),
      link("stripe", "Crée le paiement de l’acompte"),
      link("taches", "Planifie le rappel", true),
    ],
    "Le site et l’espace du salon appellent la même API.",
  ),
  component(
    "taches",
    "services",
    "Tâches de fond",
    "Les rappels de la veille, sans personne",
    "pg-boss",
    [link("base", "Lit les rendez-vous du lendemain"), link("sms", "Envoie le rappel", true)],
    "Le rappel de la veille (F-020) part sans personne.",
  ),
  component(
    "base",
    "donnees",
    "Base de données",
    "Les 6 tables des Données, et la file des tâches",
    "PostgreSQL 16",
    [],
    "Les 6 tables des Données y sont rangées.",
  ),
  component(
    "stripe",
    "donnees",
    "Paiement",
    "Encaisse l’acompte de 10 €, aucune carte chez nous",
    "Stripe",
    [link("api", "Confirme le paiement", true)],
    "L’acompte est payé en ligne (F-016).",
  ),
  component(
    "sms",
    "donnees",
    "Envoi de SMS",
    "Porte le rappel jusqu’au téléphone",
    "",
    [link("clientes", "Rappel de la veille", true)],
    "Le rappel de la veille passe par un service d’envoi.",
  ),
  component(
    "serveur",
    "donnees",
    "Serveur de l’agence",
    "Héberge le site, l’API, les tâches et la base",
    "VPS + Dokploy",
    [],
    "L’agence héberge ses sites sur son serveur.",
  ),
];

const MONITORING = component(
  "surveillance",
  "services",
  "Surveillance",
  "Prévient l’agence dès que le site ne répond plus",
  "Uptime Kuma",
  [link("reservation", "Vérifie toutes les minutes", true)],
  "Savoir que le site est tombé avant la première cliente.",
);

/** What Koklo writes of the decision for each choice it knows; another choice gets a plain decision. */
const DECISIONS: Readonly<
  Record<string, { title: string; context: string; decision: string; consequences: string }>
> = {
  "Hono + oRPC": {
    title: "Une API typée dont le contrat est généré",
    context: "Le site de réservation et l’espace du salon appellent les mêmes opérations.",
    decision:
      "L’API est écrite avec Hono + oRPC ; chaque contrat est généré depuis la fiche de l’opération.",
    consequences:
      "Aucun champ deviné par l’agent de code ; une opération change d’abord dans sa fiche.",
  },
  "PostgreSQL 16": {
    title: "PostgreSQL range tout",
    context: "Six tables, des rendez-vous qui ne doivent jamais se perdre.",
    decision: "Une seule base PostgreSQL 16, sauvegardée chaque nuit.",
    consequences: "Un seul service de données à surveiller ; les tâches de fond y vivent aussi.",
  },
  "VPS + Dokploy": {
    title: "Hébergé sur le serveur de l’agence",
    context: "L’agence héberge ses sites sur son serveur et déploie par tag.",
    decision:
      "Le site, l’API, les tâches et la base tournent sur le VPS de l’agence, avec Dokploy.",
    consequences: "Pas de facture d’hébergement en plus ; l’agence assure les sauvegardes.",
  },
  Stripe: {
    title: "L’acompte est payé chez Stripe",
    context: "Un acompte de 10 € est demandé à la réservation.",
    decision: "Le paiement passe par Stripe, qui confirme par un webhook.",
    consequences:
      "Aucune carte bancaire chez nous ; une réservation attend la confirmation de Stripe.",
  },
  "React + Vite": {
    title: "Une seule application pour les clientes et le salon",
    context: "Le site de réservation et l’espace du salon partagent l’agenda et les prestations.",
    decision: "Une application React + Vite, l’espace du salon sur /salon.",
    consequences: "Un seul code à maintenir ; l’espace du salon demande une connexion.",
  },
  Brevo: {
    title: "Les SMS partent par Brevo",
    context: "Le rappel de la veille passe par un service d’envoi de SMS.",
    decision: "Brevo envoie les SMS, pour son prix et sa délivrabilité en France.",
    consequences:
      "Une clé d’API Brevo par environnement ; un SMS non délivré est visible chez Brevo.",
  },
  "pg-boss": {
    title: "Les tâches de fond vivent dans la base",
    context: "Le rappel de la veille part sans que personne n’y pense.",
    decision: "Les tâches sont planifiées avec pg-boss, dans PostgreSQL.",
    consequences: "Pas de file de messages en plus ; une tâche ratée est rejouée.",
  },
};

type Step = { from: string; to: string; label: string; async: boolean };
const step = (from: string, to: string, label: string, async = false): Step => ({
  from,
  to,
  label,
  async,
});

const FLOWS = [
  {
    id: "reserver",
    why: "Le parcours de réservation avec acompte (F-004 à F-016).",
    title: "Réserver un créneau avec acompte",
    description: "De la cliente qui choisit un créneau au rendez-vous enregistré.",
    steps: [
      step("clientes", "reservation", "Choisit un créneau"),
      step("reservation", "api", "POST /rendez-vous"),
      step("api", "stripe", "Crée le paiement de l’acompte"),
      step("stripe", "api", "Confirme le paiement", true),
      step("api", "base", "Enregistre le rendez-vous"),
      step("api", "taches", "Planifie le rappel de la veille", true),
    ],
  },
  {
    id: "rappel",
    why: "Le rappel SMS de la veille (F-020).",
    title: "Rappel SMS la veille",
    description: "La veille à 18 h, chaque cliente reçoit son rappel.",
    steps: [
      step("taches", "base", "Lit les rendez-vous du lendemain"),
      step("taches", "sms", "Envoie le SMS", true),
      step("sms", "clientes", "Reçoit le rappel", true),
    ],
  },
  {
    id: "annuler",
    why: "L’annulation depuis le lien du rappel (F-009).",
    title: "Annulation",
    description: "La cliente annule depuis le lien de son rappel.",
    steps: [
      step("clientes", "reservation", "Annule depuis le lien"),
      step("reservation", "api", "POST /rendez-vous/:id/annuler"),
      step("api", "base", "Libère le créneau"),
      step("api", "stripe", "Rembourse l’acompte, plus de 24 h avant"),
      step("api", "taches", "Retire le rappel", true),
    ],
  },
];

/** The salon's architecture as Koklo answers it for the stack it read; "Complet" adds monitoring. */
export function architectureAnswer(system: string, text = ""): Record<string, unknown> {
  const complete = system.includes('Depth: "Complet"');
  const settled = settledChoicesOf(text);
  const sms = settled.find((choice) => choice.role === "SMS")?.choice ?? "";
  const decisions = settled.map(({ role, choice }, index) => {
    const known = DECISIONS[choice] ?? {
      title: `${role} : ${choice}`,
      context: `Le rôle « ${role} » de la stack est tranché.`,
      decision: `${choice} tient le rôle « ${role} ».`,
      consequences: "À revoir si le rôle change dans la Technique.",
    };
    return {
      id: `ADR-${String(index + 1).padStart(3, "0")}`,
      why: `Le choix tranché « ${role} » de la stack.`,
      status: "accepted",
      alternatives: [],
      plain: "",
      ...known,
    };
  });
  return {
    sections: {
      components: {
        groups: LAYERS,
        items: [
          ...COMPONENTS.map((item) => (item.id === "sms" ? { ...item, technology: sms } : item)),
          ...(complete ? [MONITORING] : []),
        ],
      },
      decisions: { items: decisions },
      flows: { items: FLOWS },
    },
    leftOut: [
      ...openRolesOf(text).map((role) => ({
        title: role,
        reason: "À trancher dans la Technique d’abord : aucune décision avant.",
      })),
      {
        title: "Cache des créneaux",
        reason: "Inutile à 100 réservations à la fois ; à revoir si le salon grandit.",
      },
    ],
  };
}
