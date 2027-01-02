/**
 * The campaign's proposal, pure (sprint 10, KO-1002): one scenario per acceptance criterion of the signed version, in
 * the spec's order, and the client's trials, few and in her words. The scenarios are computed, so the same signed version
 * always gives the same ones; Koklo only words the trials, and what it answers is checked here, else the rules make them.
 */

/** A feature of the signed version, as `functional.signedSpec` gives it. */
export interface SignedFeature {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly criteria: readonly string[];
}

/** A group of the signed version, in order, with its features in order. */
export interface SignedGroup {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly features: readonly SignedFeature[];
}

/** One scenario: a criterion of a feature, numbered `TS-016-1`. */
export interface ProposedScenario {
  readonly scenarioId: string;
  readonly featureId: string;
  /** The criterion's number in its feature, from 1. */
  readonly criterion: number;
  /** The criterion's text, as signed. */
  readonly text: string;
  readonly group: string;
}

/** `F-016`, 1 → `TS-016-1`: the scenario of a criterion, whose tests carry `@TS-016-1`. */
export function scenarioIdOf(featureId: string, criterion: number): string {
  return `TS-${featureId.replace(/^F-/i, "")}-${criterion}`;
}

/** Every criterion of the signed version, one scenario each, group by group in the spec's order. */
export function scenariosOf(groups: readonly SignedGroup[]): ProposedScenario[] {
  return groups.flatMap((group) =>
    group.features.flatMap((feature) =>
      feature.criteria.map((text, index) => ({
        scenarioId: scenarioIdOf(feature.id, index + 1),
        featureId: feature.id,
        criterion: index + 1,
        text,
        group: group.id,
      })),
    ),
  );
}

/** The cadrage libre: at most two trials a group, four steps a trial, a title of 80 characters, about three minutes. */
export const TRIALS_PER_GROUP = 2;
export const STEPS_MAX = 4;
export const EXPECTED_MAX = 4;
export const TITLE_MAX = 80;
export const LINE_MAX = 200;
export const DEFAULT_MINUTES = 3;
export const MINUTES_MAX = 30;

/** Who named a trial: Koklo's model, the rules (no AI, or the model failed), or the team by hand. */
export const TRIAL_AUTHORS = ["koklo", "rules", "team"] as const;
export type TrialAuthor = (typeof TRIAL_AUTHORS)[number];

/** A trial of the client: what she does (at most four steps) and what should happen, in her words. */
export interface ProposedTrial {
  readonly group: string;
  readonly features: readonly string[];
  readonly title: string;
  readonly steps: readonly string[];
  readonly expected: readonly string[];
  readonly minutes: number;
  readonly namedBy: TrialAuthor;
}

/** `E-07`: a trial's number in its campaign. */
export const trialKey = (number: number): string => `E-${String(number).padStart(2, "0")}`;

/** `E-07` or `e-7` → 7; null for anything else. */
export function trialNumberOf(key: string): number | null {
  const found = /^e-?(\d{1,3})$/i.exec(key.trim());
  return found ? Number(found[1]) : null;
}

const clip = (text: string, max: number) => text.trim().replace(/\s+/g, " ").slice(0, max);

/**
 * The rules' trial for a group, without AI: from its first feature with criteria, its title and its criteria (four at
 * most) as what should happen; no steps, the team writes them if it wants.
 */
export function ruleTrialOf(group: SignedGroup): ProposedTrial | null {
  const feature = group.features.find((item) => item.criteria.length > 0) ?? group.features[0];
  if (!feature) return null;
  return {
    group: group.id,
    features: [feature.id],
    title: clip(feature.title, TITLE_MAX),
    steps: [],
    expected: feature.criteria.slice(0, EXPECTED_MAX).map((text) => clip(text, LINE_MAX)),
    minutes: DEFAULT_MINUTES,
    namedBy: "rules",
  };
}

/** One trial per group by the rules. */
export function ruleTrials(groups: readonly SignedGroup[]): ProposedTrial[] {
  return groups.flatMap((group) => {
    const trial = ruleTrialOf(group);
    return trial ? [trial] : [];
  });
}

/** A trial as Koklo answers it, before it is checked. */
export interface GivenTrial {
  readonly group: string;
  readonly features: readonly string[];
  readonly title: string;
  readonly steps?: readonly string[];
  readonly expected: readonly string[];
  readonly minutes?: number;
}

const lines = (items: readonly string[] | undefined, max: number) =>
  (items ?? [])
    .map((item) => clip(item, LINE_MAX))
    .filter((item) => item.length > 0)
    .slice(0, max);

