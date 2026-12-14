import type { Contract, CoreOperationsContract } from "@koklo/contract";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";

/** Même origine que l'écran : le cookie de session part avec chaque appel. */
const link = new RPCLink({ url: `${window.location.origin}/rpc` });

/**
 * The hand-written routes (until KO-019 ports them) and the core's operations (the bell, search ⌘K), both under
 * `/rpc`. Modules' operations get their typed client from `@koklo/contract/client`.
 */
export const client: ContractRouterClient<Contract & CoreOperationsContract> =
  createORPCClient(link);
export const orpc = createTanstackQueryUtils(client);
