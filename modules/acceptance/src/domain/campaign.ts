/**
 * Pure rules of the Acceptance app (sprint 10, KO-1001): the campaign's states and number, the version the app follows,
 * where the window opens and what the sidebar counts. The operations give the facts, the window gives the words.
 */

/** A campaign's states: open while it runs, sent once the report went to the client, then signed or refused by her. */
export const CAMPAIGN_STATES = ["open", "sent", "signed", "refused"] as const;
export type CampaignState = (typeof CAMPAIGN_STATES)[number];

/** `R-1`: a campaign's number, unique in the project. */
export const campaignKey = (number: number): string => `R-${number}`;

/** Who plays a check: the CI (automatic scenarios), the team (a scenario no test carries) or the client (her trials). */
export const PLAYERS = ["ci", "team", "client"] as const;
export type Player = (typeof PLAYERS)[number];

/** Where the acceptance report stands, as the sidebar says it (`pas prêt`, `prêt`, `envoyé`, `signé`). */
export const REPORT_STATES = ["not_ready", "ready", "sent", "signed"] as const;
export type ReportState = (typeof REPORT_STATES)[number];

/** A version as `versions.list` gives it, as far as the app reads it. */
export interface VersionFact {
  /** `0.1.0`. */
  readonly number: string;
  readonly state: string;
}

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

/** The states of a version the client signed (ADR 0003). */
const SIGNED: ReadonlySet<string> = new Set([
  "validated",
  "construction",
  "acceptance",
  "delivered",
]);

/** The states in which a version is tried: being built (once its tickets are done) or in acceptance. */
const TRIED: ReadonlySet<string> = new Set(["construction", "acceptance"]);

/**
 * The version the app follows: the one the person's desktop follows when it is being built or in acceptance; else the
 * lowest version in acceptance or construction; else the lowest signed one not delivered (validated: its tickets are
 * not created yet, so it is not built); else the last delivered. Null before the client signed any version.
 */
export function followedVersion<Version extends VersionFact>(
  versions: readonly Version[],
  asked: string | undefined,
): Version | null {
  const signed = versions
    .filter((version) => SIGNED.has(version.state))
    .sort((a, b) => compareNumbers(a.number, b.number));
  const named = asked ? signed.find((version) => version.number === asked) : undefined;
  if (named && TRIED.has(named.state)) return named;
  return (
    signed.find((version) => TRIED.has(version.state)) ??
    signed.find((version) => version.state !== "delivered") ??
    signed.at(-1) ??
    null
  );
}

/** The version's tickets, as `tickets.overview` counts them. */
export interface TicketCount {
  readonly total: number;
  readonly done: number;
}

/**
 * A version is built once it is in construction (its tickets were created) and every ticket is done; a version already
 * in acceptance or delivered was built.
 */
export function isBuilt(state: string, tickets: TicketCount): boolean {
  if (state === "acceptance" || state === "delivered") return true;
  return state === "construction" && tickets.total > 0 && tickets.done === tickets.total;
}

/** Where the window opens when no page is asked: the campaign once one exists, else the proposal, else why it waits. */
export type Landing = "noVersion" | "notBuilt" | "proposal" | "campaign";

export function landingOf(facts: {
  readonly version: { readonly state: string } | null;
  readonly built: boolean;
  readonly campaign: unknown;
}): Landing {
  if (!facts.version) return "noVersion";
  if (facts.campaign) return "campaign";
  return facts.built ? "proposal" : "notBuilt";
}

/** A check of the campaign, as far as the counts read it: its group, who plays it, whether it passed or failed. */
export interface CheckFact {
  readonly group: string;
  readonly playedBy: Player;
  readonly passed: boolean;
  /** A scenario failed, or the client returned her trial; neither passed nor failed: still to play. */
  readonly failed: boolean;
}

/** A group of the signed version, in the spec's order. */
export interface GroupFact {
  readonly id: string;
  readonly title: string;
}

