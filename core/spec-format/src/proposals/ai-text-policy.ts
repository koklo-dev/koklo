import { z } from "zod";

/**
 * Content policy of a model output (D6). The output is hostile data: a text
 * field must contain no link, tag, image, control character or direction character.
 * Ordinary text (a lone "<" between spaces, single brackets, French quotation marks) is still accepted.
 */
const FORBIDDEN_CONTENT: readonly RegExp[] = [
  /https?:\/\//i, // web address
  /<[a-z/!]/i, // balise ou commentaire HTML
  /!\[/, // image markdown
  /\]\(/, // markdown link
];

/** C0 and C1 controls (line feed and tab are handled separately). */
const hasControlCharacter = (text: string): boolean =>
  Array.from(text).some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return (code <= 0x1f && code !== 0x0a && code !== 0x09) || (code >= 0x7f && code <= 0x9f);
  });
const DIRECTIONAL = /[\u061C\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/;
const LINE_BREAK = /[\n\r\t]/;

/** True if the text follows the policy; the NFKC form drops full-width variants. */
export function isSafeText(text: string, multiline: boolean): boolean {
  const folded = text.normalize("NFKC");
  if (hasControlCharacter(text) || DIRECTIONAL.test(text)) return false;
  if (!multiline && LINE_BREAK.test(text)) return false;
  return !FORBIDDEN_CONTENT.some((pattern) => pattern.test(folded) || pattern.test(text));
}

interface TextBounds {
  readonly min: number;
  readonly max: number;
  /** Several lines allowed (description, problem…); otherwise a single line. */
  readonly multiline?: boolean;
}

/** Text field of a model output: bounded, without forbidden content. The message repeats none of it. */
export const safeText = ({ min, max, multiline = false }: TextBounds) =>
  z
    .string()
    .min(min)
    .max(max)
    .refine((text) => isSafeText(text, multiline), "contenu non autorisé");
