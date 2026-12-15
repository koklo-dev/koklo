/** Characters that mean something to Mermaid (delimiters, statements, `%%` comments): replaced by their `#<code>;` entity. */
const SPECIAL = /[#"&;<>|[\]{}()`%\\]/g;
const BREAKS = /[\p{Cc}\u2028\u2029]+/gu;

/**
 * Safe plain text for a Mermaid label: line breaks and control characters brought down to a space, special characters
 * replaced by their numeric entity. The result fits on one line, without `;`, quote or tag (apart from entities).
 */
export const mermaidText = (value: string): string =>
  value
    .replace(BREAKS, " ")
    .replace(SPECIAL, (char) => `#${char.codePointAt(0)};`)
    .trim();

/** Node or participant identifier: `C-api` -> `C_api` (the hyphen is not allowed everywhere). */
export const mermaidId = (id: string): string => id.replace(/[^A-Za-z0-9_]/g, "_");
