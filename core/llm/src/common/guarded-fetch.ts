import { boundedResponse } from "./bounded-body.ts";
import type { ErrorContext } from "./diagnostic.ts";
import type { FetchLike } from "./fetch-like.ts";

const urlOf = (input: Parameters<typeof fetch>[0]): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

/**
 * `fetch` given to the SDK: never a redirect, response body capped. `inner` is read on each
 * call (`globalThis.fetch` by default), so that the tests' simulated transport replaces it.
 */
export const guardedFetch =
  (inner: FetchLike | undefined, context: ErrorContext): typeof fetch =>
  async (input, init) => {
    const send = inner ?? (globalThis.fetch as FetchLike);
    const response = await send(urlOf(input), { ...init, redirect: "error" });
    return boundedResponse(response, context);
  };
