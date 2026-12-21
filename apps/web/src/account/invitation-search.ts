import { z } from "zod";

/**
 * The query of an invitation's page (KO-303): `go` (the round trip through the sign-in link, `?go=1`), `from` (`link` on the sign-in link's error address)
 * and `error` (the code Better Auth adds: `INVALID_TOKEN` for a link, a GitHub code for GitHub). The
 * router reads a query value as JSON, so `?go=1` arrives as the number 1: it is read back as the text "1", never refused,
 * or the page of every invited person would fail on her way back from the sign-in link (found by the journey, KO-309).
 */
const queryText = z.union([z.string(), z.number()]).transform(String).optional().catch(undefined);

export const invitationSearch = z.object({ go: queryText, from: queryText, error: queryText });

/**
 * What failed on the way back: the sign-in link (the address we gave Better Auth says `from=link`, whatever code it adds
 * to `error`) or GitHub (an `error` with no `from`).
 */
export function returnedFailure(search: {
  from?: string | undefined;
  error?: string | undefined;
}): "link" | "github" | undefined {
  if (search.from === "link") return "link";
  return search.error ? "github" : undefined;
}

export type InvitationSearch = z.infer<typeof invitationSearch>;
