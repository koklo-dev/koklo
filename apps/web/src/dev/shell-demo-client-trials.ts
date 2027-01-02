import type { ModuleHost } from "@koklo/shell";

/**
 * Marie's `Vos essais` on /dev/shell?who=marie&stage=recette&open=acceptance (KO-1005, boards FinMarieEssaisAccueil,
 * FinMarieEssaisGroupe, FinMarieEssai): campaign R-1 on the test version until 3 March, 7 trials done out of 12, one
 * return sent on Rappels (`&at=/group/rappels/1`, board FinMarieEssaiReponse: her words and the team's answer), her idea
 * on the deposit sent to the next version. There is no API: the host answers `acceptance.trials` from this data; her
 * answers and returns are accepted and change nothing (no event reaches the demo).
 */

const STEPS_OPEN = "Ouvrez la version de test : recette.salon-lumiere.fr.";
const STEPS_LOOK = "Regardez si tout se passe comme écrit ci-dessous.";

type State = "to_do" | "works" | "idea_sent" | "returned" | "to_replay";
type Answer = {
  words: string;
  kind: "looking" | "fixing" | "next_version" | "fixed";
  note: string | null;
};

/** What she wrote on a trial and the answer she reads (KO-1006, board FinMarieEssaiReponse). */
const ANSWERS: Readonly<Record<string, Answer>> = {
  "E-05": {
    words: "J’aimerais aussi pouvoir payer par virement.",
    kind: "next_version",
    note: null,
  },
  "E-07": { words: "Le rappel est arrivé à 17 h, pas à 18 h.", kind: "fixing", note: null },
};

/** A trial of the board's project: its title, its middle step, what should happen, her state and her return's answer. */
const trial = (key: string, title: string, step: string, expected: string[], state: State) => ({
  key,
  title,
  minutes: 3,
  steps: [STEPS_OPEN, step, STEPS_LOOK],
  expected,
  state,
  answer: ANSWERS[key] ?? null,
});

/** The six groups of the board, two trials each (board FinMarieEssaisAccueil). */
function groupsOf() {
  const groups = [
    {
      id: "prestations",
      title: "Prestations",
      description: "Les coupes, les soins et leurs prix.",
      trials: [
        trial(
          "E-01",
          "Trouver une prestation et son prix",
          "Cherchez « balayage ».",
          ["Le prix s’affiche."],
          "works",
        ),
        trial(
          "E-02",
          "Voir le détail d’une coupe",
          "Ouvrez une coupe.",
          ["Sa durée s’affiche."],
          "works",
        ),
      ],
    },
    {
      id: "reservation",
      title: "Réservation d’un créneau",
      description: "Choisir un créneau et le réserver.",
      trials: [
        trial(
          "E-03",
          "Réserver un créneau samedi matin",
          "Réservez samedi à 10 h.",
          ["Le créneau est à vous."],
          "works",
        ),
        trial(
          "E-04",
          "Changer l’heure d’un rendez-vous",
          "Changez l’heure.",
          ["L’heure change."],
          "to_do",
        ),
      ],
    },
    {
      id: "acompte",
      title: "Paiement de l’acompte",
      description: "L’acompte de 10 €, le reçu et le remboursement.",
      trials: [
        trial(
          "E-05",
          "Payer l’acompte de 10 €",
          "Payez avec la carte de test.",
          ["Un reçu arrive par e-mail."],
          "idea_sent",
        ),
        trial(
          "E-06",
          "Annuler et être remboursée",
          "Annulez depuis l’e-mail de confirmation, plus de 24 h avant.",
          [
            "Le rendez-vous est annulé et le créneau se libère.",
            "Un e-mail confirme le remboursement des 10 €.",
          ],
          "to_do",
        ),
      ],
    },
    {
      id: "rappels",
      title: "Rappels",
      description: "Ce qui évite les rendez-vous oubliés.",
      trials: [
        trial(
          "E-07",
          "Recevoir le rappel la veille",
          "Réservez pour demain : le rappel arrive la veille à 18 h.",
          [
            "Le SMS arrive la veille à 18 h.",
            "Il rappelle l’heure du rendez-vous et l’adresse du salon.",
          ],
          "returned",
        ),
        trial(
          "E-08",
          "Ne plus recevoir de rappels",
          "Répondez STOP au rappel.",
          ["Plus aucun rappel n’arrive."],
          "to_do",
        ),
      ],
    },
    {
      id: "agenda",
      title: "Agenda du salon",
      description: "Les rendez-vous du jour pour l’équipe.",
      trials: [
        trial(
          "E-09",
          "Voir les rendez-vous du jour",
          "Ouvrez l’agenda.",
          ["Les rendez-vous du jour s’affichent."],
          "works",
        ),
        trial(
          "E-10",
          "Bloquer une après-midi",
          "Bloquez mardi après-midi.",
          ["Plus personne ne réserve."],
          "to_do",
        ),
      ],
    },
    {
      id: "connexion",
      title: "Connexion de l’équipe du salon",
      description: "Chaque coiffeuse entre avec son compte.",
      trials: [
        trial(
          "E-11",
          "Se connecter comme coiffeuse",
          "Connectez-vous.",
          ["Votre agenda s’ouvre."],
          "works",
        ),
        trial(
          "E-12",
          "Retrouver son mot de passe",
          "Demandez un nouveau mot de passe.",
          ["Un e-mail arrive."],
          "to_do",
        ),
      ],
    },
  ];
  return groups;
}

