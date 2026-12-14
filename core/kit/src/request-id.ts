/**
 * Correlation ids (KO-028): every request of the screen carries one, the API echoes it, logs it with the trace and
 * the screen shows its first characters in error states ("Code : 7F3A-21C9") so support can find the request.
 */

/** The header in which a request carries its correlation id, and in which the API echoes it. */
export const REQUEST_ID_HEADER = "koklo-request-id";

const REQUEST_ID = /^[0-9a-f]{32}$/;

/** A new correlation id: 32 lowercase hexadecimal characters, the shape of a trace id. */
export function newRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** True for an id `newRequestId` could have made; anything else a client sends is replaced. */
export function isRequestId(value: unknown): value is string {
  return typeof value === "string" && REQUEST_ID.test(value);
}

/** The code shown to the person: the id's first eight characters, in two groups (`7F3A-21C9`). */
export function supportCode(requestId: string): string {
  const head = requestId.slice(0, 8).toUpperCase();
  return `${head.slice(0, 4)}-${head.slice(4)}`;
}

const tagged = new WeakMap<object, string>();

/** Remembers which request an error came from, so an error state can show its code. */
export function tagRequestId<E>(error: E, requestId: string): E {
  if (typeof error === "object" && error !== null && !tagged.has(error))
    tagged.set(error, requestId);
  return error;
}

/** The id of the request an error came from, when it came from one. */
export function requestIdOf(error: unknown): string | undefined {
  return typeof error === "object" && error !== null ? tagged.get(error) : undefined;
}
