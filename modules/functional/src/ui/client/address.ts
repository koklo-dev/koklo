/**
 * The client's pages of the spec inside her "Votre projet" window (KO-507): the list, a group, and a feature by its place
 * in the group (1 for the first), never by its number, which stays the agency's.
 */
export const CLIENT_HOME = "/functional";

export const clientGroupRoute = (group: string) => `${CLIENT_HOME}/${encodeURIComponent(group)}`;

export const clientFeatureRoute = (group: string, index: number) =>
  `${clientGroupRoute(group)}/${index + 1}`;

export interface ClientPlace {
  readonly group?: string;
  /** The feature's place in the group, from 0. */
  readonly feature?: number;
  /** The list's page and words, after `?` (`?page=2&q=acompte`). */
  readonly page: number;
  readonly query: string;
}

/** Where a path of the window points, from the route's parameters and what follows `?`. */
export function clientPlaceOf(path: string, params: Readonly<Record<string, string>>): ClientPlace {
  const search = new URLSearchParams(path.split("?")[1] ?? "");
  const page = Math.max(1, Number.parseInt(search.get("page") ?? "1", 10) || 1);
  const query = search.get("q") ?? "";
  const position = params.feature === undefined ? undefined : Number.parseInt(params.feature, 10);
  return {
    ...(params.group === undefined ? {} : { group: params.group }),
    ...(position !== undefined && Number.isInteger(position) && position >= 1
      ? { feature: position - 1 }
      : {}),
    page,
    query,
  };
}

/** A page of the window with the list's page and words kept after `?`. */
export function withListState(path: string, state: { page: number; query: string }): string {
  const search = new URLSearchParams();
  if (state.page > 1) search.set("page", String(state.page));
  if (state.query) search.set("q", state.query);
  const tail = search.toString();
  return tail ? `${path}?${tail}` : path;
}
