import {
  type BoundMessages,
  bindMessages,
  createTranslator,
  kitMessages,
  type MessageCatalog,
  resolveLocale,
  textDirection,
} from "@koklo/kit";
import { createContext, type ReactNode, useContext, useEffect, useMemo } from "react";
import * as webMessages from "../generated/paraglide/messages/_index.js";

/** The screen's own catalog (`src/messages/{fr,en}.json`), compiled by Paraglide JS. */
export type WebMessages = BoundMessages<typeof webMessages>;
/** A key whose message takes no parameters: what a table of labels (apps, statuses) can hold. */
export type WebMessageKey = {
  [K in keyof WebMessages]: [] extends Parameters<WebMessages[K]> ? K : never;
}[keyof WebMessages];

/**
 * The locale of this document, in the order of ADR 0007. The person's and the organization's settings arrive with
 * KO-022; until then the browser's languages decide, then `en`.
 */
export function browserLocale(): string {
  return resolveLocale(navigator.languages);
}

/** Sets `lang` and `dir` on the document, so screen readers, hyphenation and logical CSS properties follow. */
export function applyDocumentLocale(locale: string): void {
  document.documentElement.lang = locale;
  document.documentElement.dir = textDirection(locale);
}

const LocaleContext = createContext<string>("en");

export function LocaleProvider({ locale, children }: { locale: string; children: ReactNode }) {
  useEffect(() => applyDocumentLocale(locale), [locale]);
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): string {
  return useContext(LocaleContext);
}

/** The screen's messages in the current language: `m["web.signIn.intro"]()`, keys and parameters typed. */
export function useMessages(): WebMessages {
  const locale = useLocale();
  return useMemo(() => bindMessages(webMessages, locale), [locale]);
}

const NO_CATALOGS: readonly MessageCatalog[] = [];

/**
 * Key-based translation for messages known only at run time (Kit error keys, stored messages), and for the modules'
 * keys when their catalogs are given (app titles, sidebars, widgets).
 */
export function useTranslate(catalogs: readonly MessageCatalog[] = NO_CATALOGS) {
  const locale = useLocale();
  return useMemo(
    () => createTranslator([kitMessages, webMessages, ...catalogs]).forLocale(locale),
    [locale, catalogs],
  );
}

/** A message key and its parameters, as a failed call carries them for the reader's screen to translate (ADR 0007). */
export interface ErrorMessage {
  readonly key: string;
  readonly params: Record<string, string | number>;
}

type ErrorShape = {
  readonly key?: unknown;
  readonly params?: unknown;
  readonly data?: {
    readonly key?: unknown;
    readonly messageKey?: unknown;
    readonly params?: unknown;
  };
} | null;

/**
 * The message key of a failed call: `data.key` from an operation route (oRPC), `key` from a rate-limited sign-in route
 * (KO-026); undefined for an error that carries none.
 */
export function errorMessageOf(error: unknown): ErrorMessage | undefined {
  const value = error as ErrorShape;
  const key = value?.data?.key ?? value?.data?.messageKey ?? value?.key;
  if (typeof key !== "string") return undefined;
  const params = (value?.data ? value.data.params : value?.params) ?? {};
  return { key, params: params as ErrorMessage["params"] };
}

/**
 * The text of a failed call for people. A Kit error carries a message key and its parameters (ADR 0007), translated
 * here in the reader's language; other errors keep the server's message until every door sends keys (KO-003).
 */
export function useErrorText(): (error: unknown) => string {
  const t = useTranslate();
  return (error) => {
    const message = errorMessageOf(error);
    if (message) return t(message);
    return error instanceof Error ? error.message : String(error);
  };
}
