/**
 * The acceptance report (KO-1009, board FinRecettePVPasPret): what the client signs and the four conditions that make
 * it ready. Pure: the operations give the facts, the window gives the words.
 */

/** What the client reads and signs, frozen when the report is sent: its fingerprint is taken over this content. */
export interface ReportContent {
  /** The project's name (`Portail de réservation`) and the version tried (`0.1.0`). */
  readonly project: string;
  readonly version: string;
  /** The campaign's first and last days (calendar dates) and the test environment's name. */
  readonly startsOn: string;
  readonly endsOn: string;
  readonly environment: string;
  /** Every check of the campaign (scenarios and trials) passed out of all. */
  readonly checks: { readonly passed: number; readonly total: number };
  /** Her trials played out of all. */
  readonly trials: { readonly played: number; readonly total: number };
  /** The defects still to fix, those fixed, and the change requests kept for later. */
  readonly returns: {
    readonly toFix: number;
    readonly fixed: number;
    readonly changes: number;
    /** The one version every change request went to (`0.2.0`, KO-1010); null when none, several, or Later. */
    readonly changesIn?: string | null;
  };
  /** The defects fixed, by their titles (`Le rappel part bien la veille à 18 h`). */
  readonly fixed: readonly string[];
  /** The minor defects still open, by their titles: they do not stop the report. */
  readonly minor: readonly string[];
  /** The release notes: one sentence per group and what comes next. */
  readonly notes: {
    readonly lines: readonly { readonly title: string; readonly text: string }[];
    readonly later: string | null;
  };
  /** Who signs: the client's full name and her company (`Marie Lefèvre`, `Salon Lumière`); null when unknown. */
  readonly signer: { readonly name: string; readonly company: string | null } | null;
  /** The commit the signature is tied to. */
  readonly commit: string;
  /** Where the version goes live (`reserver.salon-lumiere.fr`, the Technical deliverable's production); null if unknown. */
  readonly production?: string | null;
}

/** The report's four conditions, in the board's order. */
export const CONDITIONS = ["trials", "blocking", "checks", "notes"] as const;
export type ConditionId = (typeof CONDITIONS)[number];

/** The facts the conditions read, on the campaign's commit. */
export interface ReadinessFacts {
  /** Her trials played (it works, or her return was sent and not fixed since) out of all. */
  readonly trials: { readonly played: number; readonly total: number };
  /** The blocking defects open with their ticket and its state, and the returns nobody classified yet. */
  readonly blocking: readonly { readonly ticket: string | null; readonly state: string | null }[];
  readonly toClassify: number;
  /** The scenarios (the CI's and the team's) passed out of all. */
  readonly checks: { readonly passed: number; readonly total: number };
  /** Who wrote the release notes; null before they exist. */
  readonly notes: "koklo" | "rules" | "team" | null;
}

export type Condition =
  | {
      readonly id: "trials";
      readonly met: boolean;
      readonly played: number;
      readonly total: number;
    }
  | {
      readonly id: "blocking";
      readonly met: boolean;
      /** The first blocking defect's ticket and its state (`TK-115 en cours`), and how many block in all. */
      readonly ticket: string | null;
      readonly state: string | null;
      readonly count: number;
      readonly toClassify: number;
    }
  | {
      readonly id: "checks";
      readonly met: boolean;
      readonly passed: number;
      readonly total: number;
    }
  | { readonly id: "notes"; readonly met: boolean; readonly by: "koklo" | "rules" | "team" | null };

/**
 * The four conditions (sprint 10 decisions): her trials all played, no blocking defect open (a return nobody classified
 * may be one, so it waits too), every scenario passed (the CI's and the team's alike), and the release notes written.
 */
export function reportReadiness(facts: ReadinessFacts): {
  readonly conditions: Condition[];
  readonly ready: boolean;
} {
  const first = facts.blocking[0];
  const conditions: Condition[] = [
    {
      id: "trials",
      met: facts.trials.played === facts.trials.total,
      played: facts.trials.played,
      total: facts.trials.total,
    },
    {
      id: "blocking",
      met: facts.blocking.length === 0 && facts.toClassify === 0,
      ticket: first?.ticket ?? null,
      state: first?.state ?? null,
      count: facts.blocking.length,
      toClassify: facts.toClassify,
    },
    {
      id: "checks",
      met: facts.checks.total > 0 && facts.checks.passed === facts.checks.total,
      passed: facts.checks.passed,
      total: facts.checks.total,
    },
    { id: "notes", met: facts.notes !== null, by: facts.notes },
  ];
  return { conditions, ready: conditions.every((condition) => condition.met) };
}

/** The first condition not met, which a refusal names; null once the report is ready. */
export function firstMissing(conditions: readonly Condition[]): ConditionId | null {
  return conditions.find((condition) => !condition.met)?.id ?? null;
}

/** A trial counts as played once it works or her return waits on it; to do and to replay are not played. */
export const isTrialPlayed = (state: string): boolean => state === "works" || state === "returned";

/** The same value always gives the same text: keys sorted at every level. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The report's fingerprint: SHA-256 of its content, in hexadecimal (what she read, as `versions.approve` keeps). */
export async function fingerprintOf(content: ReportContent): Promise<string> {
  const bytes = new TextEncoder().encode(stableJson(content));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Her words when she signs with reserves or does not sign yet (KO-1010). */
export const SIGN_WORDS_MAX = 2000;

/** Her reserves: one per line of her words, ten at most, each cut at a return's title length. */
export const RESERVES_MAX = 10;

export function reservesOf(words: string): string[] {
  return words
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s•*-]+/, "").trim())
    .filter((line) => line !== "")
    .slice(0, RESERVES_MAX)
    .map((line) => line.slice(0, 200));
}

/** The first words of her refusal, as the return's title (80 characters, cut on a word with an ellipsis). */
export function titleOf(words: string): string {
  const line = words.replace(/\s+/g, " ").trim();
  if (line.length <= 80) return line;
  const cut = line.slice(0, 79);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 40 ? cut.lastIndexOf(" ") : 79)}…`;
}
