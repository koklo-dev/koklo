/**
 * What the window's path holds after "?": the "Planned for" filter and the page of the list, so a link or the back
 * button gives the same list again.
 */
export interface ListAddress {
  /** A version number or "all"; undefined for the current version. */
  readonly version: string | undefined;
  readonly page: number;
}

export function readAddress(path: string): ListAddress {
  const query = new URLSearchParams(path.split("?")[1] ?? "");
  const page = Math.floor(Number(query.get("page")));
  return { version: query.get("for") ?? undefined, page: page > 1 ? page : 1 };
}

export function withAddress(route: string, { version, page }: ListAddress): string {
  const query = new URLSearchParams();
  if (version !== undefined) query.set("for", version);
  if (page > 1) query.set("page", String(page));
  const text = query.toString();
  return text ? `${route}?${text}` : route;
}

export const groupRoute = (id: string) => `/group/${encodeURIComponent(id)}`;
export const featureRoute = (id: string) => `/feature/${encodeURIComponent(id)}`;
