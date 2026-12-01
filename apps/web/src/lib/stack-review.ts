import type { ProposalOutput } from "./proposal-types.ts";

/**
 * Option retenue d'un choix de la stack en relecture (TK-115e). `retainedOf` suit la règle du serveur : accepter sans
 * correction un choix à trancher retient sa recommandation.
 */
type Content = Record<string, unknown>;

/** « À trancher plus tard » : un saut de ligne, qu'aucune option (une seule ligne) ne peut porter. */
export const LEAVE_OPEN = "\n";

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const chosenOf = (content: Content): string =>
  content.status === "chosen" ? text(content.choice) : "";

/** Les options comparées, précédées du choix retenu quand c'est un texte hors liste (B739). */
export function reviewOptionsOf(content: Content): string[] {
  const options = Array.isArray(content.options)
    ? content.options.filter((option): option is string => typeof option === "string")
    : [];
  const chosen = chosenOf(content);
  return chosen && !options.includes(chosen) ? [chosen, ...options] : options;
}

/**
 * Ce qui est coché : la saisie, sinon le choix du contenu, sinon (proposition à relire) la recommandée. Une saisie
 * devenue étrangère aux options (proposition retouchée) ne compte plus.
 */
export function retainedOf({ content, status }: ProposalOutput, pick?: string): string {
  const options = reviewOptionsOf(content);
  if (pick === LEAVE_OPEN || (pick !== undefined && options.includes(pick))) return pick;
  const recommended = status === "pending" ? text(content.recommended) : "";
  return chosenOf(content) || recommended || LEAVE_OPEN;
}

/** La proposition telle que l'écran la montre : un choix porte l'option cochée (départ d'une correction, TK-115m). */
export const asRetained = (proposal: ProposalOutput, pick?: string): ProposalOutput =>
  proposal.kind === "stack"
    ? { ...proposal, content: stackEditOf(proposal.content, retainedOf(proposal, pick)) }
    : proposal;

/** Contenu corrigé envoyé à `proposal.decide` quand la personne a coché elle-même. */
export function stackEditOf(content: Content, pick: string): Content {
  const { choice: _previous, ...rest } = content;
  return pick === LEAVE_OPEN
    ? { ...rest, status: "open" }
    : { ...rest, status: "chosen", choice: pick };
}
