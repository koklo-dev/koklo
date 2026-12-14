import type { Contract, CoreOperationsContract } from "@koklo/contract";
import { TIME_ZONE_HEADER } from "@koklo/kit";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";

/** The browser's IANA time zone, read at each call: a laptop that travels follows its clock. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * Same origin as the screen: the session cookie goes with every call. The browser's time zone goes too: the API uses
 * it for a person who has not confirmed hers yet (KO-022), without saving it; `Accept-Language` does the same for the
 * language.
 */
const link = new RPCLink({
  url: `${window.location.origin}/rpc`,
  headers: () => ({ [TIME_ZONE_HEADER]: browserTimeZone() }),
});

/**
 * The hand-written routes (until KO-019 ports them) and the core's operations (the bell, search ⌘K), both under
 * `/rpc`. Modules' operations get their typed client from `@koklo/contract/client`.
 */
export const client: ContractRouterClient<Contract & CoreOperationsContract> =
  createORPCClient(link);
export const orpc = createTanstackQueryUtils(client);
