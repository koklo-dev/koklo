/** Order by code units: independent of the locale, so deterministic. */
export const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const sortedUnique = (items: Iterable<string>): string[] =>
  [...new Set(items)].sort(compareText);
