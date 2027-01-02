/**
 * Classifying the returns (sprint 10, KO-1007), pure: Koklo proposes a class, a person picks one; a defect becomes a
 * ticket of the version, a change request goes into the next version (else "Later"). The operations give the facts,
 * the window gives the words.
 */

/** The classes a person picks (and Koklo proposes): a blocking defect, a minor one, or a change request. */
export const CLASSES = ["blocking", "minor", "change"] as const;
export type ReturnClass = (typeof CLASSES)[number];

/** Koklo's reason, one or two sentences. */
export const REASON_MAX = 400;
/** The team's note to the client, written when it classifies. */
export const NOTE_MAX = 500;
/** A return the team adds: its title, as a ticket's. */
export const RETURN_TITLE_MAX = 200;

/** Where a change request is planned when no unsigned version follows the one tried. */
export const LATER = "later";

/** A version as `versions.list` gives it, as far as the classification reads it. */
export interface VersionFact {
  readonly number: string;
  readonly state: string;
}

/** The states of a version the client has not signed yet: a change request may still be planned in it. */
const UNSIGNED: ReadonlySet<string> = new Set([
  "ideas",
  "framing",
  "with_client",
  "changes_requested",
]);

const parts = (number: string) => number.split(".").map((part) => Number(part));

/** Whether version `a` comes after version `b` (`0.2.0` after `0.1.0`). */
export function isAfter(a: string, b: string): boolean {
  const [left, right] = [parts(a), parts(b)];
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/**
 * The version a change request goes into (the sprint's decision): the lowest unsigned version after the one tried, or
 * null ("Later") when there is none.
 */
export function nextVersionOf(versions: readonly VersionFact[], tried: string): string | null {
  const next = versions
    .filter((version) => UNSIGNED.has(version.state) && isAfter(version.number, tried))
    .sort((a, b) => (isAfter(a.number, b.number) ? 1 : -1));
  return next[0]?.number ?? null;
}

/** Koklo's proposal as its model answers it: kept only when its class is one of the three and it says why briefly. */
export function proposalOf(given: unknown): { class: ReturnClass; reason: string } | null {
  if (!given || typeof given !== "object") return null;
  const { class: picked, reason } = given as { class?: unknown; reason?: unknown };
  if (typeof picked !== "string" || !(CLASSES as readonly string[]).includes(picked)) return null;
  if (typeof reason !== "string") return null;
  const said = reason.trim().replace(/\s+/g, " ");
  if (said === "" || said.length > REASON_MAX) return null;
  return { class: picked as ReturnClass, reason: said };
}

/** A return's facts as the classification reads them. */
export interface ClassFact {
  readonly class: string;
  readonly ticket: string | null;
  readonly ticketState: string | null;
  readonly plannedIn: string | null;
}

/**
 * Why a return's class may not change now, or null: a change request already planned (no way back from the next
 * version yet), a defect whose ticket was started (it stays a defect: its kind changes only while the ticket is to do),
 * or a defect whose ticket exists asked to become a change request (its ticket is not withdrawn).
 */
export function lockedBecause(
  fact: ClassFact,
  wanted: ReturnClass,
): "planned" | "started" | "ticket" | null {
  if (fact.class === wanted) return null;
  if (fact.class === "change" && fact.plannedIn) return "planned";
  if (!fact.ticket) return null;
  if (wanted === "change") return "ticket";
  return fact.ticketState && fact.ticketState !== "to_do" ? "started" : null;
}

/** What follows a return in the list (`Suite`): Koklo's proposal, its ticket, where it was planned, or nothing yet. */
export type FollowUp =
  | { readonly kind: "none" }
  | { readonly kind: "proposed"; readonly class: ReturnClass }
  | {
      readonly kind: "ticket";
      readonly key: string;
      readonly state: string;
      readonly assignee: string | null;
      readonly doneAt: string | null;
    }
  | { readonly kind: "planned"; readonly version: string | null };

export function followUpOf(
  row: {
    readonly class: string;
    readonly proposedClass: string | null;
    readonly plannedIn: string | null;
  },
  ticket: {
    readonly key: string;
    readonly state: string;
    readonly assignee: string | null;
    readonly doneAt: string | null;
  } | null,
): FollowUp {
  if (row.class === "change") {
    return {
      kind: "planned",
      version: row.plannedIn && row.plannedIn !== LATER ? row.plannedIn : null,
    };
  }
  if ((row.class === "blocking" || row.class === "minor") && ticket) {
    return { kind: "ticket", ...ticket };
  }
  if (row.class === "to_classify" && row.proposedClass) {
    return { kind: "proposed", class: row.proposedClass as ReturnClass };
  }
  return { kind: "none" };
}

/** Lower case, without accents or extra spaces: `Créneau` and `creneau` are found alike. */
const folded = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr").replace(/\s+/g, " ").trim();

/** The returns whose title, words, trial key or ticket holds what was typed; all of them for an empty search. */
export function searchReturns<
  Row extends {
    readonly title: string;
    readonly words: string;
    readonly trial: string | null;
    readonly ticket: string | null;
  },
>(rows: readonly Row[], query: string): Row[] {
  const wanted = folded(query);
  if (wanted === "") return [...rows];
  return rows.filter((row) =>
    [row.title, row.words, row.trial ?? "", row.ticket ?? ""].some((text) =>
      folded(text).includes(wanted),
    ),
  );
}
