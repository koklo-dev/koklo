import type { PlatformContract } from "@koklo/contract";
import { operationRoute } from "@koklo/contract/client";
import { newRequestId, REQUEST_ID_HEADER, TIME_ZONE_HEADER, tagRequestId } from "@koklo/kit";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { connection, isUnreachable } from "./connection.ts";

/** The browser's IANA time zone, read at each call: a laptop that travels follows its clock. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Where a call keeps its correlation id between the link's steps. */
type CallContext = { requestId?: string };
const requestIdIn = (context: object): string =>
  (context as CallContext).requestId ?? newRequestId();

/** Tells the connection whether a call reached the API; a call the screen cancelled says nothing. */
async function reportingFetch(request: Request, init: { redirect?: Request["redirect"] }) {
  try {
    const response = await fetch(request, init);
    if (isUnreachable(response)) connection.failed();
    else connection.reached();
    return response;
  } catch (error) {
    if (!request.signal.aborted) connection.failed();
    throw error;
  }
}

/**
 * Same origin as the screen: the session cookie goes with every call. The browser's time zone goes too: the API uses
 * it for a person who has not confirmed hers yet (KO-022), without saving it; `Accept-Language` does the same for the
 * language. Each call carries a new correlation id, which the API logs with its trace; a failed call keeps it, so an
 * error state can show its code (KO-028).
 */
const link = new RPCLink({
  url: `${window.location.origin}/rpc`,
  interceptors: [
    async ({ next, ...options }) => {
      const requestId = newRequestId();
      try {
        return await next({ ...options, context: { ...options.context, requestId } });
      } catch (error) {
        throw tagRequestId(error, requestId);
      }
    },
  ],
  headers: (options) => ({
    [TIME_ZONE_HEADER]: browserTimeZone(),
    [REQUEST_ID_HEADER]: requestIdIn(options.context),
  }),
  fetch: reportingFetch,
});

/**
 * The core's operations (who is signed in, projects, sync, the bell, search ⌘K) and the temporary modules' (the
 * Functional app's spec items, the organization's settings, KO-019), all under `/rpc`. Modules' operations get their
 * typed client from `@koklo/contract/client`.
 */
export const client: ContractRouterClient<PlatformContract> = createORPCClient(link);
export const orpc = createTanstackQueryUtils(client);

/**
 * Any module's operation by its id, for the windows the shell hosts (`ModuleHost.call`): `idea.get` is
 * `/rpc/idea/get`. The input and output are checked by the API's schemas; the module's own screen types them.
 */
const moduleRoutes =
  createORPCClient<Record<string, Record<string, (input: unknown) => Promise<unknown>>>>(link);
export function callOperation<Output>(operationId: string, input: unknown): Promise<Output> {
  const { module, name } = operationRoute(operationId);
  const call = moduleRoutes[module]?.[name];
  if (!call) return Promise.reject(new Error(`No route for ${operationId}`));
  return call(input) as Promise<Output>;
}
