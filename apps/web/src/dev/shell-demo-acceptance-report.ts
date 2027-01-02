/**
 * The acceptance report for /dev/shell (KO-1009): `&acceptance=report` opens it not ready yet, 7 of Marie's 12 trials
 * played and TK-115 in progress (board FinRecettePVPasPret).
 */

const CAMPAIGN = { key: "R-1", version: "0.1.0", state: "open", commit: "a3f9c21e5b7d" };

/** `acceptance.report` (board FinRecettePVPasPret): two conditions wait, the checks pass, Koklo wrote the notes. */
export function reportOf() {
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
    newerCommit: null,
    canManage: true,
  };
}
