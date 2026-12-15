import type { Component } from "../entities/index.ts";
import { compare } from "../issue.ts";
import { type FlowItemInput, roleCoverage } from "./architecture-roles.ts";

/** What the warnings read: identifiers (specification, tables, journeys, flows) and the whole components. */
export type ArchitectureInput = {
  features: readonly { value: { id: string } }[];
  tables: readonly { value: { id: string } }[];
  flows: readonly { value: { id: string } }[];
  components: readonly { value: Component }[];
  archFlows: readonly { value: { id: string } }[];
};

export type ArchitectureWarningCode =
  | "ARCH_TABLE_UNOWNED"
  | "ARCH_TABLE_MULTI_OWNER"
  | "ARCH_EXT_OWNS_TABLE"
  | "ARCH_FEATURE_UNSERVED"
  | "ARCH_FLOW_MISSING"
  | "ARCH_SYNC_CYCLE";

/** Architecture warning: never blocking, `entityId` names the table, the component, the feature or the journey. */
export type ArchitectureWarning = {
  code: ArchitectureWarningCode;
  entityId: string;
  message: string;
};

type Warn = (code: ArchitectureWarningCode, entityId: string, message: string) => void;

/** Dependency of a component as the graph reads it: `mode: asynchrone` is not a synchronous edge. */
type GraphDependency = { vers: string; mode?: string };
type GraphComponent = { id: string; depend_de?: readonly GraphDependency[] };

/**
 * What coverage reads (TK-114b, B616; TK-114c, B633): identifiers, and components reduced to their links.
 * TK-114d (B651, B652): the roles, the components' `acteurs` and the flows' messages (file shape).
 */
export type ArchitectureCoverageInput = {
  features: readonly { value: { id: string } }[];
  tables: readonly { value: { id: string } }[];
  flows: readonly { value: { id: string } }[];
  roles?: readonly { value: { id: string } }[];
  components: readonly {
    value: GraphComponent & {
      possede: readonly string[];
      sert: readonly string[];
      type?: string;
      acteurs?: readonly string[];
    };
  }[];
  archFlows: readonly {
    value: { id: string; participants?: readonly string[]; messages?: readonly FlowItemInput[] };
  }[];
};

export type CoverageCount = { covered: number; total: number };

/** Gaps of the architecture, in input order, and covered / total counters. */
export type ArchitectureCoverage = {
  unservedFeatures: string[];
  missingFlows: string[];
  unownedTables: string[];
  /** Non-external components without a link to or from another known component (B633). */
  isolatedComponents: string[];
  /** Roles without an entry application (TK-114d, B651). */
  rolesWithoutApp: string[];
  /** Technical flows where a message links a role to a service, a store or a queue (B652): not a gap of the pass. */
  directFlows: string[];
  counts: {
    features: CoverageCount;
    flows: CoverageCount;
    tables: CoverageCount;
    links: CoverageCount;
    roles: CoverageCount;
  };
};

/** Owners of each table, in component order. */
function ownersOf(spec: ArchitectureCoverageInput): Map<string, string[]> {
  const owners = new Map<string, string[]>();
  for (const { value } of spec.components) {
    for (const table of value.possede) owners.set(table, [...(owners.get(table) ?? []), value.id]);
  }
  return owners;
}

const idsOf = (items: readonly { value: { id: string } }[]) => items.map(({ value }) => value.id);

const countOf = (all: readonly unknown[], holes: readonly unknown[]): CoverageCount => ({
  covered: all.length - holes.length,
  total: all.length,
});

/** Components linked to another known component, in one direction or the other (itself excluded). */
function linkedOf(components: readonly { value: GraphComponent }[]): Set<string> {
  const known = new Set(components.map(({ value }) => value.id));
  const linked = new Set<string>();
  for (const { value } of components) {
    for (const { vers } of value.depend_de ?? []) {
      if (vers === value.id || !known.has(vers)) continue;
      linked.add(value.id);
      linked.add(vers);
    }
  }
  return linked;
}

/**
 * Architecture coverage (TK-114b, B616): features served by no component, journeys without a technical flow,
 * tables without an owner, isolated components (TK-114c, B633). Pure; shared by `architectureChecks` (warnings) and the worker's coverage pass.
 */
export function architectureCoverage(spec: ArchitectureCoverageInput): ArchitectureCoverage {
  const served = new Set(spec.components.flatMap(({ value }) => value.sert));
  const detailed = new Set(idsOf(spec.archFlows));
  const owners = ownersOf(spec);
  const unservedFeatures = idsOf(spec.features).filter((id) => !served.has(id));
  const missingFlows = idsOf(spec.flows).filter((id) => !detailed.has(id));
  const unownedTables = idsOf(spec.tables).filter((id) => (owners.get(id) ?? []).length === 0);
  const linked = linkedOf(spec.components);
  const internal = spec.components.filter(({ value }) => value.type !== "ext");
  const isolatedComponents = idsOf(internal).filter((id) => !linked.has(id));
  const roles = idsOf(spec.roles ?? []);
  const { rolesWithoutApp, directFlows } = roleCoverage(
    roles,
    spec.components.map(({ value }) => value),
    spec.archFlows.map(({ value }) => value),
  );
  return {
    unservedFeatures,
    missingFlows,
    unownedTables,
    isolatedComponents,
    rolesWithoutApp,
    directFlows,
    counts: {
      features: countOf(spec.features, unservedFeatures),
      flows: countOf(spec.flows, missingFlows),
      tables: countOf(spec.tables, unownedTables),
      links: countOf(internal, isolatedComponents),
      roles: countOf(roles, rolesWithoutApp),
    },
  };
}

