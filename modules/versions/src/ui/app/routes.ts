/**
 * The pages of the Versions window (KO-601): the current version's page at `/` (where the desktop, the notifications
 * and the "À décider" card open it), `Toutes les versions`, any version by its number, and "Plus tard". KO-602 builds the
 * pages of the other versions and of "Plus tard" on these same routes.
 */
export const CURRENT_ROUTE = "/";
export const ALL_ROUTE = "/all";
export const LATER_ROUTE = "/later";
export const versionRoute = (number: string): string => `/version/${encodeURIComponent(number)}`;

/** The page a path opens. */
export type Place =
  | { readonly page: "all" }
  | { readonly page: "later" }
  /** A version's page; the current one when `number` is left out. */
  | { readonly page: "version"; readonly number?: string };

export function placeOf(path: string, params: Readonly<Record<string, string>>): Place {
  const bare = path.split("?")[0] ?? "/";
  if (bare === ALL_ROUTE) return { page: "all" };
  if (bare === LATER_ROUTE) return { page: "later" };
  // The shell gives the parameter decoded.
  const number = params.version;
  return number ? { page: "version", number } : { page: "version" };
}
