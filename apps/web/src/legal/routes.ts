/** The stable public addresses of the legal pages (KO-309): linked from the team's and the client's footers (not the client's code screen, a board without footer) and from the account menu. */
export const LEGAL_ROUTES = { privacy: "/privacy", legal: "/legal" } as const;

/** A legal page's address in the language the person is reading Koklo in (the pages take `?lang=`). */
export function legalHref(
  route: (typeof LEGAL_ROUTES)[keyof typeof LEGAL_ROUTES],
  locale: string,
): string {
  return `${route}?lang=${locale.toLowerCase().startsWith("fr") ? "fr" : "en"}`;
}