function checkTables(spec: ArchitectureInput, warn: Warn): void {
  const owners = ownersOf(spec);
  for (const id of architectureCoverage(spec).unownedTables) {
    warn("ARCH_TABLE_UNOWNED", id, `La table ${id} n'a aucun composant propriétaire.`);
  }
  for (const { value: table } of spec.tables) {
    const own = owners.get(table.id) ?? [];
    if (own.length > 1) {
      warn(
        "ARCH_TABLE_MULTI_OWNER",
        table.id,
        `La table ${table.id} est possédée par plusieurs composants : ${own.join(", ")}.`,
      );
    }
  }
  for (const { value } of spec.components) {
    if (value.type === "ext" && value.possede.length > 0) {
      warn(
        "ARCH_EXT_OWNS_TABLE",
        value.id,
        `Le composant externe ${value.id} possède des tables : ${value.possede.join(", ")}.`,
      );
    }
  }
}

function checkCoverage(spec: ArchitectureInput, warn: Warn): void {
  const coverage = architectureCoverage(spec);
  for (const id of coverage.unservedFeatures) {
    warn("ARCH_FEATURE_UNSERVED", id, `La fonctionnalité ${id} n'est servie par aucun composant.`);
  }
  for (const id of coverage.missingFlows) {
    warn("ARCH_FLOW_MISSING", id, `Le parcours ${id} n'a pas de flux technique.`);
  }
}

/** Synchronous dependencies between known components: `mode: asynchrone` is not an edge. */
export function synchronousGraph(components: readonly GraphComponent[]): Map<string, string[]> {
  const known = new Set(components.map((component) => component.id));
  return new Map(
    components.map((component) => [
      component.id,
      (component.depend_de ?? [])
        .filter((dep) => dep.mode !== "asynchrone" && known.has(dep.vers))
        .map((dep) => dep.vers),
    ]),
  );
}

/** Nodes reachable by at least one edge from `from` (itself only if it is on a cycle). */
function reachableFrom(graph: ReadonlyMap<string, readonly string[]>, from: string): Set<string> {
  const reached = new Set<string>();
  const pending = [...(graph.get(from) ?? [])];
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    if (reached.has(id)) continue;
    reached.add(id);
    pending.push(...(graph.get(id) ?? []));
  }
  return reached;
}

/**
 * True if a synchronous dependency `from` → `to` would close a synchronous cycle (TK-114c, B635): `to` already reaches `from`,
 * or `from` = `to`. Same graph as `ARCH_SYNC_CYCLE`.
 */
export function closesSyncCycle(
  graph: ReadonlyMap<string, readonly string[]>,
  from: string,
  to: string,
): boolean {
  return from === to || reachableFrom(graph, to).has(from);
}

/** Groups of components that reach each other (or a component that depends on itself), sorted ids. */
function cycles(graph: ReadonlyMap<string, readonly string[]>): string[][] {
  const ids = [...graph.keys()].sort(compare);
  const reach = new Map(ids.map((id) => [id, reachableFrom(graph, id)]));
  const seen = new Set<string>();
  const found: string[][] = [];
  for (const id of ids) {
    if (seen.has(id) || !reach.get(id)?.has(id)) continue;
    const members = ids.filter(
      (other) => other === id || (reach.get(id)?.has(other) && reach.get(other)?.has(id)),
    );
    for (const member of members) seen.add(member);
    found.push(members);
  }
  return found;
}

function checkCycles(spec: ArchitectureInput, warn: Warn): void {
  const components = spec.components.map(({ value }) => value);
  for (const members of cycles(synchronousGraph(components))) {
    const [first] = members;
    if (first === undefined) continue;
    warn(
      "ARCH_SYNC_CYCLE",
      first,
      `Dépendances synchrones circulaires entre ${members.join(", ")} : une panne se propage en boucle.`,
    );
  }
}

/**
 * Architecture warnings (TK-111, B506): table without an owner or with two owners, external component that
 * owns a table, unserved feature, journey without a technical flow, cycle of synchronous dependencies (an asynchronous
 * cycle is allowed). Pure, deterministic (sorted by code then identifier), never blocking: the batch is saved.
 */
export function architectureChecks(spec: ArchitectureInput): ArchitectureWarning[] {
  const warnings: ArchitectureWarning[] = [];
  const warn: Warn = (code, entityId, message) => warnings.push({ code, entityId, message });
  checkTables(spec, warn);
  checkCoverage(spec, warn);
  checkCycles(spec, warn);
  return warnings.sort((a, b) => compare(a.code, b.code) || compare(a.entityId, b.entityId));
}
