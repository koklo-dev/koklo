import type { ModuleHost } from "@koklo/shell";

/**
 * Marie's `Vos essais` on /dev/shell?who=marie&stage=recette&open=acceptance (KO-1005, boards FinMarieEssaisAccueil,
 * FinMarieEssaisGroupe, FinMarieEssai): campaign R-1 on the test version until 3 March, 7 trials done out of 12, one
 * return sent on Rappels (`&at=/group/rappels/1`, board FinMarieEssaiReponse: her words and the team's answer), her idea
 * on the deposit sent to the next version. There is no API: the host answers `acceptance.trials` from this data; her
 * answers and returns are accepted and change nothing (no event reaches the demo). `&trials=done` once she played all
 * twelve and the team sent the acceptance report (KO-1010, boards FinMarieEssaisFaits, FinMariePVSigner); `&trials=signed`
 * once she signed it (board FinMariePVSigne: `Voir le procès-verbal` opens her thanks).
 */

export type TrialsDemo = "open" | "done" | "signed";

export const trialsDemoOf = (value: string | null): TrialsDemo =>
  value === "done" || value === "signed" ? value : "open";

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
export function demoTrials(demo: TrialsDemo = "open") {
  const groups = groupsOf().map((group) => {
    const trials =
      demo === "open"
        ? group.trials
        : group.trials.map((item) => ({ ...item, state: "works" as State, answer: null }));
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
      state:
        demo === "open"
          ? ("open" as const)
          : demo === "done"
            ? ("sent" as const)
            : ("signed" as const),
    },
    played: groups.reduce((sum, group) => sum + group.played, 0),
    total: groups.reduce((sum, group) => sum + group.total, 0),
    groups,
    canTry: demo === "open",
    agency: "Atelier Lumière",
  };
}

/** `acceptance.clientReport` (board FinMariePVSigner): the report the team sent her, or signed once she did. */
export function demoClientReport(demo: TrialsDemo) {
  if (demo === "open") return { report: null, canSign: false };
  return {
    report: {
      campaign: "R-1",
      fingerprint: "5f3c9a1e".repeat(8),
      sentAt: "2027-03-03T09:00:00.000Z",
      signature:
        demo === "signed"
          ? { decision: "accepted", words: "", at: "2027-03-03T15:00:00.000Z" }
          : null,
      content: {
        project: "Portail de réservation",
        version: "0.1.0",
        startsOn: "2027-02-25",
        endsOn: "2027-03-03",
        environment: "recette.salon-lumiere.fr",
        checks: { passed: 96, total: 96 },
        trials: { played: 12, total: 12 },
        returns: { toFix: 0, fixed: 2, changes: 1, changesIn: "0.2.0" },
        fixed: ["Le rappel part bien la veille à 18 h"],
        minor: [],
        notes: { lines: [], later: "Choisir le montant de l’acompte, dans la version 0.2.0" },
        signer: { name: "Marie Lefèvre", company: "Salon Lumière" },
        production: "reserver.salon-lumiere.fr",
      },
    },
    canSign: demo === "done",
  };
}

/**
 * `acceptance.clientWindow` (KO-1012, board FinMarieEssais): what her desktop reads of the campaign, from 25 February to
 * 3 March, her trials as `acceptance.trials` counts them.
 */
export function demoClientWindow(demo: TrialsDemo) {
  const trials = demoTrials(demo);
  return {
    campaign: {
      startsOn: "2027-02-25",
      endsOn: trials.campaign.endsOn,
      state: trials.campaign.state,
      played: trials.played,
      total: trials.total,
      minutes: 3,
      note: "Avec de fausses données, remise à zéro chaque nuit.",
    },
  };
}

/** The host given, answering her `Vos essais` from the demo. */
export function withDemoTrials(host: ModuleHost, demo: TrialsDemo = "open"): ModuleHost {
  const answer = <Output>(operation: string, input: unknown, next: ModuleHost["call"]) => {
    if (operation === "acceptance.trials") return Promise.resolve(demoTrials(demo) as Output);
    if (operation === "acceptance.clientWindow") {
      return Promise.resolve(demoClientWindow(demo) as Output);
    }
    if (operation === "acceptance.clientReport") {
      return Promise.resolve(demoClientReport(demo) as Output);
    }
    // Her signature is accepted and changes nothing: the demo keeps the board's state.
    if (operation === "acceptance.sign") {
      const decision = String((input as { decision?: unknown }).decision ?? "accepted");
      return Promise.resolve({
        campaign: "R-1",
        decision,
        commit: "a3f9c21",
        at: "2027-03-03T15:00:00.000Z",
        returns: 0,
        next: decision === "refused" ? "R-2" : null,
      } as Output);
    }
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
