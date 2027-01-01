/**
 * A small reader of the CSS a mockup writes (KO-803), pure: the rules of a `<style>` block with their selectors, and
 * the declarations of a rule or of a `style` attribute. It reads what the sanitizer kept (no `@import`, no external
 * URL); nested at-rules (`@media`, `@supports`, `@layer`, `@container`, `@keyframes`) give their rules, prefixed by
 * nothing: the check says where a colour is used by the rule's own selector.
 */

export interface Declaration {
  readonly property: string;
  readonly value: string;
}

export interface Rule {
  /** The rule's selector (`.cta`, `:root`), or the at-rule's prelude (`@font-face`). */
  readonly selector: string;
  readonly declarations: readonly Declaration[];
}

/** The at-rules whose block holds rules, not declarations. */
const NESTING =
  /^@(?:media|supports|layer|container|document|scope|starting-style|(?:-\w+-)?keyframes)\b/i;

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "");

/** Splits on a character outside strings and brackets. */
function splitTop(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] as string;
    if (quote) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth = Math.max(0, depth - 1);
    else if (char === separator && depth === 0) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** The declarations of a block or a `style` attribute: `color: #fff; font: 600 15px "Inter"`. */
export function declarationsOf(block: string): Declaration[] {
  return splitTop(stripComments(block), ";").flatMap((part) => {
    const colon = part.indexOf(":");
    if (colon <= 0) return [];
    const property = part.slice(0, colon).trim();
    const value = part
      .slice(colon + 1)
      .replace(/!important\s*$/i, "")
      .trim();
    if (!property || !value || /[{}]/.test(property)) return [];
    return [{ property: property.startsWith("--") ? property : property.toLowerCase(), value }];
  });
}

/** The rules of a style sheet, nested at-rules opened. */
export function rulesOf(css: string): Rule[] {
  const text = stripComments(css);
  const rules: Rule[] = [];
  let index = 0;
  let preludeStart = 0;
  let quote: string | null = null;
  while (index < text.length) {
    const char = text[index] as string;
    if (quote) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = null;
      index += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      index += 1;
      continue;
    }
    if (char === ";") {
      // A statement at-rule (`@charset`, `@layer a, b;`): nothing to read.
      preludeStart = index + 1;
      index += 1;
      continue;
    }
    if (char === "}") {
      preludeStart = index + 1;
      index += 1;
      continue;
    }
    if (char !== "{") {
      index += 1;
      continue;
    }
    const prelude = text.slice(preludeStart, index).trim();
    // The block's end, its brackets balanced.
    let depth = 1;
    let end = index + 1;
    let inner: string | null = null;
    while (end < text.length && depth > 0) {
      const at = text[end] as string;
      if (inner) {
        if (at === "\\") end += 1;
        else if (at === inner) inner = null;
      } else if (at === '"' || at === "'") inner = at;
      else if (at === "{") depth += 1;
      else if (at === "}") depth -= 1;
      end += 1;
    }
    const body = text.slice(index + 1, depth === 0 ? end - 1 : end);
    if (NESTING.test(prelude)) rules.push(...rulesOf(body));
    else if (prelude) rules.push({ selector: prelude, declarations: declarationsOf(body) });
    index = end;
    preludeStart = end;
  }
  return rules;
}

/** The families of a `font-family` value, unquoted, in order: `"Fraunces", Georgia, serif`. */
export function familiesOf(value: string): string[] {
  return splitTop(value, ",")
    .map((family) =>
      family
        .trim()
        .replace(/^(["'])(.*)\1$/, "$2")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
}

const FONT_SIZE =
  /^(?:\d*\.?\d+(?:px|em|rem|%|pt|pc|cm|mm|in|q|ex|ch|vw|vh|vmin|vmax|lh|rlh|cqw|cqh)|0|xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|smaller|larger|(?:calc|clamp|min|max|var)\(.*\))$/i;

/**
 * The families of a `font` shorthand, after its size (`600 21.5px/1.2 "Inter", sans-serif`); none when it names a
 * system font (`caption`, `menu`) or reads from a variable.
 */
export function shorthandFamiliesOf(value: string): string[] {
  const tokens = splitTop(value.trim(), " ").filter(Boolean);
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] as string;
    const size = token.split("/")[0] as string;
    if (!FONT_SIZE.test(size)) continue;
    let rest = tokens.slice(index + 1);
    // `15px / 1.5 Inter`: the line height written apart.
    if (token.endsWith("/")) rest = rest.slice(1);
    else if (rest[0] === "/") rest = rest.slice(2);
    else if (rest[0]?.startsWith("/")) rest = rest.slice(1);
    return familiesOf(rest.join(" "));
  }
  return [];
}
