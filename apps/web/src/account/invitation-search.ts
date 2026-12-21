import { z } from "zod";

/**
 * The query of an invitation's page (KO-303): `go` (the round trip through the sign-in link, `?go=1`) and `error`. The
 * router reads a query value as JSON, so `?go=1` arrives as the number 1: it is read back as the text "1", never refused,
 * or the page of every invited person would fail on her way back from the sign-in link (found by the journey, KO-309).
 */
const queryText = z.union([z.string(), z.number()]).transform(String).optional().catch(undefined);

export const invitationSearch = z.object({ go: queryText, error: queryText });

export type InvitationSearch = z.infer<typeof invitationSearch>;
