/**
 * The release notes for /dev/shell (KO-1008): `&acceptance=notes` opens them as Koklo wrote them for Marie and the
 * salon's team, one sentence per group and what comes in v0.2.0 (board FinRecetteNotes).
 */

const CAMPAIGN = { key: "R-1", version: "0.1.0", state: "open", commit: "a3f9c21e5b7d" };

const LINES = [
  [
    "prestations",
    "Prestations",
    "Vos clientes voient toutes vos prestations, avec leur durée et leur prix.",
  ],
  [
    "reservation",
    "Réservation d’un créneau",
    "Elles réservent un créneau en ligne, à toute heure, sans créer de compte.",
  ],
  [
    "acompte",
    "Paiement de l’acompte",
    "Un acompte de 10 € confirme le rendez-vous. Il est remboursé si elles annulent plus de 24 h avant.",
  ],
  ["rappels", "Rappels", "La veille à 18 h, un SMS rappelle l’heure et l’adresse."],
  [
    "agenda",
    "Agenda du salon",
    "Votre équipe voit la journée, bloque des créneaux et note les absences.",
  ],
  [
    "connexion",
    "Connexion de l’équipe",
    "Chaque employée entre avec un lien reçu par e-mail, sans mot de passe.",
  ],
] as const;

/** `acceptance.notes` (board FinRecetteNotes): Koklo's notes, nobody edited them yet. */
export function notesOf() {
  return {
    campaign: CAMPAIGN,
    client: "Marie",
    notes: {
      lines: LINES.map(([group, title, text]) => ({ group, title, text })),
      audience: "Marie et l’équipe du salon",
      later:
        "Choisir le montant de l’acompte, la fidélité et le prénom dans le SMS arrivent dans la version 0.2.0.",
      writtenBy: "koklo",
      editedBy: null,
      editedAt: null,
      writtenAt: "2027-02-25T09:10:00.000Z",
    },
    canEdit: true,
  };
}
