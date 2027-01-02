/**
 * The environments Delivery follows (sprint 11 decisions): those of the Technical deliverable of the version, in its
 * order, else Test and Production. How GitHub reaches each one is deduced from its deployment line by rules, never by a
 * model: a line naming a tag is reached by the tags `v*`, a line naming a branch by the pushes on it, a line saying it
 * lives on the team's machines (or an environment without an address) is listed and not followed.
 */

/** How GitHub reaches an environment: pushes on a branch, tags `vX.Y.Z`, or nothing Koklo follows. */
export type Trigger =
  | { readonly kind: "branch"; readonly branch: string }
  | { readonly kind: "tag" }
  | { readonly kind: "none" };

/** An environment as the Technical deliverable gives it (`technical.items`, section `environments`). */
export interface EnvironmentFact {
  readonly id: string;
  readonly title: string;
  /** Its address (`recette.salon-lumiere.fr`); null or empty when it has none. */
  readonly address: string | null;
  /** Its deployment line ("À chaque fusion sur develop"); empty when it says none. */
  readonly deployment: string;
}

/** An environment Delivery shows: its name, address, how it is reached, and whether it is the go-live's. */
export interface Environment {
  readonly id: string;
  /** Its name as the team wrote it; a message key for Koklo's defaults (`delivery.environment.test`). */
  readonly name: string;
  readonly named: "team" | "koklo";
  /** `recette.salon-lumiere.fr`, without scheme nor trailing slash; null while unknown. */
  readonly address: string | null;
  readonly trigger: Trigger;
}

const LOCAL =
  /\b(poste|postes|local|locale|localhost|machine|laptop|workstation|non suivi|not followed)\b/i;
const TAG = /\b(tag|tags|étiquette|v?x\.y\.z|v\d+\.\d+\.\d+)\b/i;
/** "sur develop", "to main", "la branche staging", "merge into develop" ("on" is left out: "quand on veut"). */
const BRANCH =
  /\b(?:sur|to|into|onto|vers|branche|branch)\s+(?:la\s+branche\s+|the\s+branch\s+)?[`«"“]?\s*([A-Za-z0-9][\w./-]{0,80})/gi;
const WORDS_NOT_BRANCHES = new Set([
  "le",
  "la",
  "les",
  "the",
  "a",
  "un",
  "une",
  "chaque",
  "each",
  "every",
  "merge",
  "push",
  "fusion",
]);

/** `https://recette.salon.fr/` and `recette.salon.fr` both give `recette.salon.fr`; null for none. */
export function addressOf(text: string | null | undefined): string | null {
  const address = (text ?? "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
  return address === "" ? null : address;
}

/** Whether an address is the team's own machine: `localhost`, `127.0.0.1`, a port without a name. */
const isLocalAddress = (address: string): boolean =>
  /^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(address) || /^:\d+/.test(address);

/** How GitHub reaches an environment, from its deployment line and its address. */
export function triggerOf(deployment: string, address: string | null): Trigger {
  const line = deployment.trim();
  if (address === null || isLocalAddress(address) || LOCAL.test(line)) return { kind: "none" };
  if (TAG.test(line)) return { kind: "tag" };
  for (const match of line.matchAll(BRANCH)) {
    const branch = match[1]?.replace(/[`»"”.,;]+$/, "");
    if (branch && !WORDS_NOT_BRANCHES.has(branch.toLowerCase())) return { kind: "branch", branch };
  }
  // A line that names neither (or none at all): followed like Koklo's default of its kind, by its name.
  return { kind: "none" };
}

/** Koklo's two environments without a Technical deliverable: Test on `develop`, Production on the tags. */
export const DEFAULT_ENVIRONMENTS: readonly Environment[] = [
  {
    id: "test",
    name: "delivery.environment.test",
    named: "koklo",
    address: null,
    trigger: { kind: "branch", branch: "develop" },
  },
  {
    id: "production",
    name: "delivery.environment.production",
    named: "koklo",
    address: null,
    trigger: { kind: "tag" },
  },
];

/** The environments of the Technical deliverable, in its order; Koklo's defaults when it lists none. */
export function environmentsOf(facts: readonly EnvironmentFact[]): {
  readonly environments: readonly Environment[];
  readonly source: "technical" | "default";
} {
  if (facts.length === 0) return { environments: DEFAULT_ENVIRONMENTS, source: "default" };
  return {
    source: "technical",
    environments: facts.map((fact) => {
      const address = addressOf(fact.address);
      return {
        id: fact.id,
        name: fact.title,
        named: "team" as const,
        address,
        trigger: triggerOf(fact.deployment, address),
      };
    }),
  };
}

/** The environment a version goes live on: the last one reached by a tag; null when none is. */
export function goLiveEnvironment(environments: readonly Environment[]): Environment | null {
  return [...environments].reverse().find((item) => item.trigger.kind === "tag") ?? null;
}

/** What started a run: a push on a branch, or a tag. */
export type RunRef =
  | { readonly kind: "branch"; readonly name: string }
  | { readonly kind: "tag"; readonly name: string };

/** `refs/tags/v0.1.0` or `v0.1.0` with a tag flag, `refs/heads/develop` or `develop`: what a run was started by. */
export function runRefOf(ref: string, isTag: boolean): RunRef {
  if (ref.startsWith("refs/tags/")) return { kind: "tag", name: ref.slice("refs/tags/".length) };
  if (ref.startsWith("refs/heads/"))
    return { kind: "branch", name: ref.slice("refs/heads/".length) };
  return { kind: isTag ? "tag" : "branch", name: ref };
}

/** `v0.1.0` and `0.1.0` give `0.1.0`; null for anything else. */
export function versionOfTag(tag: string): string | null {
  const match = /^v?(\d{1,4}\.\d{1,4}\.\d{1,4})$/.exec(tag.trim());
  return match?.[1] ?? null;
}

/**
 * The environment a run reaches: a tag `vX.Y.Z` reaches the environments on tags (the last one, the go-live's), a push
 * on a branch the environment on that branch. Null when no followed environment is reached.
 */
export function environmentOfRun(
  environments: readonly Environment[],
  ref: RunRef,
): Environment | null {
  if (ref.kind === "tag") return versionOfTag(ref.name) ? goLiveEnvironment(environments) : null;
  return (
    environments.find(
      (item) => item.trigger.kind === "branch" && item.trigger.branch === ref.name,
    ) ?? null
  );
}
