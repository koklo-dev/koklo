import { InvalidUntrustedOriginError } from "./llm-errors.ts";

/** Closed origins of an untrusted data item (TK-50a). */
export const UNTRUSTED_ORIGINS = [
  "spec-file",
  "client-suggestion",
  "ticket-comment",
  "issue",
  "pull-request",
  "git-content",
  "user-input",
  "brief",
  "model-output",
] as const;

export type UntrustedOrigin = (typeof UNTRUSTED_ORIGINS)[number];

/** Public guard of the closed list, exact case (validated again by `framePrompt`). */
export const isUntrustedOrigin = (value: unknown): value is UntrustedOrigin =>
  (UNTRUSTED_ORIGINS as readonly unknown[]).includes(value);

const MASK = (origin: string): string => `[untrusted:${origin}]`;
const INSPECT = Symbol.for("nodejs.util.inspect.custom");

/**
 * Immutable untrusted data item: the content is private and cannot be interpolated
 * (template, `String`, JSON, `util.inspect` give `[untrusted:<origin>]`).
 */
export class Untrusted {
  readonly origin: UntrustedOrigin;
  readonly #value: string;

  constructor(origin: UntrustedOrigin, value: string) {
    if (!isUntrustedOrigin(origin)) {
      throw new InvalidUntrustedOriginError();
    }
    this.origin = origin;
    this.#value = value;
    Object.freeze(this);
  }

  toString(): string {
    return MASK(this.origin);
  }

  toJSON(): string {
    return MASK(this.origin);
  }

  [INSPECT](): string {
    return MASK(this.origin);
  }

  /** Reserved to prompt framing: go through `revealUntrusted`. */
  static reveal(untrusted: Untrusted): string {
    return untrusted.#value;
  }
}

export const revealUntrusted = (untrusted: Untrusted): string => Untrusted.reveal(untrusted);
