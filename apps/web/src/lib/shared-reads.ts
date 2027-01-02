import { operationRoute } from "@koklo/contract/client";
import { ORPCError } from "@orpc/client";
import { hashKey, type Query, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { callOperation } from "./api.ts";

/**
 * Reads the windows share (KO-1280). The desktop, the Framing folder and the Review each show `framing.overview`; read
 * separately after each change, one person's desktop made about 1,200 reads a minute. A shared read has one query key
 * per operation and input, one fetch in flight whatever the number of windows asking, and its answer is kept until an
 * event or a write says it changed (`useProjectEvents`, the host's `call`).
 */
const SHARED = "operation-read";

/** The key of one operation's read with its input: `["operation-read", "framing", "overview", { projectId }]`. */
export function operationKey(operationId: string, input: unknown): QueryKey {
  const { module, name } = operationRoute(operationId);
  return [SHARED, module, name, input ?? {}];
}

/** Every shared read of a module (`framing`), or every shared read at all. */
export function sharedReadsKey(module?: string): QueryKey {
  return module === undefined ? [SHARED] : [SHARED, module];
}

/** When each shared read last started, by its query's hash: a read started after a change already holds it. */
const startedAt = new Map<string, number>();

/**
 * Whether a shared read must be read again for changes the screen heard of up to `since` (a timestamp): not when its
 * last fetch started after them, as the window that made a change reads at once what it shows (KO-1280).
 */
export function staleSince(since: number): (query: Query) => boolean {
  return (query) => !((startedAt.get(query.queryHash) ?? Number.NEGATIVE_INFINITY) > since);
}

/**
 * The query options of a shared read, for `useQuery` (the desktop's Framing tile and badge menu) as for `sharedRead`:
 * kept until invalidated, a refused read tried again after the delay the API asks.
 */
export function sharedQuery<Output>(
  operationId: string,
  input: unknown,
  call: (operationId: string, input: unknown) => Promise<unknown> = callOperation,
) {
  const queryKey = operationKey(operationId, input);
  return {
    queryKey,
    queryFn: () => {
      startedAt.set(hashKey(queryKey), Date.now());
      return call(operationId, input) as Promise<Output>;
    },
    staleTime: Number.POSITIVE_INFINITY,
    retry: retryRateLimited,
    retryDelay: retryDelayOf,
  };
}

/** A refused read is tried again at most this often (KO-1280). */
export const RATE_LIMITED_RETRIES = 2;
/** A longer wait than this (the monthly AI budget) is not waited for: the refusal is shown. */
const LONGEST_WAIT_SECONDS = 60;

/**
 * The seconds the API asks to wait before trying a refused call again (`RATE_LIMITED`: the `Retry-After` it sends, also
 * in the error's parameters), or undefined for any other failure or a wait too long to make.
 */
export function retryAfterOf(error: unknown): number | undefined {
  if (!(error instanceof ORPCError) || error.code !== "TOO_MANY_REQUESTS") return undefined;
  const seconds = (error.data as { params?: { seconds?: unknown } } | undefined)?.params?.seconds;
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  return seconds <= LONGEST_WAIT_SECONDS ? seconds : undefined;
}

/** TanStack Query's `retry`: a refused read, twice at most; nothing else. */
export function retryRateLimited(failureCount: number, error: unknown): boolean {
  return retryAfterOf(error) !== undefined && failureCount < RATE_LIMITED_RETRIES;
}

/** The app's default `retry`: a refused read as above, any other failure three times as TanStack Query does. */
export function retryQuery(failureCount: number, error: unknown): boolean {
  return retryAfterOf(error) === undefined
    ? failureCount < 3
    : retryRateLimited(failureCount, error);
}

/** TanStack Query's `retryDelay`: the delay the API asked for, else TanStack Query's own backoff. */
export function retryDelayOf(failureCount: number, error: unknown): number {
  const seconds = retryAfterOf(error);
  return seconds === undefined ? Math.min(1000 * 2 ** failureCount, 30_000) : seconds * 1000;
}

/**
 * Reads an operation through the shared cache: the kept answer when nothing changed since, else one fetch, the same one
 * for every window asking meanwhile. A read still refused after its retries gives the last answer when there is one,
 * so a window keeps what it shows rather than an error.
 */
export async function sharedRead<Output>(
  queryClient: QueryClient,
  operationId: string,
  input: unknown,
  call: (operationId: string, input: unknown) => Promise<unknown> = callOperation,
): Promise<Output> {
  const options = sharedQuery<Output>(operationId, input, call);
  const { queryKey } = options;
  try {
    return await queryClient.fetchQuery(options);
  } catch (error) {
    const kept = queryClient.getQueryData<Output>(queryKey);
    if (kept !== undefined && retryAfterOf(error) !== undefined) return kept;
    throw error;
  }
}

/**
 * A window called one of a module's operations (a write, or a poll): what it reads next of that module must be fresh, so
 * the module's kept answers are marked stale, read again only when a window or the desktop asks for them next, not now.
 * What the call changed elsewhere reaches the other modules' reads with its events, or the window's `host.changed()`.
 */
export function markModuleReadsStale(queryClient: QueryClient, operationId: string): Promise<void> {
  const { module } = operationRoute(operationId);
  return queryClient.invalidateQueries({ queryKey: sharedReadsKey(module), refetchType: "none" });
}