export interface GroupCount extends GroupFact {
  /** Its checks passed (`39 sur 40`), and those that failed. */
  readonly passed: number;
  readonly failed: number;
  readonly total: number;
  /** Who plays its checks, in the order `ci`, `team`, `client` (`Automatique et Marie`). */
  readonly playedBy: Player[];
}

/** Each group in order with its checks passed out of all and who plays them; a group with no check counts none. */
export function groupCounts(
  groups: readonly GroupFact[],
  checks: readonly CheckFact[],
): GroupCount[] {
  return groups.map((group) => {
    const own = checks.filter((check) => check.group === group.id);
    return {
      id: group.id,
      title: group.title,
      passed: own.filter((check) => check.passed).length,
      failed: own.filter((check) => check.failed).length,
      total: own.length,
      playedBy: PLAYERS.filter((player) => own.some((check) => check.playedBy === player)),
    };
  });
}

/** The report's state for the sidebar: signed once the client signed it, sent while it waits for her, else ready or not. */
export function reportStateOf(
  campaign: { readonly state: string } | null,
  ready: boolean,
): ReportState {
  if (campaign?.state === "signed") return "signed";
  if (campaign?.state === "sent") return "sent";
  return campaign && ready ? "ready" : "not_ready";
}

/** A group's state in `Parcours`: `Passé` once every check passed, `Échec` while one fails, else `En cours`. */
export type GroupState = "passed" | "failed" | "running";

export function groupStateOf(count: {
  readonly passed: number;
  readonly failed: number;
  readonly total: number;
}): GroupState {
  if (count.failed > 0) return "failed";
  return count.total > 0 && count.passed === count.total ? "passed" : "running";
}

/** The campaign's checks in all (`90 vérifications passées sur 96 · 1 échoue · 5 à jouer`). */
export interface CheckTotals {
  readonly passed: number;
  readonly failed: number;
  readonly toPlay: number;
  readonly total: number;
}

export function totalsOf(checks: readonly CheckFact[]): CheckTotals {
  const passed = checks.filter((check) => check.passed).length;
  const failed = checks.filter((check) => check.failed).length;
  return { passed, failed, toPlay: checks.length - passed - failed, total: checks.length };
}

/**
 * Everything is played and nothing blocks (board FinRecettePret: `Tout est joué, aucune anomalie bloquante`): every check
 * passed and no blocking defect is open. The report's own readiness adds the release notes (KO-1009).
 */
export function allPlayed(totals: CheckTotals, blockingOpen: number): boolean {
  return totals.total > 0 && totals.passed === totals.total && blockingOpen === 0;
}

/** A feature's scenarios in a group's page: how many, passed, failed and left, and who plays them. */
export interface FeatureCount {
  readonly id: string;
  readonly title: string;
  readonly scenarios: number;
  readonly passed: number;
  readonly failed: number;
  readonly toPlay: number;
  readonly playedBy: Array<"ci" | "team">;
}

/**
 * A group's features in the signed version's order (the features the campaign kept, else the scenarios' order), each
 * with its scenarios counted; a feature with no scenario is left out.
 */
export function featureCounts(
  features: readonly { readonly id: string; readonly title: string }[],
  scenarios: readonly {
    readonly featureId: string;
    readonly playedBy: string;
    readonly result: string;
  }[],
): FeatureCount[] {
  const order = [
    ...features.map((feature) => feature.id),
    ...scenarios.map((scenario) => scenario.featureId),
  ].filter((id, index, all) => all.indexOf(id) === index);
  return order.flatMap((id) => {
    const own = scenarios.filter((scenario) => scenario.featureId === id);
    if (own.length === 0) return [];
    const passed = own.filter((scenario) => scenario.result === "passed").length;
    const failed = own.filter((scenario) => scenario.result === "failed").length;
    return [
      {
        id,
        title: features.find((feature) => feature.id === id)?.title ?? id,
        scenarios: own.length,
        passed,
        failed,
        toPlay: own.length - passed - failed,
        playedBy: (["ci", "team"] as const).filter((player) =>
          own.some((scenario) => scenario.playedBy === player),
        ),
      },
    ];
  });
}
