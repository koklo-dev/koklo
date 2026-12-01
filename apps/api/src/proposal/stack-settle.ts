/**
 * TK-115e : la relecture est le seul geste. Accepter un choix de la stack à trancher qui porte une recommandation le
 * tranche sur cette option ; `null` : rien à changer. Un contenu corrigé par une personne ne passe pas par ici.
 */
export function settledChoice(kind: string, payload: unknown): Record<string, unknown> | null {
  if (kind !== "stack") return null;
  const content = payload as Record<string, unknown>;
  const { status, recommended } = content;
  if (status !== "open" || typeof recommended !== "string") return null;
  return { ...content, status: "chosen", choice: recommended };
}
