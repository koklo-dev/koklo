/**
 * The window's pages: the campaign's overview, a group's checks and a feature's scenarios (KO-1004), and the campaign
 * Koklo proposes (KO-1002).
 */
export const CAMPAIGN_ROUTE = "/campaign";
export const PROPOSAL_ROUTE = "/proposal";
export const groupRoute = (id: string): string => `/group/${encodeURIComponent(id)}`;
export const featureRoute = (id: string): string => `/feature/${id}`;

/** The page shown, or why there is none: no signed version, or a version not built yet. */
export type Page =
  | "noVersion"
  | "notBuilt"
  | "proposal"
  | "campaign"
  | { readonly group: string }
  | { readonly feature: string };
