/**
 * Security texts (TK-117): one line per field, no control character, and never a technical trace in what
 * the client reads. Pure functions, without dependencies: the entities and the rules share them.
 */

/** Control characters and line separators; tab and line feed are judged separately. */
export const CONTROL_CHARACTERS = /[^\P{Cc}\t\n]|[\u2028\u2029]/u;

const BREAKS = /[\s\p{Cc}]+/gu;

/** Text brought onto one line, bounded: what is written in a generated file can open no other line. */
export function oneLineOf(text: string, max: number): string {
  const line = text.replace(BREAKS, " ").trim();
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
}

/** Start of a word: an identifier is never searched in the middle of another word. */
const WORD_START = "(?<![\\p{L}\\p{N}])";
const IDENTIFIERS = [
  "(?:F|R|ADR|AC)-\\d+",
  "SEC-[A-Za-z]?\\d+",
  "(?:NFR|ST|ENV|C|T|S|P|RL|PM|FX)-[a-z0-9]",
];
const SPEC_DIRS =
  "(?:security|api|data|tech|domain|features|architecture|quality|nfr|design|tests)";
const TRACES: readonly RegExp[] = [
  new RegExp(`${WORD_START}(?:${IDENTIFIERS.join("|")})`, "u"),
  /** Path or file name of the spec repository. */
  new RegExp(`${WORD_START}${SPEC_DIRS}/[\\w.-]+`, "u"),
  /\.(?:ya?ml|json|md|feature)\b/i,
  /** Commit fingerprint: 7 to 40 hexadecimal digits mixing letters and digits. */
  new RegExp(`${WORD_START}(?=[a-f]*\\d)(?=\\d*[a-f])[0-9a-f]{7,40}(?![\\p{L}\\p{N}])`, "u"),
];
const DASHES = /[\u2010-\u2015\u2212]/g;
const INVISIBLE = /[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g;

/** True if the text carries an identifier, a path or a SHA; dash variants and invisible characters are folded. */
export function technicalTraceIn(text: string): boolean {
  const folded = text.normalize("NFKC").replace(INVISIBLE, "").replace(DASHES, "-");
  return TRACES.some((trace) => trace.test(folded));
}

/** Body of a client summary card: without a technical trace, trimmed, and no line can open a title. */
export const isSummaryText = (text: string): boolean =>
  text === text.trim() && !/^\s*#/m.test(text) && !technicalTraceIn(text);
