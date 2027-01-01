/**
 * The simulated answer to Koklo proposing the technique (KO-1308, `technical.propose`, `trace.purpose` `koklo-draft`),
 * so the development stack, the journeys and the API's tests propose without a key: the salon's stack by role, its
 * 8 operations of its API in 4 zones (KO-1309, each field linked to the Data deliverable's field it carries), its
 * measurable requirements and its 3 environments (boards FinTechnique, FinTechniqueApi and FinTechniqueEnv), in French
 * like the rest of the demo world, each with why Koklo proposes it. Koklo leaves the SMS service to settle between two
 * options; the environments name their secrets, never a value. "Complet" adds monitoring.
 */

import { API_GROUPS, OPERATIONS } from "./technical-api-answers.ts";

/** The phrase of the Technical module's instructions (`modules/technical/src/agent/instructions.ts`) the fake recognises. */
export const TECHNICAL_INSTRUCTIONS_MARK = "You propose the technical stack of a web product";

/** A settled choice as Koklo writes it: `why` is why the project needs the role, `reason` the choice's own reason. */
const choice = (
  id: string,
  group: string,
  role: string,
  chosen: string,
  reason: string,
  why: string,
) => ({ id, group, why, role, status: "chosen", choice: chosen, options: [], reason });

const STACK = [
  choice(
    "reservation",
    "interface",
    "Site de réservation",
    "React + Vite",
    "Rapide sur téléphone, un seul code",
    "Les clientes réservent sur téléphone (F-004 à F-008).",
  ),
  choice(
    "salon",
    "interface",
    "Espace du salon",
    "React + Vite",
    "La même application, sur /salon",
    "L’agenda du salon (F-023) vit dans la même application.",
  ),
  choice(
    "api",
    "serveur",
    "API",
    "Hono + oRPC",
    "Contrat typé, généré depuis la fiche",
    "Le site et l’espace du salon appellent la même API.",
  ),
  choice(
    "taches",
    "serveur",
    "Tâches",
    "pg-boss",
    "Les rappels SMS de la veille",
    "Le rappel de la veille (F-020) part sans personne.",
  ),
  choice(
    "base",
    "donnees",
    "Base",
    "PostgreSQL 16",
    "Fiable, et les tâches y vivent aussi",
    "Les 6 tables des Données y sont rangées.",
  ),
  choice(
    "paiement",
    "externes",
    "Paiement",
    "Stripe",
    "Aucune carte chez nous",
    "L’acompte de 10 € est payé en ligne (F-016).",
  ),
  choice(
    "hebergement",
    "externes",
    "Hébergement",
    "VPS + Dokploy",
    "Le VPS de l’agence, déploiement par tag",
    "L’agence héberge ses sites sur son serveur.",
  ),
];

const STACK_GROUPS = [
  { id: "interface", title: "Interface", description: "Ce que voient les clientes et le salon" },
  { id: "serveur", title: "Serveur", description: "L’API et les tâches de fond" },
  { id: "donnees", title: "Données", description: "Où tout est rangé" },
  { id: "externes", title: "Services externes", description: "Ce que le site utilise ailleurs" },
];

/** The SMS service, left to the team: two candidates, no choice yet (`À trancher`). */
const SMS = {
  id: "sms",
  group: "externes",
  why: "Le rappel SMS de la veille (F-020) passe par un service d’envoi.",
  role: "SMS",
  status: "open",
  choice: "",
  options: ["Brevo", "Twilio"],
  reason: "Le prix et la délivrabilité en France décideront",
};

const MONITORING = {
  id: "surveillance",
  group: "externes",
  why: "Savoir que le site est tombé avant la première cliente.",
  role: "Surveillance",
  status: "chosen",
  choice: "Uptime Kuma",
  options: [],
  reason: "Prévient l’agence dès que le site ne répond plus",
};

const requirement = (
  id: string,
  group: string,
  title: string,
  target: string,
  why: string,
  verification = "",
) => ({ id, group, why, title, target, statement: "", verification });

const REQUIREMENTS = [
  requirement(
    "NFR-001",
    "performance",
    "Choix du créneau s’affiche vite sur téléphone",
    "Moins de 2 s en 4G",
    "Les clientes réservent depuis leur téléphone.",
  ),
  requirement(
    "NFR-002",
    "performance",
    "Plusieurs clientes réservent en même temps",
    "100 à la fois",
    "Le samedi matin, tout le monde réserve.",
  ),
  requirement(
    "NFR-003",
    "disponibilite",
    "Le site est en ligne",
    "99,5 % par mois",
    "Une réservation manquée est une cliente perdue.",
  ),
  requirement(
    "NFR-004",
    "disponibilite",
    "Les données sont sauvegardées",
    "Chaque nuit, 30 jours",
    "L’agenda du salon ne doit jamais se perdre.",
  ),
  requirement(
    "NFR-005",
    "accessibilite",
    "Le parcours de réservation est accessible",
    "RGAA, niveau AA",
    "Toutes les clientes doivent pouvoir réserver.",
  ),
  requirement(
    "NFR-006",
    "accessibilite",
    "Tout se fait au clavier",
    "Vérifié en recette",
    "Sans souris aussi, le parcours aboutit.",
    "Vérifié en recette",
  ),
];

const REQUIREMENT_GROUPS = [
  { id: "performance", title: "Performance", description: "La vitesse" },
  { id: "disponibilite", title: "Disponibilité", description: "Le site répond" },
  { id: "accessibilite", title: "Accessibilité", description: "Pour tout le monde" },
];

const ENVIRONMENTS = [
  {
    id: "dev",
    why: "Chaque développeur essaie sur son poste.",
    title: "Développement",
    address: "localhost:5173",
    deployment: "Sur le poste, non suivi",
    dataSet: "Jeu « Cas limites »",
    secrets: [],
    notes: "Clés de test seulement",
  },
  {
    id: "recette",
    why: "Marie essaie chaque nouveauté avant la mise en ligne.",
    title: "Recette",
    address: "recette.salon-lumiere.fr",
    deployment: "À chaque fusion sur develop",
    dataSet: "Jeu « Salon de démo »",
    secrets: ["STRIPE_KEY", "SMS_KEY", "DATABASE_URL"],
    notes: "STRIPE_KEY en mode test",
  },
  {
    id: "prod",
    why: "Le site des clientes.",
    title: "Production",
    address: "reserver.salon-lumiere.fr",
    deployment: "Au tag vX.Y.Z, après la recette signée",
    dataSet: "Les vraies, sauvegardées chaque nuit",
    secrets: ["STRIPE_KEY", "SMS_KEY", "DATABASE_URL"],
    notes: "",
  },
];

/** The salon's technique as Koklo answers it: "Complet" adds the monitoring. */
export function technicalAnswer(system: string): Record<string, unknown> {
  const complete = system.includes('Depth: "Complet"');
  return {
    sections: {
      stack: {
        groups: STACK_GROUPS,
        items: [...STACK, SMS, ...(complete ? [MONITORING] : [])],
      },
      api: { groups: API_GROUPS, items: OPERATIONS },
      requirements: { groups: REQUIREMENT_GROUPS, items: REQUIREMENTS },
      environments: { items: ENVIRONMENTS },
    },
    leftOut: [
      {
        title: "Cache des créneaux",
        reason: "Inutile à 100 réservations à la fois ; à revoir si le salon grandit.",
      },
    ],
  };
}
