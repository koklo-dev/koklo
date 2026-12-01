import type { SpecOperation } from "@koklo/contract";

/** Un lot de spec porte 200 opérations au plus (contrat). */
export const ADR_ACCEPT_MAX = 200;

export const acceptButtonText = (count: number): string =>
  count > 1 ? `Accepter les ${count} décisions proposées` : "Accepter la décision proposée";

export const acceptTitle = (count: number): string =>
  `Accepter ${count} décision${count > 1 ? "s" : ""} ?`;

export function acceptDescription(total: number): string {
  const sent = Math.min(total, ADR_ACCEPT_MAX);
  const main = `${sent > 1 ? "Elles passent" : "Elle passe"} à « Acceptée » dans la spec, en un seul commit.`;
  const left = total - sent;
  if (left === 0) return main;
  const rest = left > 1 ? `les ${left} autres` : "la dernière";
  return `${main} ${ADR_ACCEPT_MAX} à la fois : le bouton reprendra pour ${rest}.`;
}

export const ADR_ACCEPT_ERROR = "Les décisions proposées n'ont pas pu être lues. Réessayez.";

export const acceptOperations = (ids: readonly string[]): SpecOperation[] =>
  ids.map((specId) => ({ kind: "adr.update", specId, status: "acceptee" }));
