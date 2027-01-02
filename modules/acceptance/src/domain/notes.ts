/**
 * The release notes (sprint 10, KO-1008), pure: one plain sentence per group of the signed version, for the client and
 * her team, and what comes next. Koklo writes them; each line is checked, and a line that fails the checks is written
 * by the rules from the group's description, as she read it when she signed.
 */

/** Who wrote the notes: Koklo, the rules (no AI, or no line of Koklo held), or the team by hand. */
export const NOTES_AUTHORS = ["koklo", "rules", "team"] as const;
export type NotesAuthor = (typeof NOTES_AUTHORS)[number];

/** A line of the notes, and whom they are written for (`Marie et l’équipe du salon`). */
export const NOTE_LINE_MAX = 200;
export const AUDIENCE_MAX = 80;

/** What a line for the client never holds: a feature, ticket or scenario number. */
const JARGON = /\b(?:F|TK|TS)-\d|@TS-/i;
/** Those numbers whole (`F-016`, `TK-115`, `@TS-016-1`), in parentheses or not, to take them out of a text. */
const NUMBERS = /\s*\(?@?\b(?:F|TK|TS)-[\d-]+\)?/gi;

/** One line of the notes: its group and its sentence. */
export interface NoteLine {
  readonly group: string;
  readonly text: string;
}

/** A group of the signed version, as the notes read it. */
export interface NotesGroup {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}

/** A sentence is held when it says something, fits, and names no number of the team's tools. */
export function lineHolds(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length <= NOTE_LINE_MAX && !JARGON.test(trimmed);
}

/** A text cut at a word within `max` characters, with an ellipsis when cut. */
function cut(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const head = flat.slice(0, max - 1);
  const space = head.lastIndexOf(" ");
  return `${(space > max / 2 ? head.slice(0, space) : head).replace(/[\s,;:.]+$/, "")}…`;
}

/** The rules' line of a group: its description as she signed it, its title without one; never a number. */
export function rulesLine(group: NotesGroup): string {
  const described = group.description.replace(NUMBERS, "").trim();
  return cut(described || group.title, NOTE_LINE_MAX);
}

/**
 * The notes from Koklo's lines: one per group in the spec's order, Koklo's when it holds, the rules' otherwise;
 * `worded` says whether any of Koklo's held.
 */
export function notesOf(
  groups: readonly NotesGroup[],
  given: readonly NoteLine[] | null,
): { lines: NoteLine[]; worded: boolean } {
  let worded = false;
  const lines = groups.map((group) => {
    const mine = given?.filter((line) => line.group === group.id) ?? [];
    const only = mine.length === 1 ? mine[0] : undefined;
    if (only && lineHolds(only.text)) {
      worded = true;
      return { group: group.id, text: only.text.replace(/\s+/g, " ").trim() };
    }
    return { group: group.id, text: rulesLine(group) };
  });
  return { lines, worded };
}

/** Whom the notes are written for, as Koklo wrote it when it holds (`Marie et l’équipe du salon`), else null. */
export function audienceOf(given: unknown): string | null {
  if (typeof given !== "string") return null;
  const flat = given.replace(/\s+/g, " ").trim();
  return flat.length > 0 && flat.length <= AUDIENCE_MAX && !JARGON.test(flat) ? flat : null;
}

/** The first letter lowered, so that titles join in one sentence (`la fidélité`), unless it starts an acronym. */
const lowered = (title: string) =>
  /^\p{Lu}\p{Lu}/u.test(title) ? title : title.charAt(0).toLowerCase() + title.slice(1);

/**
 * What comes next (`Pour la suite`), from the titles of what the next version adds: the requests planned from the
 * acceptance first, then its new features, each once, at most five (none when nothing is planned).
 */
export function laterTitles(planned: readonly string[], added: readonly string[]): string[] {
  const seen = new Set<string>();
  const titles: string[] = [];
  for (const title of [...planned, ...added]) {
    const key = title.trim().toLocaleLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    titles.push(title.trim());
  }
  return titles.slice(0, 5);
}

/** `Choisir le montant de l’acompte`, `La fidélité` → `Choisir le montant de l’acompte, la fidélité`. */
export function joinTitles(titles: readonly string[], and: string): string {
  const [first = "", ...rest] = titles;
  if (rest.length === 0) return first;
  const last = rest.at(-1) ?? "";
  const middle = rest.slice(0, -1).map(lowered);
  return [first, ...middle].join(", ") + ` ${and} ${lowered(last)}`;
}
