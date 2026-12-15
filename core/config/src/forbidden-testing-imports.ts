/**
 * Import guard of the fakes (TK-54a, 50c non-blocking item no. 1): production code never imports
 * `@koklo/domain/testing` or `@koklo/llm/testing`. First net (source test); the second is the
 * Biome rule `noRestrictedImports` of `biome.json`.
 */
export const FORBIDDEN_TESTING_SPECIFIERS: readonly string[] = [
  "@koklo/domain/testing",
  "@koklo/llm/testing",
];

/** Published package (`testing` subpath, deep or in `dist`) or a relative path leading to it. */
const FORBIDDEN_SPECIFIER =
  /^(?:@koklo\/(?:domain|llm)\/(?:[^/]+\/)*testing(?:\/|$)|\.{1,2}\/(?:[^'"]*\/)?(?:domain|llm)\/(?:[^'"]*\/)?testing(?:\/|$))/;

/** String (single quotes, double quotes or template) or comment, in reading order. */
const STRING_OR_COMMENT = /(["'`])(?:\\[\s\S]|(?!\1)[^\\])*\1|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;

/** Replaces comments with blanks; strings are kept (and their `//` too). */
const withoutComments = (source: string): string =>
  source.replace(STRING_OR_COMMENT, (token) =>
    token.startsWith("/") ? token.replace(/[^\n]/g, " ") : token,
  );

/** Recognized import forms; the specifier is the last capture group. */
const IMPORT_FORMS: readonly RegExp[] = [
  /\b(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1/g,
  /\bimport\s*(['"])([^'"]+)\1/g,
  /\b(?:import|require)\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g,
];

/** Forbidden specifiers found in a source (static import, dynamic import, require, export-from). */
export function findForbiddenTestingImports(source: string): string[] {
  const code = withoutComments(source);
  return IMPORT_FORMS.flatMap((form) =>
    [...code.matchAll(form)].map((match) => ({ at: match.index, specifier: match[2] as string })),
  )
    .filter(({ specifier }) => FORBIDDEN_SPECIFIER.test(specifier))
    .sort((a, b) => a.at - b.at)
    .map(({ specifier }) => specifier);
}
