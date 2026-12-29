/**
 * The pages of the Versions window (KO-601): the current version's page at `/` (where the desktop, the notifications
 * and the "À décider" card open it), `Toutes les versions`, any version by its number, and "Plus tard". KO-602 builds the
 * pages of the other versions and of "Plus tard" on these same routes; KO-607 gives a version's Changes tab its address,
 * and each change its before/after page.
 */
export const CURRENT_ROUTE = "/";
export const ALL_ROUTE = "/all";
export const LATER_ROUTE = "/later";
export const versionRoute = (number: string): string => `/version/${encodeURIComponent(number)}`;
/** A version's Changes tab (KO-607). */
export const changesRoute = (number: string): string => `${versionRoute(number)}/changes`;
/** The before/after of one element in a version's changes (KO-607): `functional`, `F-020`. */
export const changeRoute = (number: string, deliverable: string, id: string): string =>
  `${changesRoute(number)}/${encodeURIComponent(deliverable)}/${encodeURIComponent(id)}`;

/** One element of a version's changes, by its deliverable and number. */
export interface ChangeRef {
  readonly deliverable: string;
  readonly id: string;
}

/** The page a path opens. */
export type Place =
  | { readonly page: "all" }
  | { readonly page: "later" }
  /**
   * A version's page; the current one when `number` is left out. `tab`: its Changes tab (KO-607), with `change` the
   * element whose before/after is open.
   */
  | {
      readonly page: "version";
      readonly number?: string;
      readonly tab?: "changes";
      readonly change?: ChangeRef;
    };

export function placeOf(path: string, params: Readonly<Record<string, string>>): Place {
  const bare = path.split("?")[0] ?? "/";
  if (bare === ALL_ROUTE) return { page: "all" };
  if (bare === LATER_ROUTE) return { page: "later" };
  // The shell gives the parameters decoded.
  const number = params.version;
  if (!number) return { page: "version" };
  if (!/\/changes(\/|$)/.test(bare)) return { page: "version", number };
  const { deliverable, element } = params;
  return deliverable && element
    ? { page: "version", number, tab: "changes", change: { deliverable, id: element } }
    : { page: "version", number, tab: "changes" };
}
