/** Colonne du tableau comparatif qui porte `wanted` : l'option de ce nom, sinon celle que ce texte contient (B739). */
export function columnOf(
  options: readonly string[],
  wanted: string | undefined,
): string | undefined {
  if (!wanted) return undefined;
  return options.find((item) => item === wanted) ?? options.find((item) => wanted.includes(item));
}
