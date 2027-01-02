/**
 * The campaign's returns for /dev/shell (KO-1007): `&acceptance=returns` lists the three returns of board
 * FinRecetteRetours; `&acceptance=classify` opens Marie's trial E-05 from them, Koklo proposing a change request
 * (FinRecetteClasser); and E-07's return carries its classification, TK-115 held by Moussa (FinRecetteAnomalie).
 */

const CAMPAIGN = { key: "R-1", version: "0.1.0", state: "open", commit: "a3f9c21e5b7d" };

export const REMINDER = "5b0f6f4e-3c1d-4b8a-9d2e-7a6c5e4f3b21";
const BUTTON = "8e2d4c6a-1b3f-4e5d-8c7b-9a0f1e2d3c45";
export const DEPOSIT = "c4a7e9b2-6d5f-4a3c-b1e8-2f9d7c6b5a43";

const MARIE = { name: "Marie Lefèvre", initials: "ML" };

const item = (
  id: string,
  fields: {
    title: string;
    words: string;
    class: "to_classify" | "blocking" | "minor" | "change";
    origin: "trial" | "review";
    foundBy: string;
    trial: string | null;
    group: { id: string; title: string };
    followUp: Record<string, unknown>;
    closed: boolean;
    at: string;
  },
) => ({ id, scenario: null, ...fields });

const RETURNS = [
  item(REMINDER, {
    title: "Le rappel part à 17 h au lieu de 18 h",
    words: "Le rappel est arrivé à 17 h, pas à 18 h.",
    class: "blocking",
    origin: "trial",
    foundBy: "Marie",
    trial: "E-07",
    group: { id: "rappels", title: "Rappels" },
    followUp: {
      kind: "ticket",
      key: "TK-115",
      state: "in_progress",
      assignee: "Moussa",
      doneAt: null,
    },
    closed: false,
    at: "2027-02-27T10:00:00.000Z",
  }),
  item(BUTTON, {
    title: "Le bouton Annuler est trop petit sur téléphone",
    words: "Sur téléphone, le bouton Annuler est difficile à toucher.",
    class: "minor",
    origin: "review",
    foundBy: "Léa",
    trial: null,
    group: { id: "reservation", title: "Réservation d’un créneau" },
    followUp: {
      kind: "ticket",
      key: "TK-116",
      state: "done",
      assignee: "Moussa",
      doneAt: "2027-02-27T15:00:00.000Z",
    },
    closed: true,
    at: "2027-02-26T14:00:00.000Z",
  }),
  item(DEPOSIT, {
    title: "Choisir le montant de l’acompte",
    words: "J’aimerais pouvoir choisir le montant de l’acompte selon la prestation.",
    class: "to_classify",
    origin: "trial",
    foundBy: "Marie",
    trial: "E-05",
    group: { id: "acompte", title: "Paiement de l’acompte" },
    followUp: { kind: "proposed", class: "change" },
    closed: false,
    at: "2027-02-27T09:00:00.000Z",
  }),
] as const;

/** `acceptance.returns` (board FinRecetteRetours): the three returns, two open. */
export function returnsOf() {
  return {
    campaign: CAMPAIGN,
    returns: RETURNS,
    total: RETURNS.length,
    open: 2,
    canAdd: true,
    canClassify: true,
  };
}

const PROPOSALS: Readonly<Record<string, { class: string; reason: string }>> = {
  [REMINDER]: {
    class: "blocking",
    reason:
      "Le rappel doit partir à 18 h : c’est un critère validé de la version. La mise en ligne attend la correction.",
  },
  [DEPOSIT]: {
    class: "change",
    reason:
      "Choisir le montant de l’acompte n’était pas dans la version validée. Ce n’est pas un problème du site : l’envie part dans v0.2.0 sans bloquer la mise en ligne.",
  },
};

/** A return as its page and its trial's page classify it: Koklo's proposal, the next version (v0.2.0). */
export function classificationOf(id: string) {
  const row = RETURNS.find((candidate) => candidate.id === id) ?? RETURNS[0];
  return {
    return: { ...row, proposal: PROPOSALS[row.id] ?? null, proposed: true, note: null },
    nextVersion: "0.2.0",
    canClassify: true,
  };
}

/** `acceptance.return` for one of the three returns. */
export const returnOf = (id: string) => ({ campaign: CAMPAIGN, ...classificationOf(id) });

/** E-07's classification: a blocking defect, TK-115 held by Moussa (board FinRecetteAnomalie). */
export const reminderClassification = () => classificationOf(REMINDER);

/** `acceptance.trial` for E-05 (board FinRecetteClasser): Marie would like to choose the deposit, to classify. */
export function depositTrialOf() {
  return {
    campaign: CAMPAIGN,
    group: { id: "acompte", title: "Paiement de l’acompte" },
    trial: {
      key: "E-05",
      title: "Payer l’acompte de 10 €",
      minutes: 3,
      steps: [
        "Ouvrez la version de test : recette.salon-lumiere.fr.",
        "Réservez une coupe et payez l’acompte avec la carte de test.",
        "Regardez si tout se passe comme écrit ci-dessous.",
      ],
      expected: [
        "Le paiement est accepté et le rendez-vous confirmé.",
        "Un reçu de 10 € arrive par e-mail.",
      ],
      state: "returned",
      playedAt: "2027-02-27T09:00:00.000Z",
    },
    client: "Marie",
    return: {
      words: "J’aimerais pouvoir choisir le montant de l’acompte selon la prestation.",
      at: "2027-02-27T09:00:00.000Z",
      by: MARIE,
      class: "to_classify",
      closed: false,
      note: null,
      hasCapture: false,
      capture: null,
    },
    classification: classificationOf(DEPOSIT),
  };
}
