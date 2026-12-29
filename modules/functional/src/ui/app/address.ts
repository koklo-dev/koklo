/**
 * What the window's path holds after "?": the "Planned for" filter, the page of the list, and the words searched with
 * the page of their results. A search lies over the route it started from, so clearing it goes back there.
 */
export interface ListAddress {
  /** A version number or "all"; undefined for the current version. */
  readonly version: string | undefined;
  readonly page: number;
  /** The words searched; empty when nothing is. */
  readonly query?: string;
  /** The page of the search results. */
  readonly found?: number;
  /** The version a feature's sheet is read at (KO-604); undefined: the feature's own. */
  readonly at?: string | undefined;
}

const VERSION = /^v?(\d+\.\d+\.\d+)$/;

/** What a hand-typed address holds that is not a version or a page is ignored. */
const pageOf = (value: string | null) => {
  const page = Math.floor(Number(value));
  return Number.isSafeInteger(page) && page > 1 ? page : 1;
};

export function readAddress(
  path: string,
): Required<Omit<ListAddress, "at">> & { readonly at: string | undefined } {
  const query = new URLSearchParams(path.split("?")[1] ?? "");
  const asked = query.get("for") ?? "";
  const version = asked === "all" ? asked : VERSION.exec(asked)?.[1];
  return {
    version,
    at: VERSION.exec(query.get("at") ?? "")?.[1],
    page: pageOf(query.get("page")),
    query: (query.get("q") ?? "").trim().slice(0, 200),
    found: pageOf(query.get("qp")),
  };
}

export function withAddress(
  route: string,
  { version, page, query: words, found = 1, at }: ListAddress,
): string {
  const query = new URLSearchParams();
  if (version !== undefined) query.set("for", version);
  if (at !== undefined) query.set("at", at);
  if (page > 1) query.set("page", String(page));
  if (words) {
    query.set("q", words);
    if (found > 1) query.set("qp", String(found));
  }
  const text = query.toString();
  return text ? `${route}?${text}` : route;
}

export const groupRoute = (id: string) => `/group/${encodeURIComponent(id)}`;
export const featureRoute = (id: string) => `/feature/${encodeURIComponent(id)}`;

/** The Review app (KO-501), and its addresses for the Functional spec: its page, and one proposal's (KO-502, KO-503). */
export const REVIEW_APP = "review";
export const REVIEW_FUNCTIONAL = "/deliverable/functional";
export const reviewProposalRoute = (feature: string) =>
  `${REVIEW_FUNCTIONAL}/proposal/${encodeURIComponent(feature)}`;
