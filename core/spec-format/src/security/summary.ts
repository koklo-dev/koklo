import {
  type DataEntry,
  SECURITY_LIMITS,
  type SecuritySummary,
  SUMMARY_SECTIONS,
  type SummaryKey,
} from "../entities/index.ts";
import { isPersonalData } from "./blockers.ts";
import { groupedBy } from "./group.ts";
import { oneLineOf, technicalTraceIn } from "./text.ts";

/**
 * Client summary (TK-117, B796, B800). The "Combien de temps on garde" card is composed by the code from the entered
 * durations only: no default duration, no suggestion from the agent (A7). Pure functions.
 */
export const RETENTION_UNDECIDED = "À décider";
const NAMES_PER_SENTENCE = 5;

/** Entered text repeated to the client: on one line, replaced if it carries a technical trace. */
const plain = (text: string, fallback: string): string => {
  const line = oneLineOf(text, SECURITY_LIMITS.line).replace(/^[#\s]+/, "");
  return line === "" || technicalTraceIn(line) ? fallback : line;
};

function sentence(entries: readonly DataEntry[], value: string): string {
  const names = [...new Set(entries.map((entry) => plain(entry.donnee, "Une donnée")))];
  const others = names.length - NAMES_PER_SENTENCE;
  const shown = names.slice(0, NAMES_PER_SENTENCE).join(", ");
  return `${shown}${others > 0 ? ` et ${others} autres` : ""} : ${value.replace(/\.+$/, "")}.`;
}

/** Sentences that fit in the given room, in order. */
function fitting(sentences: readonly string[], room: number): string[] {
  let used = 0;
  return sentences.filter((text) => {
    used += text.length + 1;
    return used <= room;
  });
}

/** Entered durations, grouped; data about a person without a duration stays "to be decided". */
export function retentionText(entries: readonly DataEntry[]): string {
  const decided = entries.filter((entry) => entry.conservation !== undefined);
  if (decided.length === 0) return RETENTION_UNDECIDED;
  const groups = groupedBy(decided, (entry) => entry.conservation as string);
  const sentences = [...groups].map(([duration, group]) =>
    sentence(group, plain(duration, "à préciser")),
  );
  const pending = entries.filter(
    (entry) => entry.conservation === undefined && isPersonalData(entry.categorie),
  );
  const last = pending.length === 0 ? [] : [sentence(pending, "à décider")];
  const room = SECURITY_LIMITS.text - (last[0]?.length ?? 0);
  return [...fitting(sentences, room), ...last].join(" ");
}

export interface SummaryCard {
  readonly key: SummaryKey;
  readonly title: string;
  readonly text: string;
}

/** The seven cards, in order: the file's text, except retention, recomposed when read. */
export const summaryCards = (
  summary: SecuritySummary,
  entries: readonly DataEntry[],
): SummaryCard[] =>
  SUMMARY_SECTIONS.map(({ key, title }) => ({
    key,
    title,
    text: key === "conservation" ? retentionText(entries) : summary[key],
  }));
