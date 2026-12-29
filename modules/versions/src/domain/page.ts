/**
 * Pure rules of the version page (KO-506): its five steps, what keeps it from being submitted, what the client will
 * receive, and the once-a-day limit of the reminders. The API gives the facts, the screen gives the words.
 */

/** A version's states (ADR 0003), as `core/platform` names them. */
export const VERSION_STATES = [
  "ideas",
  "framing",
  "with_client",
  "changes_requested",
  "validated",
  "construction",
  "acceptance",
  "delivered",
] as const;
export type VersionState = (typeof VERSION_STATES)[number];

/** The five steps of a version, as the page draws them (Cadrage, Validation, Construction, Recette, Livraison). */
export const VERSION_STEPS = [
  "framing",
  "validation",
  "construction",
  "acceptance",
  "delivery",
] as const;
export type VersionStep = (typeof VERSION_STEPS)[number];
export type StepState = "done" | "current" | "todo";

const STEP_OF_STATE: Readonly<Record<VersionState, VersionStep>> = {
  ideas: "framing",
  framing: "framing",
  // The client asked for a change: the team frames again before submitting anew.
  changes_requested: "framing",
  with_client: "validation",
  // Signed: the construction is what comes next (sprint 6 signs).
  validated: "construction",
  construction: "construction",
  acceptance: "acceptance",
  delivered: "delivery",
};

/** Each step and where it stands: the ones before the version's are done; a delivered version has them all done. */
export function stepsOf(
  state: VersionState,
): { readonly id: VersionStep; readonly state: StepState }[] {
  const current = VERSION_STEPS.indexOf(STEP_OF_STATE[state]);
  return VERSION_STEPS.map((id, index) => ({
    id,
    state:
      index < current || state === "delivered" ? "done" : index === current ? "current" : "todo",
  }));
}

/** A version the client has not been given yet: submitting it is still to come. */
export const beforeSubmission = (state: VersionState): boolean =>
  state === "ideas" || state === "framing" || state === "changes_requested";

/** A version waiting for the client: she validates it, and may be reminded. */
export const withClient = (state: VersionState): boolean => state === "with_client";

/** Why a version cannot be submitted yet, in the order the page says them. */
export type Blocker = "submitted" | "notFrozen" | "toReview" | "reviewHidden" | "noClient";

export interface SubmitFacts {
  readonly state: VersionState;
  /** The Functional spec is frozen for the version (`version_deliverables`). */
  readonly functionalFrozen: boolean;
  /** Koklo's proposals still waiting in the Review, every deliverable taking part counted. */
  readonly toReview: number;
  /**
   * A deliverable taking part refused its Review counts to the person (Forbidden, NotFound): what waits there is not
   * known, so the version is not taken as reviewed.
   */
  readonly reviewHidden: boolean;
  /** The project has a client account that validates (role Client, arrived). */
  readonly hasClient: boolean;
}

/** What keeps the version from being submitted; none: it can go to the client. */
export function blockersOf(facts: SubmitFacts): Blocker[] {
  if (!beforeSubmission(facts.state)) return ["submitted"];
  return [
    ...(facts.functionalFrozen ? [] : (["notFrozen"] as const)),
    ...(facts.toReview > 0 ? (["toReview"] as const) : []),
    ...(facts.reviewHidden ? (["reviewHidden"] as const) : []),
    ...(facts.hasClient ? [] : (["noClient"] as const)),
  ];
}

/** The calendar day of an instant in a time zone, `2027-02-07`. */
export const dayIn = (at: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);

/**
 * Why the client may not be reminded now, or null when she may: one email a day at most, the submission's own counted,
 * so she never gets two on the same day (in the time zone of the person who reminds).
 */
export function remindRefusal(
  last: { readonly submittedAt: Date; readonly remindedAt: Date | null },
  now: Date,
  timeZone: string,
): "remindedToday" | "submittedToday" | null {
  const today = dayIn(now, timeZone);
  if (last.remindedAt && dayIn(last.remindedAt, timeZone) === today) return "remindedToday";
  return dayIn(last.submittedAt, timeZone) === today ? "submittedToday" : null;
}

/** First name: what the page and the emails call the client ("Marie"). */
export const firstNameOf = (name: string): string => name.trim().split(/\s+/)[0] ?? "";

/** `0.4.0` or `v0.4.0`, as `core/platform` reads a version number: three numbers of at most four digits. */
const NUMBER = /^v?(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/;

/** A typed version number without its `v` (`v0.4.0` gives `0.4.0`); undefined when it is not one. */
export function versionNumberOf(text: string): string | undefined {
  const match = NUMBER.exec(text.trim());
  return match ? `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}` : undefined;
}

/**
 * Why a number typed for a new version cannot be taken (KO-601): not a version number, or one the project already has;
 * null when it can. The API decides in the end (a number below a signed version, a version opened meanwhile).
 */
export function numberRefusal(
  typed: string,
  taken: readonly string[],
): { readonly reason: "invalid" } | { readonly reason: "taken"; readonly version: string } | null {
  const number = versionNumberOf(typed);
  if (!number) return { reason: "invalid" };
  return taken.includes(number) ? { reason: "taken", version: number } : null;
}

/** The states of a version the client signed: its content no longer changes (ADR 0003). */
const SIGNED: ReadonlySet<VersionState> = new Set([
  "validated",
  "construction",
  "acceptance",
  "delivered",
]);
export const signed = (state: VersionState): boolean => SIGNED.has(state);

/** `0.10.0` after `0.9.0`: version numbers compared as numbers. */
export function compareNumbers(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

interface VersionFacts {
  readonly number: string;
  readonly state: VersionState;
  readonly current: boolean;
}

/**
 * Where a version stands among the others, for its page (KO-602): the versions below it by number, the one just below
 * (what it starts from, and what its Changes tab compares with), and the current one it moves beside.
 */
export function placeAmong(number: string, versions: readonly VersionFacts[]) {
  const lower = versions
    .filter((version) => compareNumbers(version.number, number) < 0)
    .sort((a, b) => compareNumbers(a.number, b.number));
  return {
    lower: lower.map((version) => version.number),
    below: lower.at(-1) ?? null,
    current: versions.find((version) => version.current) ?? null,
  };
}

/**
 * The page a version gets (KO-602): the current one, and a signed one, keep the page of KO-506 (its steps and what comes
 * next); any other version moves beside the current one, and gets the page of the boards FinParV3 and
 * FinVersionsSuivante, with its elements.
 */
export const besideCurrent = (version: VersionFacts): boolean =>
  !version.current && !signed(version.state);

/**
 * Whether a version's page shows the tabs "Contenu" and "Changements depuis vX" (KO-602, filled by KO-607): once a lower
 * version exists to compare with, and once the version is framed. A version still at the ideas has nothing framed to
 * compare (board FinParV3 draws none).
 */
export const hasChangesTab = (state: VersionState, below: unknown): boolean =>
  below !== null && state !== "ideas";
