import type { RecordedAnswer } from "./recorded-answers.ts";

/**
 * The simulated answers to Koklo's proposal of the Functional spec (KO-405): the list of groups, each group's features
 * and criteria with the reason Koklo gives for each (KO-503), and the questions asked first, for the demo project, in
 * French like the rest of the demo world.
 */
type Feature = readonly [
  title: string,
  summary: string,
  criteria: readonly string[],
  page?: string,
];

/** Why Koklo proposes each feature, quoting the idea when it can (KO-503). */
const REASONS: Readonly<Record<string, string>> = {
  "Voir les prestations et leurs prix":
    "L’idée dit : « réserver un créneau en ligne ». Pour réserver, la cliente doit d’abord savoir ce qu’elle choisit et combien cela coûte.",
  "Choisir sa coiffeuse":
    "Beaucoup de clientes viennent pour une coiffeuse précise : sans ce choix, elles continueraient d’appeler le salon.",
  "Voir les créneaux libres":
    "L’idée dit : « réserver un créneau en ligne, à toute heure ». Voir ce qui est libre est le premier pas.",
  "Réserver un créneau":
    "C’est le cœur de l’idée : « que sa clientèle réserve un créneau en ligne », sans passer par le téléphone.",
  "Annuler ou déplacer son rendez-vous":
    "L’idée dit : « le téléphone prend une heure par jour ». Annuler sans appeler retire une bonne part de ces appels.",
  "Payer un acompte en réservant":
    "L’idée dit : « Un rendez-vous sur cinq n’est pas honoré. » Un petit acompte engage la cliente sans la décourager : c’est la réponse la plus simple.",
  "Recevoir un rappel la veille":
    "L’idée dit : « Un rendez-vous sur cinq n’est pas honoré. » Un rappel la veille évite la plupart des oublis.",
  "Voir l’agenda du jour":
    "Marie note aujourd’hui les rendez-vous « dans un cahier » : l’agenda en ligne le remplace pour toute l’équipe.",
  "Ajouter un rendez-vous pris par téléphone":
    "Le téléphone ne disparaîtra pas du jour au lendemain : sans cette saisie, deux clientes pourraient prendre le même créneau.",
  "Fermer un créneau":
    "Sans moyen de bloquer une pause ou un congé, le site proposerait des créneaux où personne n’est là.",
  "Se connecter à l’agenda":
    "L’agenda montre le nom des clientes : seule l’équipe du salon doit pouvoir le lire.",
  "S’inscrire sur la liste d’attente":
    "Un créneau annulé reste souvent vide : la liste d’attente le redonne à une autre cliente.",
  "Donner son avis après la visite":
    "Les avis aident le salon à se faire connaître une fois la réservation en ligne lancée.",
};

interface Group {
  readonly title: string;
  readonly description: string;
  readonly features: readonly Feature[];
}

