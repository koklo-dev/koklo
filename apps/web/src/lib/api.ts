import type { Contract } from "@koklo/contract";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";

/** Identité de développement, en attendant la connexion (étape 2). */
export const devUser = (): string => localStorage.getItem("koklo.devUser") ?? "Jo";

const link = new RPCLink({
  url: `${window.location.origin}/rpc`,
  headers: () => ({ "x-koklo-dev-user": devUser() }),
});

export const client: ContractRouterClient<Contract> = createORPCClient(link);
export const orpc = createTanstackQueryUtils(client);
