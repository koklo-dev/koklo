/**
 * Libellé de l'accès à la relecture d'un écran de la spec (TK-115f), ou `null` : rien à traiter, ou le bouton de
 * l'agent l'offre déjà (`offered`).
 */
export function reviewEntryLabel({
  pending,
  unsaved,
  offered,
}: {
  pending: number;
  unsaved: number;
  offered: boolean;
}): string | null {
  if (pending > 0) {
    return offered ? null : `Relire ${pending} proposition${pending > 1 ? "s" : ""}`;
  }
  return unsaved > 0 ? `Relecture : ${unsaved} à enregistrer` : null;
}
