import type { Contract } from "@koklo/contract";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";

/** Même origine que l'écran : le cookie de session part avec chaque appel. */
const link = new RPCLink({ url: `${window.location.origin}/rpc` });

export const client: ContractRouterClient<Contract> = createORPCClient(link);
export const orpc = createTanstackQueryUtils(client);
