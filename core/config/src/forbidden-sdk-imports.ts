/**
 * Guard of the AI SDKs (TK-95, ADR 0015): the Vercel AI SDK, its adapters and the Anthropic SDK
 * live only in `core/llm`. This module detects their imports and their declarations.
 */
const SDK_NAME = /^(?:ai|@ai-sdk\/[^/]+|@openrouter\/[^/]+|@anthropic-ai\/[^/]+)$/;
const SDK_SPECIFIER = /^(?:ai|@ai-sdk\/[^/]+|@openrouter\/[^/]+|@anthropic-ai\/[^/]+)(?:\/.*)?$/;

const STRING_OR_COMMENT = /(["'`])(?:\\[\s\S]|(?!\1)[^\\])*\1|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;

const withoutComments = (source: string): string =>
  source.replace(STRING_OR_COMMENT, (token) =>
    token.startsWith("/") ? token.replace(/[^\n]/g, " ") : token,
  );

const IMPORT_FORMS: readonly RegExp[] = [
  /\b(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1/g,
  /\bimport\s*(['"])([^'"]+)\1/g,
  /\b(?:import|require)\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g,
];

/** AI SDK specifiers found in a source (static import, dynamic import, require, export-from). */
export function findForbiddenSdkImports(source: string): string[] {
  const code = withoutComments(source);
  return IMPORT_FORMS.flatMap((form) =>
    [...code.matchAll(form)].map((match) => ({ at: match.index, specifier: match[2] as string })),
  )
    .filter(({ specifier }) => SDK_SPECIFIER.test(specifier))
    .sort((a, b) => a.at - b.at)
    .map(({ specifier }) => specifier);
}

const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

/** AI SDK names declared in a `package.json`, across all dependency fields. */
export function findForbiddenSdkDependencies(
  manifest: Partial<Record<(typeof DEPENDENCY_FIELDS)[number], Record<string, string>>>,
): string[] {
  return DEPENDENCY_FIELDS.flatMap((field) => Object.keys(manifest[field] ?? {})).filter((name) =>
    SDK_NAME.test(name),
  );
}
