import { TrustedInterpolationError } from "./llm-errors.ts";

/** Module token: only `trusted` can build a `Trusted`. */
const TOKEN = Symbol("trusted");

/** Instruction written by Koklo; built only by the ``trusted`...` `` tag. */
export class Trusted {
  readonly #text: string;

  private constructor(token: symbol, text: string) {
    if (token !== TOKEN) {
      throw new TypeError("Trusted ne se construit que par l'étiquette trusted");
    }
    this.#text = text;
    Object.freeze(this);
  }

  static reveal(trusted: Trusted): string {
    return trusted.#text;
  }
}

const build = Trusted as unknown as new (token: symbol, text: string) => Trusted;

/** Exact shape of a tag call: `strings` and `strings.raw` frozen, of the same length. */
const isTemplateObject = (strings: unknown): boolean => {
  if (!Array.isArray(strings) || !Object.isFrozen(strings)) {
    return false;
  }
  const raw: unknown = (strings as { raw?: unknown }).raw;
  return (
    Array.isArray(raw) &&
    Object.isFrozen(raw) &&
    raw.length === strings.length &&
    strings.every((part) => typeof part === "string") &&
    raw.every((part) => typeof part === "string")
  );
};

/** Template tag without interpolation: the values are typed `never`. */
export const trusted = (strings: TemplateStringsArray, ...values: never[]): Trusted => {
  if (!isTemplateObject(strings)) {
    throw new TypeError("trusted s'utilise comme étiquette de gabarit");
  }
  if (values.length > 0) {
    throw new TrustedInterpolationError();
  }
  return new build(TOKEN, strings.join(""));
};

export const revealTrusted = (value: Trusted): string => Trusted.reveal(value);

/**
 * Joins instructions written by Koklo into one (a shared frame, then a module's instructions). Only `Trusted` values go
 * in, so no data can enter through here: it is not an interpolation.
 */
export const joinTrusted = (...parts: readonly Trusted[]): Trusted => {
  const strings = [parts.map((part) => Trusted.reveal(part)).join("\n\n")];
  Object.defineProperty(strings, "raw", { value: Object.freeze([...strings]) });
  Object.freeze(strings);
  return trusted(strings as unknown as TemplateStringsArray);
};
