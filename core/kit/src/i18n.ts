/**
 * Interface languages and translation (ADR 0007). Message catalogs are compiled by Paraglide JS from each package's
 * `src/messages/{locale}.json` (ICU MessageFormat 1); this file only routes a key to the right compiled function, in
 * the right language. It has no global state: the locale is always passed, so the same code serves the browser, the
 * API, the worker and email templates.
 */
import type { MessageRef } from "./context.ts";
import type { MessageParams } from "./errors.ts";

/** Interface languages shipped by Koklo. French is the reference language (the mockups' language). */
export const LOCALES = ["fr", "en"] as const;
export type Locale = (typeof LOCALES)[number];
/** The language every catalog is written in first. */
export const BASE_LOCALE: Locale = "fr";
/** The last step of the resolution order (person, organization, request, then this). */
export const FALLBACK_LOCALE: Locale = "en";

/** Languages written right to left; the shell sets `dir` from this, so components use logical CSS properties. */
const RTL_LANGUAGES = new Set(["ar", "ckb", "dv", "fa", "he", "ps", "sd", "ug", "ur", "yi"]);

/**
 * A compiled catalog: the namespace a package gets with
 * `import * as messages from "./generated/paraglide/messages/_index.js"`, keyed by `module.area.meaning`.
 */
export type MessageCatalog = object;

/** Translates a key (or a stored message) in one language. Never throws: an unknown key gives a generic text. */
export type Translate = (key: string | MessageRef, params?: MessageParams) => string;

/** The language part of a BCP 47 tag, if Koklo ships it: `fr-TG` gives `fr`, `de-DE` gives undefined. */
export function interfaceLanguage(tag: string | null | undefined): Locale | undefined {
  if (!tag) return undefined;
  try {
    const language = new Intl.Locale(tag).language;
    return LOCALES.find((locale) => locale === language);
  } catch {
    return undefined;
  }
}

/**
 * Picks the locale (a BCP 47 tag, region kept for formats) from candidates in priority order: the person's setting,
 * the organization's default, then the request's languages (ADR 0007). The first candidate whose language Koklo ships
 * wins; with none, `en`. The doors use `resolvePreferences`, which also negotiates `Accept-Language` (KO-022).
 */
export function resolveLocale(candidates: readonly (string | null | undefined)[]): string {
  for (const candidate of candidates) {
    if (candidate && interfaceLanguage(candidate)) {
      return Intl.getCanonicalLocales(candidate)[0] ?? candidate;
    }
  }
  return FALLBACK_LOCALE;
}

/** Writing direction of a locale, for the document's `dir` attribute. */
export function textDirection(locale: string): "ltr" | "rtl" {
  try {
    return RTL_LANGUAGES.has(new Intl.Locale(locale).language) ? "rtl" : "ltr";
  } catch {
    return "ltr";
  }
}

type AnyMessage = (inputs?: unknown, options?: { readonly locale?: Locale }) => string;

function messageOf(catalogs: readonly MessageCatalog[], key: string): AnyMessage | undefined {
  for (const catalog of catalogs) {
    const message = (catalog as Record<string, unknown>)[key];
    if (typeof message === "function") return message as AnyMessage;
  }
  return undefined;
}

/**
 * Builds the key-based translator behind `ctx.t`, from every loaded catalog (the Kit's own first, then each module's).
 * Typed calls are better where the key is known at build time: see `bindMessages`.
 */
export function createTranslator(catalogs: readonly MessageCatalog[]) {
  const has = (key: string) => messageOf(catalogs, key) !== undefined;
  const forLocale = (tag: string): Translate => {
    const locale = interfaceLanguage(tag) ?? FALLBACK_LOCALE;
    return (keyOrRef, params) => {
      const key = typeof keyOrRef === "string" ? keyOrRef : keyOrRef.key;
      const inputs = params ?? (typeof keyOrRef === "string" ? undefined : keyOrRef.params) ?? {};
      const message = messageOf(catalogs, key);
      if (message) return message(inputs, { locale });
      // A module removed since the message was stored: a generic text, never an error (KO-024).
      const missing = messageOf(catalogs, "kit.message.missing");
      const module = key.split(".")[0] ?? key;
      return missing ? missing({ module }, { locale }) : key;
    };
  };
  return { has, forLocale };
}

export type Translator = ReturnType<typeof createTranslator>;

type InputsOf<F> = F extends (...args: infer A) => string
  ? A extends [infer I, ...unknown[]]
    ? [inputs: I]
    : A extends [(infer I)?, ...unknown[]]
      ? [inputs?: I]
      : []
  : never;

/** A catalog whose messages are bound to one language: `m["web.signIn.title"]()`, keys and inputs still typed. */
export type BoundMessages<C> = {
  readonly [K in keyof C as C[K] extends (...args: never) => string ? K : never]: (
    ...args: InputsOf<C[K]>
  ) => string;
};

/** Binds a compiled catalog to a locale, for screens and email templates that know their keys at build time. */
export function bindMessages<C extends MessageCatalog>(catalog: C, tag: string): BoundMessages<C> {
  const locale = interfaceLanguage(tag) ?? FALLBACK_LOCALE;
  const bound: Record<string, (inputs?: unknown) => string> = {};
  for (const [key, message] of Object.entries(catalog)) {
    if (typeof message === "function") {
      bound[key] = (inputs) => (message as AnyMessage)(inputs ?? {}, { locale });
    }
  }
  return Object.freeze(bound) as BoundMessages<C>;
}

/** What a stored parameter may hold: a JSON scalar, so the entry renders the same in any language, years later. */
export type StoredParam = string | number | boolean;

/** The keys of a compiled catalog, e.g. `"example.log.waved"`. */
export type MessageKeyOf<C> = keyof BoundMessages<C> & string;

type StoredInputs<I> = { readonly [P in keyof I]: StoredParam };

/** The parameters a message needs, as Paraglide declares them, each one a storable value. */
export type MessageParamsOf<C, K extends keyof C> =
  InputsOf<C[K]> extends [inputs: infer I]
    ? [params: StoredInputs<I>]
    : InputsOf<C[K]> extends [inputs?: infer I]
      ? [params?: StoredInputs<NonNullable<I>>]
      : [];

/**
 * Typed stored messages (KO-024): `const message = messagesOf(exampleMessages)`, then
 * `message("example.log.waved", { name })` gives the `MessageRef` an operation's `log`, a notification or an email
 * stores. The key must exist in the catalog and the parameters must be exactly the ones its messages use, checked at
 * build time from the compiled Paraglide functions; a renamed key or a forgotten parameter fails `tsc`, not a reader.
 */
export function messagesOf<C extends MessageCatalog>(_catalog: C) {
  return <K extends MessageKeyOf<C>>(key: K, ...params: MessageParamsOf<C, K>): MessageRef =>
    params[0] === undefined ? { key } : { key, params: { ...params[0] } };
}
