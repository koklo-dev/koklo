import type {
  Adr,
  ArchFlow,
  AsvsFile,
  BusinessRule,
  Component,
  Endpoint,
  EnvironmentsFile,
  Feature,
  Fixture,
  Flow,
  Nfr,
  Operation,
  ProjectManifest,
  RelationsFile,
  RightsFile,
  RolesFile,
  Screen,
  SecurityData,
  SecuritySummary,
  Stack,
  Table,
  TestScenario,
  Threat,
} from "./entities/index.ts";

/** A file of the spec repository, as given by the caller (no I/O here). */
export type SpecFile = { path: string; content: string };

export type Issue = {
  rule: 4 | 5 | 7 | "structure";
  code: string;
  severity: "error" | "warning";
  path: string;
  pointer: string;
  entityId?: string;
  message: string;
};

export type ValidationReport = {
  ok: boolean;
  counts: { error: number; warning: number };
  issues: Issue[];
};

export type Parsed<T> = { path: string; value: T };

export type ParsedSpec = {
  project?: Parsed<ProjectManifest>;
  features: Parsed<Feature>[];
  tables: Parsed<Table>[];
  relations: Parsed<RelationsFile>[];
  /** Endpoints in REST format only; the technical specification's operations are in `operations`. */
  endpoints: Parsed<Endpoint>[];
  screens: Parsed<Screen>[];
  tests: Parsed<TestScenario>[];
  roles: Parsed<RolesFile>[];
  rules: Parsed<BusinessRule>[];
  flows: Parsed<Flow>[];
  fixtures: Parsed<Fixture>[];
  components: Parsed<Component>[];
  archFlows: Parsed<ArchFlow>[];
  adrs: Parsed<Adr>[];
  stacks: Parsed<Stack>[];
  operations: Parsed<Operation>[];
  nfrs: Parsed<Nfr>[];
  environments: Parsed<EnvironmentsFile>[];
  /** Security deliverable (TK-117): threats, then at most one file for each of the four others. */
  threats: Parsed<Threat>[];
  securityData: Parsed<SecurityData>[];
  rights: Parsed<RightsFile>[];
  asvs: Parsed<AsvsFile>[];
  securitySummaries: Parsed<SecuritySummary>[];
};
