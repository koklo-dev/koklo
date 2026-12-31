/**
 * Demo data (KO-016). `pnpm seed` resets the database and builds the demo world (Atelier Lumière, its people, its
 * spaces and the "Portail de réservation" project); each module then adds its own rows with `defineSeed`. A named
 * state (`pnpm seed --state idea-published`) reproduces one board of the mockups, for the screen comparison (KO-014).
 */
import type { KitDatabase, KitVersionState } from "./context.ts";

/** The demo people, by the key modules use to name them. */
export const DEMO_PEOPLE = ["awa", "moussa", "karim", "lea", "marie"] as const;
export type DemoPersonKey = (typeof DEMO_PEOPLE)[number];

export interface DemoPerson {
  /** User id, stable from one seed to the next. */
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

/** What the platform built before a module's seed runs. Ids are stable from one seed to the next. */
export interface SeedWorld {
  readonly organizationId: string;
  /** Awa Diallo (owner), Moussa Keita and Karim Haddad (developers), Léa Martin (designer), Marie Lefèvre (client). */
  readonly people: Readonly<Record<DemoPersonKey, DemoPerson>>;
  /** The Product space and Salon Lumière's Client space. */
  readonly spaces: { readonly product: string; readonly client: string };
  /** The hair salon booking project, in the Product space and shared with the Client space. */
  readonly project: { readonly id: string; readonly name: string };
}

export interface SeedArgs {
  readonly world: SeedWorld;
  /**
   * The module's tables, scoped to the demo organization; an insert lands in the Product space unless it names
   * another `spaceId` (e.g. `world.spaces.client`).
   */
  readonly db: KitDatabase;
  /** The state being built (`default`, `idea-published`…), for a seed that differs slightly from one to another. */
  readonly state: string;
  /**
   * Writes the demo project's spec elements through the platform's `writeEntity` (each kind's codec validates them),
   * as Awa: the Design's system and screens (KO-701). Absent where the runner has no spec (a module's own test).
   */
  readonly spec?: SeedSpec;
}

/** The demo project's spec, for a seed: creates an element of a kind the module declares in `entities`. */
export interface SeedSpec {
  /**
   * Creates an element. `plannedFor` (a plannable kind's version number, `0.2.0`, or null for "Later") says where it is
   * planned; left out, the lowest unsigned version takes it, or none while the project has none.
   */
  create(kind: string, data: unknown, plannedFor?: string | null): Promise<void>;
  /**
   * Opens one of the demo project's versions (`0.2.0`) in a state (ADR 0003), or moves it to that state when it exists,
   * for the boards that show several (KO-708). A signed state holds no snapshot: the version reads from the working copy.
   */
  version?(number: string, state: KitVersionState): Promise<void>;
  /** Writes an element's planned evolution for a version above its own (ADR 0003, KO-604): its full content there. */
  evolve?(kind: string, key: string, version: string, data: unknown): Promise<void>;
  /**
   * Freezes a deliverable for one of the demo project's versions (or sets it aside), as `framing.freeze` would, at the
   * instant given (KO-711: the Design frozen for v0.1.0 on 6 Feb.). Call it before signing the version.
   */
  deliverable?(
    number: string,
    deliverable: string,
    state: "frozen" | "dismissed",
    at: string,
  ): Promise<void>;
}

/** The two states of the platform: `empty` (no data at all) and `default` (the demo world and every module's seed). */
export const CORE_SEED_STATES = ["empty", "default"] as const;

export interface SeedStateDefinition {
  /** `<module>-<kebab-name>`, e.g. `idea-published`: the board state it reproduces. */
  readonly name: string;
  readonly summary: string;
  /** The state it starts from: `default` (the default) or another module's state. */
  readonly extends?: string;
  /** Adds what this state shows on top of the state it extends. */
  run(args: SeedArgs): Promise<void>;
}

export interface SeedDefinition {
  /** The module's rows in every state but `empty`. It runs once, on an empty set of module tables. */
  readonly run?: (args: SeedArgs) => Promise<void>;
  /** Named states the module adds, e.g. the board where an idea is published. */
  readonly states?: readonly SeedStateDefinition[];
}

export interface KitSeed extends SeedDefinition {
  readonly kind: "seed";
}

/** Declares a module's demo data; give it to `defineModule({ seed })`. */
export function defineSeed(definition: SeedDefinition): KitSeed {
  return Object.freeze({
    ...definition,
    ...(definition.states === undefined
      ? {}
      : { states: Object.freeze(definition.states.map((state) => Object.freeze({ ...state }))) }),
    kind: "seed" as const,
  });
}

/** A named state with its owner: `core` for `empty` and `default`, otherwise the module id. */
export interface SeedStateEntry {
  readonly name: string;
  readonly summary: string;
  readonly owner: string;
  readonly extends?: string;
  readonly run?: (args: SeedArgs) => Promise<void>;
}

/** One module seed step to run, in order. */
export interface SeedStep {
  readonly moduleId: string;
  /** `seed` for the module's base rows, otherwise the name of the state it builds. */
  readonly label: string;
  readonly run: (args: SeedArgs) => Promise<void>;
}

export interface SeedPlan {
  readonly state: string;
  /** `false` for `empty`: the database is only reset. */
  readonly world: boolean;
  readonly steps: readonly SeedStep[];
}

type SeedOwner = { readonly id: string; readonly seed?: SeedDefinition };

const CORE_SUMMARIES: Readonly<Record<(typeof CORE_SEED_STATES)[number], string>> = {
  empty: "No data at all: the first visit creates an organization.",
  default: "Atelier Lumière, its people, Salon Lumière's Client space and the booking project.",
};

/** Every named state, the platform's first, then each module's in the given order. */
export function seedStatesOf(modules: readonly SeedOwner[]): SeedStateEntry[] {
  return [
    ...CORE_SEED_STATES.map((name) => ({ name, summary: CORE_SUMMARIES[name], owner: "core" })),
    ...modules.flatMap((module) =>
      (module.seed?.states ?? []).map(
        (state): SeedStateEntry => ({
          name: state.name,
          summary: state.summary,
          owner: module.id,
          extends: state.extends ?? "default",
          run: state.run,
        }),
      ),
    ),
  ];
}

const STATE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function ownStateIssues(state: SeedStateEntry, known: ReadonlyMap<string, unknown>): string[] {
  const issues: string[] = [];
  if (!state.name.startsWith(`${state.owner}-`) || !STATE_NAME.test(state.name)) {
    issues.push(
      `Seed state ${state.name} of module ${state.owner} must be ${state.owner}-<kebab-name>, e.g. ${state.owner}-published.`,
    );
  }
  if (state.extends === "empty") {
    issues.push(`Seed state ${state.name} cannot extend empty: extend default or another state.`);
  } else if (state.extends !== undefined && !known.has(state.extends)) {
    issues.push(`Seed state ${state.name} extends ${state.extends}, which no module declares.`);
  }
  return issues;
}

/** The issue of a state that extends itself, directly or through other states. */
function cycleIssue(
  state: SeedStateEntry,
  byName: ReadonlyMap<string, SeedStateEntry>,
): string | undefined {
  const seen = new Set<string>([state.name]);
  for (let parent = state.extends; parent !== undefined; parent = byName.get(parent)?.extends) {
    if (seen.has(parent)) {
      return `Seed state ${state.name} extends itself through ${[...seen].join(" → ")}.`;
    }
    seen.add(parent);
  }
  return undefined;
}

/**
 * Readable issues of the modules' seed states: names, unknown or cyclic `extends`. The platform refuses to start a
 * seed while there is one; `validateModules` reports them at startup too.
 */
export function seedStateIssues(modules: readonly SeedOwner[]): string[] {
  const states = seedStatesOf(modules);
  const names = states.map((state) => state.name);
  const byName = new Map(states.map((state) => [state.name, state]));
  const duplicated = names.filter((name, index) => names.indexOf(name) !== index);
  const issues = [
    ...states
      .filter((state) => state.owner !== "core")
      .flatMap((state) => ownStateIssues(state, byName)),
    ...duplicated.map((name) => `Seed state ${name} is declared more than once.`),
    ...states.flatMap((state) => cycleIssue(state, byName) ?? []),
  ];
  return [...new Set(issues)];
}

/**
 * What `pnpm seed --state <name>` runs after the reset: the demo world, every module's `run` (in the given order,
 * which the platform makes the dependency order), then each state from `default` down to the one asked for.
 */
export function seedPlanOf(modules: readonly SeedOwner[], state: string): SeedPlan {
  const issues = seedStateIssues(modules);
  if (issues.length > 0) throw new Error(`Invalid seed states:\n- ${issues.join("\n- ")}`);
  const states = new Map(seedStatesOf(modules).map((entry) => [entry.name, entry]));
  const wanted = states.get(state);
  if (wanted === undefined) {
    throw new Error(`Unknown seed state ${state}. Known states: ${[...states.keys()].join(", ")}.`);
  }
  if (state === "empty") return { state, world: false, steps: [] };
  const chain: SeedStateEntry[] = [];
  for (let entry: SeedStateEntry | undefined = wanted; entry?.run; ) {
    chain.unshift(entry);
    entry = entry.extends === undefined ? undefined : states.get(entry.extends);
  }
  const base = modules.flatMap((module): SeedStep[] =>
    module.seed?.run ? [{ moduleId: module.id, label: "seed", run: module.seed.run }] : [],
  );
  const named = chain.map(
    (entry): SeedStep => ({
      moduleId: entry.owner,
      label: entry.name,
      run: entry.run as (args: SeedArgs) => Promise<void>,
    }),
  );
  return { state, world: true, steps: [...base, ...named] };
}
