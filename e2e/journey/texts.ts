import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The interface texts the journey expects, read from the same catalogs the screens are built from: the journey asserts
 * what a person of that language reads, without copying sentences into the test (a rewording of a text does not break
 * it; a missing or untranslated one does). Only messages with `{name}` and the `{x, select, yes {…} other {…}}` of
 * the elision are handled: plural messages are written out where they are used.
 */
export type Language = "en" | "fr";

const FOLDERS = [
  "apps/web/src/messages",
  "modules/idea/src/messages",
  "modules/team/src/messages",
  "modules/framing/src/messages",
  "modules/functional/src/messages",
  "modules/review/src/messages",
  "modules/versions/src/messages",
  "modules/design/src/messages",
  "modules/mockups/src/messages",
  "modules/data/src/messages",
  "modules/technical/src/messages",
  "modules/tickets/src/messages",
  "modules/agents/src/messages",
  "modules/acceptance/src/messages",
  "core/shell/src/messages",
  "core/kit/src/messages",
];

function catalogOf(language: Language): Record<string, string> {
  const all: Record<string, string> = {};
  for (const folder of FOLDERS) {
    const path = fileURLToPath(new URL(`../../${folder}/${language}.json`, import.meta.url));
    Object.assign(all, JSON.parse(readFileSync(path, "utf8")) as Record<string, string>);
  }
  return all;
}

const CATALOGS: Record<Language, Record<string, string>> = {
  en: catalogOf("en"),
  fr: catalogOf("fr"),
};

const SELECT = /\{(\w+), select, yes \{([^{}]*)\} other \{([^{}]*)\}\}/g;

/** The text of `key` with its `{params}` filled. */
export function textOf(
  language: Language,
  key: string,
  params: Record<string, string | number> = {},
): string {
  const template = CATALOGS[language][key];
  if (template === undefined) throw new Error(`No ${language} message "${key}"`);
  // The params first, so that a select's branches may hold one (`{elide, select, yes {d’{agency}} …}`).
  return template
    .replace(/\{(\w+)\}/g, (_all, name: string) => String(params[name] ?? `{${name}}`))
    .replace(SELECT, (_all, name: string, yes: string, other: string) =>
      params[name] === "yes" ? yes : other,
    );
}

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A pattern for the text of `key`: the params given are exact, the ones left out match anything. */
export function patternOf(
  language: Language,
  key: string,
  params: Record<string, string | number> = {},
): RegExp {
  const filled = textOf(language, key, params);
  return new RegExp(escapeRe(filled).replace(/\\\{(\w+)\\\}/g, ".+?"));
}

/** Whether the elision of a French "de"/"d’" applies: the name starts with a vowel. */
export const elideOf = (name: string): "yes" | "no" =>
  /^[aeiouyàâäéèêëîïôöùûüh]/i.test(name) ? "yes" : "no";
