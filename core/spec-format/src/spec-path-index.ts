import { type DocSectionDeliverable, docSectionSlugOf } from "./doc-section.ts";
import { OPERATION_NAME } from "./entities/ids.ts";

/**
 * Index of the head by paths (TK-114e, B671): identifier -> path, per kind, read from the file list alone (no
 * content). Shared by the worker (conflicts of a batch) and the API (pre-check of a save). Roles live in
 * the content of `domain/roles.yaml`: never here. Pure functions.
 */
const FEATURE_FILE = /^features\/(F-\d{3,})(?:-[^/]*)?\.md$/;
const RULE_FILE = /^domain\/rules\/(R-\d{3,})(?:-[^/]*)?\.md$/;
const FLOW_FILE = /^design\/flows\/(P-[^/]*?)\.(?:yaml|json)$/;
const TABLE_FILE = /^data\/tables\/(?:T-)?([a-z0-9][a-z0-9-]*)\.yaml$/;
const FIXTURE_FILE = /^data\/fixtures\/(FX-[a-z0-9][a-z0-9-]*)\.yaml$/;
const COMPONENT_FILE = /^architecture\/components\/([a-z0-9][a-z0-9-]*)\.yaml$/;
const ARCHFLOW_FILE = /^architecture\/flows\/(P-[a-z0-9][a-z0-9-]*)\.yaml$/;
const ADR_FILE = /^architecture\/adr\/(ADR-\d{3,})-[^/]*\.md$/;
const STACK_FILE = /^tech\/stack\/([a-z0-9][a-z0-9-]*)\.yaml$/;
/** Operation `zone.verbe` and old REST `E-<slug>`: both occupy their identifier. */
const ENDPOINT_FILE = new RegExp(`^api/endpoints/(E-[a-z0-9][a-z0-9-]*|${OPERATION_NAME})\\.yaml$`);
const NFR_FILE = /^nfr\/(NFR-[a-z0-9][a-z0-9-]*)\.yaml$/;
const THREAT_FILE = /^security\/threats\/(SEC-T\d{2,})\.yaml$/;

export interface DocSections {
  /** `DOC-<slug>` -> path. */
  readonly byId: Map<string, string>;
  /** Largest NN number taken (0 without a section). */
  readonly last: number;
}

export interface FlowIndex {
  /** User flows `.yaml`: the only ones that can be changed or deleted. */
  readonly owned: Map<string, string>;
  /** Every occupied identifier, inherited `.json` included. */
  readonly taken: Set<string>;
}

export interface SpecPathIndex {
  readonly features: Map<string, string>;
  readonly rules: Map<string, string>;
  readonly flows: FlowIndex;
  readonly tables: Map<string, string>;
  readonly fixtures: Set<string>;
  readonly components: Map<string, string>;
  readonly archflows: Map<string, string>;
  readonly adrs: Map<string, string>;
  readonly docs: DocSections;
  readonly stacks: Map<string, string>;
  /** Operations and REST endpoints. */
  readonly endpoints: Map<string, string>;
  readonly nfr: Map<string, string>;
  /** Sections of the technical specification. */
  readonly techDocs: DocSections;
  readonly threats: Map<string, string>;
  /** Sections of the security file. */
  readonly securityDocs: DocSections;
}

/** What the index reads of an operation: its kind (prefix of the `kind`) and its target identifier. */
export interface SpecPathOperation {
  readonly kind: string;
  readonly targetSpecId: string | null;
  /** Read for `doc.*` only: `deliverable` names the folder of the sections (architecture by default). */
  readonly payload?: unknown;
}

export type SpecConflictReason = "exists" | "missing" | "duplicate";

/** Conflicting operation: `position` is its rank (0, 1, …) in the given list. */
export interface SpecConflict {
  readonly position: number;
  readonly reason: SpecConflictReason;
}

function mapOf(paths: Iterable<string>, pattern: RegExp, idOf = (found: string) => found) {
  const index = new Map<string, string>();
  for (const path of paths) {
    const found = pattern.exec(path)?.[1];
    if (found !== undefined) index.set(idOf(found), path);
  }
  return index;
}

/** Identifier of the feature carried by a path `features/F-nnn[-slug].md`, otherwise `undefined`. */
export const featureIdOfPath = (path: string): string | undefined => FEATURE_FILE.exec(path)?.[1];

export const featureIndex = (paths: Iterable<string>) => mapOf(paths, FEATURE_FILE);
export const ruleIndex = (paths: Iterable<string>) => mapOf(paths, RULE_FILE);
/** A v1 file `T-<slug>.yaml` also occupies its identifier. */
export const tableIndex = (paths: Iterable<string>) => mapOf(paths, TABLE_FILE, (s) => `T-${s}`);
export const componentIndex = (paths: Iterable<string>) =>
  mapOf(paths, COMPONENT_FILE, (slug) => `C-${slug}`);
export const archFlowIndex = (paths: Iterable<string>) => mapOf(paths, ARCHFLOW_FILE);
export const adrIndex = (paths: Iterable<string>) => mapOf(paths, ADR_FILE);
export const stackIndex = (paths: Iterable<string>) =>
  mapOf(paths, STACK_FILE, (slug) => `ST-${slug}`);
export const endpointIndex = (paths: Iterable<string>) => mapOf(paths, ENDPOINT_FILE);
export const nfrIndex = (paths: Iterable<string>) => mapOf(paths, NFR_FILE);
export const threatIndex = (paths: Iterable<string>) => mapOf(paths, THREAT_FILE);
export const fixtureIndex = (paths: Iterable<string>): Set<string> =>
  new Set(mapOf(paths, FIXTURE_FILE).keys());

