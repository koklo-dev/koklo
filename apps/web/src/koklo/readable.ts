/** What Koklo's thread shows in place of operation ids and raw JSON: sentences and labelled rows. */

/** `idea.updatePage` or `tool-idea_updatePage` → `Idea update page`. */
export function humanize(name: string): string {
  const words = name
    .replace(/^tool-/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[._-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The operation's sentence from the registry, cut to its first sentence; the humanized id when there is none. */
export function sentenceOf(summary: string | undefined, operationId: string): string {
  const first =
    (summary ?? "")
      .trim()
      .split(/(?<=[.!?])\s/)[0]
      ?.replace(/[.]$/, "") ?? "";
  if (first === "") return humanize(operationId);
  return first.length > 100 ? `${first.slice(0, 99).trimEnd()}…` : first;
}

export interface Row {
  readonly label: string;
  readonly value: string;
}

export interface ValueWords {
  readonly yes: string;
  readonly no: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One value as a person reads it: text as is, yes or no, a list joined, a record as `label: value`. */
export function readableValue(value: unknown, words: ValueWords): string {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? words.yes : words.no;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map((item) => readableValue(item, words)).join(", ");
  if (value !== null && typeof value === "object") {
    return Object.entries(value)
      .filter(([, item]) => item !== null && item !== undefined)
      .map(([key, item]) => `${humanize(key)}: ${readableValue(item, words)}`)
      .join("; ");
  }
  return "";
}

/** The rows of a confirmation card: what would be done, without the ids that mean nothing to a person. */
export function rowsOf(input: unknown, words: ValueWords): Row[] {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return [];
  return Object.entries(input as Record<string, unknown>)
    .filter(([key, value]) => !(/id$/i.test(key) && typeof value === "string" && UUID.test(value)))
    .map(([key, value]) => ({ label: humanize(key), value: readableValue(value, words) }))
    .filter((row) => row.value !== "");
}
