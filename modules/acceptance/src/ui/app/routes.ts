/**
 * The window's pages: the campaign's overview, a group's checks and a feature's scenarios (KO-1004), a trial of the
 * client (KO-1006), the returns and one return (KO-1007), the release notes (KO-1008), the report (KO-1009), and the campaign Koklo proposes (KO-1002).
 */
export const CAMPAIGN_ROUTE = "/campaign";
export const PROPOSAL_ROUTE = "/proposal";
export const groupRoute = (id: string): string => `/group/${encodeURIComponent(id)}`;
export const featureRoute = (id: string): string => `/feature/${id}`;
export const trialRoute = (key: string): string => `/trial/${key}`;
/** The returns (KO-1007), one return found while reviewing, and a trial opened from the returns (its trail leads back). */
export const RETURNS_ROUTE = "/returns";
export const returnRoute = (id: string): string => `/return/${id}`;
export const trialFromReturnsRoute = (key: string): string => `/trial/${key}?from=returns`;
/** The release notes (KO-1008). */
export const NOTES_ROUTE = "/notes";
/** The acceptance report (KO-1009). */
export const REPORT_ROUTE = "/report";

/** The page shown, or why there is none: no signed version, or a version not built yet. */
export type Page =
  | "noVersion"
  | "notBuilt"
  | "proposal"
  | "campaign"
  | { readonly group: string }
  | { readonly feature: string }
  | { readonly trial: string; readonly fromReturns?: boolean }
  | "returns"
  | { readonly return: string }
  | "notes"
  | "report";