const ESSENTIAL: readonly Group[] = [
  {
    title: "Prestations",
    description: "Ce que la cliente peut réserver.",
    features: [
      [
        "Voir les prestations et leurs prix",
        "La cliente choisit une prestation en connaissant sa durée et son prix.",
        ["Chaque prestation affiche sa durée et son prix.", "La liste se lit sur un téléphone."],
      ],
      [
        "Choisir sa coiffeuse",
        "La cliente choisit la personne qui la coiffe, ou la première disponible.",
        [
          "Seules les coiffeuses qui font la prestation sont proposées.",
          "« Peu importe » est toujours possible.",
        ],
      ],
    ],
  },
  {
    title: "Réservation d’un créneau",
    description: "Trouver un créneau libre et le réserver.",
    features: [
      [
        "Voir les créneaux libres",
        "La cliente voit les créneaux libres de la semaine.",
        [
          "Un créneau déjà réservé n’apparaît pas.",
          "La durée de la prestation est prise en compte.",
        ],
      ],
      [
        "Réserver un créneau",
        "La cliente réserve en quelques gestes et reçoit une confirmation.",
        [
          "La confirmation part par SMS.",
          "Deux clientes ne peuvent pas prendre le même créneau.",
          "La réservation apparaît dans l’agenda du salon.",
        ],
      ],
      [
        "Annuler ou déplacer son rendez-vous",
        "La cliente change son rendez-vous sans appeler le salon.",
        ["Le lien est dans le SMS de confirmation.", "Le créneau libéré redevient disponible."],
        "objectifs",
      ],
    ],
  },
  {
    title: "Paiement de l’acompte",
    description: "Un acompte pour réduire les rendez-vous oubliés.",
    features: [
      [
        "Payer un acompte en réservant",
        "La cliente paie un acompte par carte au moment de réserver.",
        [
          "Le montant est affiché avant de payer.",
          "Sans paiement, le créneau n’est pas retenu.",
          "Un reçu est envoyé.",
        ],
        "objectifs",
      ],
    ],
  },
  {
    title: "Rappels",
    description: "Prévenir avant le rendez-vous.",
    features: [
      [
        "Recevoir un rappel la veille",
        "La cliente reçoit un SMS la veille de son rendez-vous.",
        ["Le SMS part à 18 h la veille.", "Il permet d’annuler."],
        "objectifs",
      ],
    ],
  },
  {
    title: "Agenda du salon",
    description: "Le planning que l’équipe consulte et modifie.",
    features: [
      [
        "Voir l’agenda du jour",
        "Le salon voit les rendez-vous du jour, coiffeuse par coiffeuse.",
        ["Chaque rendez-vous montre la prestation et le nom.", "L’agenda se lit sur une tablette."],
        "pour-qui",
      ],
      [
        "Ajouter un rendez-vous pris par téléphone",
        "Le salon note une réservation reçue au téléphone.",
        ["Le créneau n’est plus proposé en ligne.", "Un SMS de confirmation peut être envoyé."],
        "pour-qui",
      ],
      [
        "Fermer un créneau",
        "Le salon bloque une pause ou un congé.",
        ["Un créneau fermé n’est pas proposé aux clientes."],
        "perimetre",
      ],
    ],
  },
  {
    title: "Connexion de l’équipe du salon",
    description: "Seule l’équipe accède à l’agenda.",
    features: [
      [
        "Se connecter à l’agenda",
        "Une coiffeuse se connecte avec son adresse e-mail.",
        ["Un lien de connexion est envoyé par e-mail.", "Une cliente n’a pas accès à l’agenda."],
        "pour-qui",
      ],
    ],
  },
];

const FURTHER: readonly Group[] = [
  {
    title: "Liste d’attente",
    description: "Prendre la place d’un rendez-vous annulé.",
    features: [
      [
        "S’inscrire sur la liste d’attente",
        "La cliente est prévenue quand un créneau se libère.",
        ["Le SMS part dès l’annulation.", "La première qui répond obtient le créneau."],
      ],
    ],
  },
  {
    title: "Avis clients",
    description: "Recueillir l’avis après la visite.",
    features: [
      [
        "Donner son avis après la visite",
        "La cliente note sa visite en un geste.",
        ["La demande part le lendemain.", "Le salon lit l’avis avant toute publication."],
      ],
    ],
  },
];

const LEFT_OUT = [
  { title: "la liste d’attente", reason: "Pas nécessaire pour une première version." },
  { title: "les avis clients", reason: "Utiles plus tard." },
  { title: "le paiement complet en ligne", reason: "L’acompte suffit pour commencer." },
];

const listed = (groups: readonly Group[]) =>
  groups.map(({ title, description }) => ({ title, description }));

export const FUNCTIONAL_ANSWERS: Readonly<Record<string, RecordedAnswer>> = {
  koklo_functional_groups: {
    text: "Groupes simulés.",
    respond: ({ system }) =>
      system.includes("This is a further run")
        ? { groups: listed(FURTHER), leftOut: [] }
        : { groups: listed(ESSENTIAL), leftOut: LEFT_OUT },
  },
  koklo_functional_features: {
    text: "Fonctionnalités simulées.",
    respond: ({ text }) => {
      const title = /Group to write now: ([^\\\n"]+)/.exec(text)?.[1];
      const group = [...ESSENTIAL, ...FURTHER].find((item) => item.title === title);
      return {
        features: (group?.features ?? []).map(([name, summary, criteria, page]) => ({
          title: name,
          summary,
          criteria,
          page: page ?? "besoin",
          reason: REASONS[name] ?? "",
        })),
        leftOut: [],
      };
    },
  },
  koklo_functional_questions: {
    text: "Questions simulées.",
    json: {
      questions: [
        "La cliente paie-t-elle un acompte en réservant ?",
        "Le salon veut-il des rappels par SMS ou par e-mail ?",
      ],
    },
  },
};
