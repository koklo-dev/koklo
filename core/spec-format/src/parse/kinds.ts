import type { z } from "zod";
import {
  AdrSchema,
  ArchFlowSchema,
  AsvsFileSchema,
  BusinessRuleSchema,
  ComponentSchema,
  EndpointSchema,
  EnvironmentsFileSchema,
  FixtureSchema,
  FlowSchema,
  isRestEndpoint,
  NfrSchema,
  OPERATION_NAME,
  OperationSchema,
  ProjectManifestSchema,
  RelationsFileSchema,
  RightsFileSchema,
  RolesFileSchema,
  ScreenSchema,
  SecurityDataSchema,
  SecuritySummarySchema,
  StackSchema,
  TableSchema,
  TableV2Schema,
  TestScenarioSchema,
  ThreatSchema,
} from "../entities/index.ts";

export type Kind =
  | "project"
  | "feature"
  | "table"
  | "relations"
  | "endpoint"
  | "screen"
  | "test"
  | "roles"
  | "rule"
  | "flow"
  | "fixture"
  | "component"
  | "archflow"
  | "adr"
  | "stack"
  | "nfr"
  | "environments"
  | "threat"
  | "security_data"
  | "rights"
  | "asvs"
  | "security_summary";

const SLUG = "[a-z0-9][a-z0-9-]*";
/** Table: `<slug>.yaml` (v2) or `T-<slug>.yaml` (v1, still read). */
const TABLE_FILE = new RegExp(`^data/tables/(T-[^/]+|${SLUG})\\.yaml$`);
/** Endpoint: `E-<slug>.yaml` (v1) or `<zone>.<verbe>.yaml` (v2 REST and technical specification operation). */
const ENDPOINT_FILE = new RegExp(`^api/endpoints/(E-[^/]*|${OPERATION_NAME})\\.yaml$`);

/** Path pattern of each kind; no path matches two. */
const KIND_FILES: readonly (readonly [RegExp, Kind])[] = [
  [/^koklo\.project\.yaml$/, "project"],
  [/^data\/relations\.yaml$/, "relations"],
  [/^domain\/roles\.yaml$/, "roles"],
  [/^features\/F-[^/]*\.md$/, "feature"],
  [TABLE_FILE, "table"],
  [ENDPOINT_FILE, "endpoint"],
  [/^design\/screens\/S-[^/]*\.json$/, "screen"],
  [/^domain\/rules\/R-[^/]*\.md$/, "rule"],
  [/^design\/flows\/P-[^/]*\.yaml$/, "flow"],
  [/^architecture\/components\/[^/]*\.yaml$/, "component"],
  [/^architecture\/flows\/P-[^/]*\.yaml$/, "archflow"],
  [/^architecture\/adr\/ADR-[^/]*\.md$/, "adr"],
  [/^data\/fixtures\/FX-[^/]*\.yaml$/, "fixture"],
  [/^(tests|quality)\/scenarios\/[^/]*\.yaml$/, "test"],
  [/^tech\/stack\/[^/]*\.yaml$/, "stack"],
  [/^nfr\/NFR-[^/]*\.yaml$/, "nfr"],
  [/^tech\/environments\.yaml$/, "environments"],
  [/^security\/threats\/SEC-[^/]*\.yaml$/, "threat"],
  [/^security\/data\.yaml$/, "security_data"],
  [/^security\/rights\.yaml$/, "rights"],
  [/^security\/asvs\.yaml$/, "asvs"],
  [/^security\/summary\.md$/, "security_summary"],
];

/** File type from its path; `undefined`: outside the model, ignored. */
export const kindOf = (path: string): Kind | undefined =>
  KIND_FILES.find(([pattern]) => pattern.test(path))?.[1];

/**
 * Journeys `design/flows/P-*`: the `.yaml` is a model entity (`kindOf`, TK-103); the inherited `.json` (B325 g) is
 * only read by the worker, without a schema, never validated or rewritten.
 */
export const isFlowPath = (path: string): boolean =>
  /^design\/flows\/P-[^/]*\.(yaml|json)$/.test(path);

/** File of the tables folder: one that `kindOf` does not recognize is reported (apart from `.gitkeep`). */
export const isTableDirPath = (path: string): boolean =>
  path.startsWith("data/tables/") && path.split("/").pop() !== ".gitkeep";

export const SCHEMAS = {
  project: ProjectManifestSchema,
  table: TableSchema,
  relations: RelationsFileSchema,
  endpoint: EndpointSchema,
  screen: ScreenSchema,
  test: TestScenarioSchema,
  roles: RolesFileSchema,
  rule: BusinessRuleSchema,
  flow: FlowSchema,
  fixture: FixtureSchema,
  component: ComponentSchema,
  archflow: ArchFlowSchema,
  adr: AdrSchema,
  stack: StackSchema,
  nfr: NfrSchema,
  environments: EnvironmentsFileSchema,
  threat: ThreatSchema,
  security_data: SecurityDataSchema,
  rights: RightsFileSchema,
  asvs: AsvsFileSchema,
  security_summary: SecuritySummarySchema,
} as const satisfies Record<string, z.ZodType>;

/**
 * Schema of a file type: the table changes shape with the spec version; an endpoint without `methode` is an
 * operation of the technical specification, the REST format still being read (B720).
 */
export function schemaFor(kind: Kind, version: SpecVersion, data: unknown): z.ZodType {
  if (kind === "table" && version === 2) return TableV2Schema;
  if (kind === "endpoint" && !isRestEndpoint(data)) return OperationSchema;
  return SCHEMAS[kind as keyof typeof SCHEMAS];
}

export type SpecVersion = 1 | 2;

/** Key giving an entity's identifier in the raw data. */
export function idKey(kind: Kind): string {
  return kind === "test" ? "feature" : "id";
}

/** Prefixes whose file may carry only the slug (`T-x` -> `x.yaml`). */
const SLUG_NAMED = ["T-", "C-", "ST-"];

/** The file name must be the identifier (or start with `<id>-`); for a table, a component or a technical choice, the slug is enough. */
export function idMatchesFile(path: string, id: string): boolean {
  const base = (path.split("/").pop() ?? "").replace(/\.[^.]+$/, "");
  const slugOnly = SLUG_NAMED.some((p) => id.startsWith(p) && base === id.slice(p.length));
  return base === id || base.startsWith(`${id}-`) || slugOnly;
}