const PLAYED: readonly State[] = ["works", "idea_sent", "returned"];

/** The demo's answer to `acceptance.trials` (the Acceptance module's `TrialsRead`: a module is never imported here). */
export function demoTrials() {
  const groups = groupsOf().map((group) => {
    const trials = group.trials;
    const played = trials.filter((item) => PLAYED.includes(item.state)).length;
    const states = trials.map((item) => item.state);
    const state = states.includes("returned")
      ? ("returned" as const)
      : played === trials.length
        ? ("done" as const)
        : ("to_do" as const);
    return { ...group, played, total: trials.length, state, trials };
  });
  return {
    campaign: {
      endsOn: "2027-03-03",
      environment: {
        name: "Recette",
        url: "https://recette.salon-lumiere.fr",
        note: "comme le vrai site, mais rien n’y est payé pour de vrai",
      },
      state: "open" as const,
    },
    played: groups.reduce((sum, group) => sum + group.played, 0),
    total: groups.reduce((sum, group) => sum + group.total, 0),
    groups,
    canTry: true,
    agency: "Atelier Lumière",
  };
}

/** The host given, answering her `Vos essais` from the demo. */
export function withDemoTrials(host: ModuleHost): ModuleHost {
  const answer = <Output>(operation: string, input: unknown, next: ModuleHost["call"]) => {
    if (operation === "acceptance.trials") return Promise.resolve(demoTrials() as Output);
    if (operation === "acceptance.markWorks") {
      const key = String((input as { trial?: unknown }).trial ?? "");
      return Promise.resolve({
        trial: key,
        state: "works",
        at: "2027-02-27T09:00:00.000Z",
      } as Output);
    }
    if (operation === "acceptance.sendReturn") {
      const key = String((input as { trial?: unknown }).trial ?? "");
      return Promise.resolve({
        trial: key,
        state: "returned",
        at: "2027-02-27T09:00:00.000Z",
        notified: 2,
      } as Output);
    }
    return next<Output>(operation, input);
  };
  const read = host.read?.bind(host);
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) =>
      answer<Output>(operation, input, host.call.bind(host)),
    ...(read
      ? {
          read: <Output>(operation: string, input: unknown) =>
            answer<Output>(operation, input, read),
        }
      : {}),
  };
}