/**
 * Journeys of the head. An inherited `.json` (`P-001-inscription.json`) also occupies its identifier: a
 * second file is never created for it. Only a `.yaml` is changed or deleted.
 */
export function flowIndex(paths: Iterable<string>): FlowIndex {
  const owned = new Map<string, string>();
  const taken = new Set<string>();
  for (const path of paths) {
    const stem = FLOW_FILE.exec(path)?.[1];
    if (stem === undefined) continue;
    taken.add(stem);
    if (path.endsWith(".yaml")) owned.set(stem, path);
  }
  return { owned, taken };
}

/** Sections of a deliverable at the head: `DOC-<slug>` -> path; the next number is deduced from the largest prefix. */
export function docSectionIndex(
  paths: Iterable<string>,
  deliverable: DocSectionDeliverable = "architecture",
): DocSections {
  const byId = new Map<string, string>();
  let last = 0;
  for (const path of paths) {
    const found = docSectionSlugOf(path, deliverable);
    if (found === undefined) continue;
    byId.set(`DOC-${found.slug}`, path);
    last = Math.max(last, found.num);
  }
  return { byId, last };
}

/** Index of the head, kind by kind, from the list of paths (relative to the spec's root). */
export function specPathIndex(paths: readonly string[]): SpecPathIndex {
  return {
    features: featureIndex(paths),
    rules: ruleIndex(paths),
    flows: flowIndex(paths),
    tables: tableIndex(paths),
    fixtures: fixtureIndex(paths),
    components: componentIndex(paths),
    archflows: archFlowIndex(paths),
    adrs: adrIndex(paths),
    docs: docSectionIndex(paths),
    stacks: stackIndex(paths),
    endpoints: endpointIndex(paths),
    nfr: nfrIndex(paths),
    techDocs: docSectionIndex(paths, "technical"),
    threats: threatIndex(paths),
    securityDocs: docSectionIndex(paths, "security"),
  };
}

/** Kind of an operation: the prefix of its `kind` (`feature`, `rule`, `doc`, `layout`, `architecture`…). */
export const genreOf = (operation: SpecPathOperation): string => operation.kind.split(".")[0] ?? "";

/** Deliverables whose sections have their own folder; any other targets the architecture. */
const DOC_SCOPES = new Map<unknown, string>([
  ["technical", "techDoc"],
  ["security", "securityDoc"],
]);

/** Identifier space of an operation: a section is looked up in the sections of its deliverable. */
function scopeOf(operation: SpecPathOperation): string {
  const genre = genreOf(operation);
  if (genre !== "doc") return genre;
  const payload = operation.payload as { deliverable?: unknown } | null | undefined;
  return DOC_SCOPES.get(payload?.deliverable) ?? genre;
}

const PRESENCE: Readonly<Record<string, (index: SpecPathIndex, id: string) => boolean>> = {
  feature: (index, id) => index.features.has(id),
  rule: (index, id) => index.rules.has(id),
  table: (index, id) => index.tables.has(id),
  fixture: (index, id) => index.fixtures.has(id),
  component: (index, id) => index.components.has(id),
  archflow: (index, id) => index.archflows.has(id),
  adr: (index, id) => index.adrs.has(id),
  doc: (index, id) => index.docs.byId.has(id),
  techDoc: (index, id) => index.techDocs.byId.has(id),
  stack: (index, id) => index.stacks.has(id),
  op: (index, id) => index.endpoints.has(id),
  nfr: (index, id) => index.nfr.has(id),
  threat: (index, id) => index.threats.has(id),
  securityDoc: (index, id) => index.securityDocs.byId.has(id),
};

/**
 * Is the targeted identifier present at the head? A created journey targets any occupied identifier, a changed journey a
 * `.yaml`. `undefined` for a kind the path index does not know (role, layout, environment, data,
 * right, ASVS requirement, summary): not checked.
 */
export function presentAtHead(
  index: SpecPathIndex,
  operation: SpecPathOperation,
): boolean | undefined {
  const id = operation.targetSpecId ?? "";
  const genre = genreOf(operation);
  if (genre === "flow") {
    return operation.kind === "flow.create" ? index.flows.taken.has(id) : index.flows.owned.has(id);
  }
  return PRESENCE[scopeOf(operation)]?.(index, id);
}

/**
 * Conflicts of a batch: `create` of a taken identifier (`exists`), `update`/`delete` of an absent one (`missing`), second creation
 * of the same identifier of the same kind in the batch (`duplicate`). `isPresent` returns `undefined`: operation not checked.
 */
export function conflictsOf<Operation extends SpecPathOperation>(
  operations: readonly Operation[],
  isPresent: (operation: Operation) => boolean | undefined,
): SpecConflict[] {
  const conflicts: SpecConflict[] = [];
  const created = new Set<string>();
  operations.forEach((operation, position) => {
    const present = isPresent(operation);
    if (present === undefined) return;
    const creates = operation.kind.endsWith(".create");
    const key = `${scopeOf(operation)}:${operation.targetSpecId ?? ""}`;
    if (creates === present) {
      conflicts.push({ position, reason: creates ? "exists" : "missing" });
    } else if (creates && created.has(key)) {
      conflicts.push({ position, reason: "duplicate" });
    }
    if (creates) created.add(key);
  });
  return conflicts;
}
