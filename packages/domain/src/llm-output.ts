import { LlmInvalidOutputError } from "./llm-errors.ts";

declare const unvalidatedBrand: unique symbol;
declare const validatedBrand: unique symbol;

/** Raw output of a model: never trusted, never usable as is. */
export type Unvalidated<T> = { readonly [unvalidatedBrand]: T };

/** Validated output: a proposal, never a decision. */
export type Validated<T> = {
  readonly [validatedBrand]: true;
  readonly status: "proposal";
  readonly value: T;
};

/** Marks a raw value as unvalidated (produced by the adapters). */
export const unvalidated = <T>(raw: T): Unvalidated<T> => raw as unknown as Unvalidated<T>;

const proposals = new WeakSet<object>();
const noop = (): void => undefined;

/** True for a thenable; a real promise is neutralized (no unhandled rejection). */
const isThenable = (value: unknown): boolean => {
  try {
    if (value instanceof Promise) {
      Promise.prototype.then.call(value, noop, noop);
      return true;
    }
    const candidate = value as { then?: unknown } | null;
    return (
      (typeof candidate === "object" || typeof candidate === "function") &&
      candidate !== null &&
      typeof candidate.then === "function"
    );
  } catch {
    return true;
  }
};

/**
 * The only path from `Unvalidated` to `Validated`; the failure repeats neither the output nor the message of
 * `parse`. An asynchronous or thenable `parse` is refused without calling `then`.
 */
export const validateLlmOutput = <T>(
  output: Unvalidated<unknown>,
  parse: (raw: unknown) => T,
): Validated<T> => {
  let value: T;
  try {
    value = parse(output as unknown);
  } catch {
    throw new LlmInvalidOutputError("shape");
  }
  if (isThenable(value)) {
    throw new LlmInvalidOutputError("not-synchronous");
  }
  const proposal = Object.freeze({ status: "proposal", value }) as unknown as Validated<T>;
  proposals.add(proposal);
  return proposal;
};

/** Runtime guard: true only for a proposal produced by `validateLlmOutput`. */
export const isValidated = (value: unknown): value is Validated<unknown> =>
  typeof value === "object" && value !== null && proposals.has(value);