/** A trial Koklo gave, kept when it holds: a title, what should happen, and only features of its own group. */
function checked(trial: GivenTrial, group: SignedGroup): ProposedTrial | null {
  const title = trial.title.trim().replace(/\s+/g, " ");
  if (title.length === 0 || title.length > TITLE_MAX) return null;
  const own = new Set(group.features.map((feature) => feature.id));
  const features = [...new Set(trial.features)];
  if (features.length === 0 || features.some((id) => !own.has(id))) return null;
  const expected = lines(trial.expected, EXPECTED_MAX);
  if (expected.length === 0) return null;
  const minutes = Math.round(trial.minutes ?? DEFAULT_MINUTES);
  return {
    group: group.id,
    features,
    title,
    steps: lines(trial.steps, STEPS_MAX),
    expected,
    minutes: minutes >= 1 && minutes <= MINUTES_MAX ? minutes : DEFAULT_MINUTES,
    namedBy: "koklo",
  };
}

/**
 * The trials of the proposal from Koklo's answer: each group keeps at most two of the trials it was given that hold,
 * in the spec's order; a group left without one takes the rules' trial. Without an answer, every trial is the rules'.
 * `worded` says whether Koklo's words were kept anywhere.
 */
export function trialsOf(
  groups: readonly SignedGroup[],
  given: readonly GivenTrial[] | null,
): { readonly trials: ProposedTrial[]; readonly worded: boolean } {
  if (!given) return { trials: ruleTrials(groups), worded: false };
  let worded = false;
  const trials = groups.flatMap((group) => {
    const kept = given
      .filter((trial) => trial.group === group.id)
      .map((trial) => checked(trial, group))
      .filter((trial): trial is ProposedTrial => trial !== null)
      .slice(0, TRIALS_PER_GROUP);
    if (kept.length > 0) {
      worded = true;
      return kept;
    }
    const rule = ruleTrialOf(group);
    return rule ? [rule] : [];
  });
  return { trials, worded };
}

/** The longest source Koklo reads (the Kit's limit). */
const SOURCE_MAX = 50_000;

/**
 * What Koklo reads to word the trials: the groups in order with their features and criteria, as data, in one source (the
 * Kit takes at most ten); a summary is dropped first when the whole is too long.
 */
export function trialSources(groups: readonly SignedGroup[]): string[] {
  const data = (withSummary: boolean) =>
    JSON.stringify(
      groups.map((group) => ({
        group: group.id,
        title: group.title,
        description: group.description,
        features: group.features.map((feature) => ({
          id: feature.id,
          title: feature.title,
          ...(withSummary ? { summary: feature.summary } : {}),
          criteria: feature.criteria,
        })),
      })),
    );
  const whole = data(true);
  return [(whole.length <= SOURCE_MAX ? whole : data(false)).slice(0, SOURCE_MAX)];
}

/** A test environment as the Technical deliverable lists it: its id, title and address. */
export interface EnvironmentFact {
  readonly id: string;
  readonly title: string;
  readonly summary: string | null;
}

const DEVELOPMENT = /^(dev|develop|development|developpement|développement|local|localhost)$/i;
const PRODUCTION = /^(prod|production|live)$/i;

/** `recette.portail.fr` → `https://recette.portail.fr`; an address with its scheme stays as it is. */
export function addressOf(address: string): string {
  const trimmed = address.trim();
  if (trimmed.length === 0) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * The test environment among the Technical deliverable's: the first that is neither development nor production (by its
 * id or its title), with its name and address; null when there is none.
 */
export function testEnvironmentOf(
  environments: readonly EnvironmentFact[],
): { readonly name: string; readonly url: string } | null {
  const found = environments.find(
    (item) =>
      !DEVELOPMENT.test(item.id.trim()) &&
      !PRODUCTION.test(item.id.trim()) &&
      !DEVELOPMENT.test(item.title.trim()) &&
      !PRODUCTION.test(item.title.trim()),
  );
  return found ? { name: found.title, url: addressOf(found.summary ?? "") } : null;
}

/**
 * The production address among the Technical deliverable's environments (KO-1010, her thanks page names it), without its
 * scheme (`reserver.salon-lumiere.fr`); null when none is production or it has no address.
 */
export function productionOf(environments: readonly EnvironmentFact[]): string | null {
  const found = environments.find(
    (item) => PRODUCTION.test(item.id.trim()) || PRODUCTION.test(item.title.trim()),
  );
  const address = (found?.summary ?? "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/$/, "");
  return address === "" ? null : address;
}

/** A commit: 7 to 40 hexadecimal characters. */
export const COMMIT_PATTERN = /^[0-9a-f]{7,40}$/i;

/** A repository on GitHub: `owner/name`. */
export const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

/** A campaign lasts a week by default. */
export const CAMPAIGN_DAYS = 7;
