/**
 * Pure rules of a ticket's page and of its brief (sprint 9, KO-905): the scenario tag of a feature's criteria, the
 * branch and pull request conventions a coding agent follows, and which entries of the project's log speak of a ticket.
 */
import { ticketKey } from "./tickets.ts";

/** `F-016` → `@TS-016`: the tag the tests of the feature's criteria carry, one scenario per criterion. */
export function scenarioTag(featureId: string): string {
  return `@TS-${featureId.replace(/^F-/i, "")}`;
}

/**
 * `F-016`, 1 → `@TS-016-1`: the tag the test of one criterion carries (sprint 10, KO-1002), so the acceptance campaign
 * knows which criterion it proves. A test carrying only the feature's `@TS-016` still counts for every criterion of it.
 */
export function criterionTag(featureId: string, criterion: number): string {
  return `${scenarioTag(featureId)}-${criterion}`;
}

/** How long the branch's slug may be, after `tk-110-`. */
const SLUG_MAX = 40;

/** `Payer l’acompte` → `payer-l-acompte`: lower case, accents dropped, words joined by hyphens. */
export function slugOf(title: string): string {
  const words = title
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "");
  let slug = "";
  for (const word of words) {
    const next = slug ? `${slug}-${word}` : word;
    if (next.length > SLUG_MAX) break;
    slug = next;
  }
  return slug;
}

/** `tk-110-payer-l-acompte`: the branch the ticket's pull request comes from (KO-907 finds it by this prefix). */
export function branchOf(number: number, title: string): string {
  const slug = slugOf(title);
  return slug ? `tk-${number}-${slug}` : `tk-${number}`;
}

/** `(TK-110)`: how the ticket's pull request title ends. */
export const pullRequestSuffix = (number: number): string => `(${ticketKey(number)})`;

/** `koklo tickets screen push TK-110`: the command that pushes the built screen's boxes (KO-908). */
export const screenPushCommand = (number: number): string =>
  `koklo tickets screen push ${ticketKey(number)}`;

/** An entry of the project's log, as far as the history reads it. */
export interface LogFact {
  readonly operationId: string;
  readonly message: { readonly key: string; readonly params: Readonly<Record<string, unknown>> };
}

const numberOf = (value: unknown): number | null => {
  const found = typeof value === "string" ? /^TK-(\d+)$/.exec(value) : null;
  return found ? Number(found[1]) : null;
};

/**
 * Whether an entry of the log speaks of the ticket: a Tickets operation naming it (`key` TK-110: moved, given, flagged,
 * its pull request), or the creation of the tickets it was one of (`first` to `last`).
 */
export function speaksOf(entry: LogFact, number: number): boolean {
  if (!entry.operationId.startsWith("tickets.")) return false;
  const { params } = entry.message;
  if (numberOf(params.key) === number) return true;
  const first = numberOf(params.first);
  const last = numberOf(params.last);
  return first !== null && last !== null && first <= number && number <= last;
}
