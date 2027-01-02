/**
 * The acceptance report for /dev/shell (KO-1009): `&acceptance=report` opens it not ready yet, 7 of Marie's 12 trials
 * played and TK-115 in progress (board FinRecettePVPasPret); `&acceptance=signed` once Marie signed it on 3 March
 * without reserve (board FinRecetteSigne, KO-1010).
 */

const CAMPAIGN = { key: "R-1", version: "0.1.0", state: "open", commit: "a3f9c21e5b7d" };

/** `acceptance.report` once Marie signed it (board FinRecetteSigne): the four conditions met, TK-115 fixed. */
function signedOf() {
  const waiting = notReadyOf();
  return {
    ...waiting,
    campaign: { ...CAMPAIGN, state: "signed" },
    content: {
      ...waiting.content,
      checks: { passed: 96, total: 96 },
      trials: { played: 12, total: 12 },
      returns: { toFix: 0, fixed: 2, changes: 1, changesIn: "0.2.0" },
      environment: "la version de test",
    },
    conditions: [
      { id: "trials", met: true, played: 12, total: 12 },
      { id: "blocking", met: true, ticket: "TK-115", state: "done", count: 0, toClassify: 0 },
      { id: "checks", met: true, passed: 84, total: 84 },
      { id: "notes", met: true, by: "koklo" },
    ],
    ready: true,
    signature: {
      decision: "accepted",
      words: "",
      at: "2027-03-03T15:00:00.000Z",
      by: "Marie Lefèvre",
    },
  };
}

/** `acceptance.report`: not ready yet (board FinRecettePVPasPret), or signed (board FinRecetteSigne). */
export function reportOf(signed = false) {
  return signed ? signedOf() : notReadyOf();
}

/** `acceptance.report` (board FinRecettePVPasPret): two conditions wait, the checks pass, Koklo wrote the notes. */
function notReadyOf() {
  return {
    campaign: CAMPAIGN,
    content: {
      project: "Portail de réservation",
      version: "0.1.0",
      startsOn: "2027-02-25",
      endsOn: "2027-03-03",
      environment: "l’environnement de recette",
      checks: { passed: 90, total: 96 },
      trials: { played: 7, total: 12 },
      returns: { toFix: 1, fixed: 1, changes: 1 },
      fixed: ["Le rappel part bien la veille à 18 h"],
      minor: [],
      notes: { lines: [], later: null },
      signer: { name: "Marie Lefèvre", company: "Salon Lumière" },
      commit: "a3f9c21e5b7d",
      production: "reserver.salon-lumiere.fr",
    },
    conditions: [
      { id: "trials", met: false, played: 7, total: 12 },
      {
        id: "blocking",
        met: false,
        ticket: "TK-115",
        state: "in_progress",
        count: 1,
        toClassify: 0,
      },
      { id: "checks", met: true, passed: 84, total: 84 },
      { id: "notes", met: true, by: "koklo" },
    ],
    ready: false,
    sent: null,
    signature: null,
    newerCommit: null,
    checkPublished: true,
    canManage: true,
  };
}
