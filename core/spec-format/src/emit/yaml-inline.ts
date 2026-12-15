import { stringify } from "yaml";

/** List item in flow style: bare if it is safe, otherwise quoted as JSON (a comma or a bracket would cut the list). */
const inlineItem = (value: string): string =>
  /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) ? value : JSON.stringify(value);

/** YAML list in flow style on one line: `[a, "b c"]`. */
export const inlineList = (items: readonly string[] | undefined): string =>
  `[${(items ?? []).map(inlineItem).join(", ")}]`;

/** Safe YAML scalar on one line (JSON as fallback: valid YAML). */
export function yamlScalar(value: string): string {
  const text = stringify(value, { lineWidth: 0 }).trimEnd();
  return text.includes("\n") ? JSON.stringify(value) : text;
}

/** True for a single-line text, without a line control character or edge space. */
export const isOneLine = (value: string): boolean =>
  !/[\r\n\0\u2028\u2029]/.test(value) && value === value.trim();
