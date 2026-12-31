import { isRestEndpoint, type RolesFile } from "../entities/index.ts";
import { compare, sortIssues, structIssue } from "../issue.ts";
import { splitPlannedFor } from "../planned-for.ts";
import type { Issue, Parsed, ParsedSpec, SpecFile } from "../types.ts";
import { parseAdrMarkdown } from "./adr-markdown.ts";
import { parseFeatureMarkdown } from "./feature-markdown.ts";
import {
  idKey,
  idMatchesFile,
  isTableDirPath,
  type Kind,
  kindOf,
  type SpecVersion,
  schemaFor,
} from "./kinds.ts";
import { duplicateIdIssues } from "./roles-file.ts";
import { parseRuleMarkdown } from "./rule-markdown.ts";
import { parseSummaryMarkdown } from "./summary-markdown.ts";
import { loadJson, loadYaml } from "./yaml.ts";
import { parseWithSchema, rawId } from "./zod-issues.ts";
import { applyZoneAlias } from "./zone-alias.ts";

type FileResult = { ok: true; value: unknown; id?: string } | { ok: false; issues: Issue[] };

function checkVersion(path: string, data: unknown): Issue | undefined {
  if (data === null || typeof data !== "object" || !("spec_version" in data)) return undefined;
  if ([1, 2, 3, 4].includes(data.spec_version as number)) return undefined;
  const message = `Version de spec non prise en charge : ${JSON.stringify(data.spec_version)} (les versions 1, 2, 3 et 4 le sont).`;
  return structIssue("STRUCT_UNSUPPORTED_SPEC_VERSION", path, message, "/spec_version");
}

/** Entity schemas of the format, read from the manifest: 2 for `spec_version` 2, 3 or 4, otherwise 1 (absent, invalid or refused further on). */
function specVersionOf(files: readonly SpecFile[]): SpecVersion {
  const manifest = files.find((file) => file.path === "koklo.project.yaml");
  const loaded = manifest ? loadYaml(manifest.path, manifest.content) : undefined;
  const data = loaded?.ok ? loaded.data : undefined;
  return data !== null &&
    typeof data === "object" &&
    "spec_version" in data &&
    (data.spec_version === 2 || data.spec_version === 3 || data.spec_version === 4)
    ? 2
    : 1;
}

/** `planned_for` says when an element applies (format 3), not what it is: the entity schemas do not carry it. */
function withoutPlanning(data: unknown): unknown {
  if (data === null || typeof data !== "object" || !("planned_for" in data)) return data;
  const { planned_for: _planned, ...entity } = data as Record<string, unknown>;
  return entity;
}

/** Entity described by a YAML or JSON file: alias `domaine`, schema depending on the version. */
function parseData(file: SpecFile, kind: Kind, version: SpecVersion): FileResult {
  const loaded =
    kind === "screen" ? loadJson(file.path, file.content) : loadYaml(file.path, file.content);
  if (!loaded.ok) return loaded;
  const versionIssue = kind === "project" ? checkVersion(file.path, loaded.data) : undefined;
  if (versionIssue) return { ok: false, issues: [versionIssue] };
  const id = rawId(loaded.data, idKey(kind));
  const aliased =
    kind === "table" || kind === "endpoint"
      ? applyZoneAlias(file.path, loaded.data, id)
      : { ok: true as const, data: loaded.data };
  if (!aliased.ok) return aliased;
  const entity = version === 2 ? withoutPlanning(aliased.data) : aliased.data;
  const schema = schemaFor(kind, version, entity);
  const result = parseWithSchema(schema, file.path, entity, id);
  if (!result.ok) return result;
  const duplicates =
    kind === "roles" ? duplicateIdIssues(file.path, result.value as RolesFile) : [];
  return duplicates.length > 0
    ? { ok: false, issues: duplicates }
    : { ok: true, value: result.value, id };
}

const MARKDOWN_PARSERS = {
  feature: parseFeatureMarkdown,
  rule: parseRuleMarkdown,
  adr: parseAdrMarkdown,
  security_summary: parseSummaryMarkdown,
} as const;

const isMarkdownKind = (kind: Kind): kind is keyof typeof MARKDOWN_PARSERS =>
  Object.hasOwn(MARKDOWN_PARSERS, kind);

function parseOne(file: SpecFile, kind: Kind, version: SpecVersion): FileResult {
  if (!isMarkdownKind(kind)) return parseData(file, kind, version);
  const result = MARKDOWN_PARSERS[kind](file.path, splitPlannedFor(file.content).content);
  if (!result.ok) return result;
  const id = "id" in result.value ? result.value.id : undefined;
  return { ok: true, value: result.value, id };
}

/** File of the tables folder outside the format, or `data/relations.yaml` in v2: reported, never ignored. */
function unknownFileIssue(
  path: string,
  kind: Kind | undefined,
  version: SpecVersion,
): Issue | undefined {
  if (kind === undefined && isTableDirPath(path)) {
    const message = `Le fichier ${path} n'est pas au format attendu : un fichier de table se nomme data/tables/<slug>.yaml (identifiant T-<slug>).`;
    return structIssue("STRUCT_UNKNOWN_TABLE_FILE", path, message);
  }
  if (kind === "relations" && version === 2) {
    const message = `Le fichier ${path} n'existe plus en version 2 : les relations se déclarent dans chaque table (relations: [{vers, cardinalite}]).`;
    return structIssue("STRUCT_UNKNOWN_FILE", path, message);
  }
  return undefined;
}

const stem = (path: string) => path.replace(/\.[^./]*$/, "");
/** Stable order: path without extension, then full path (S-register before S-register-success). */
const byPath = (a: SpecFile, b: SpecFile) =>
  compare(stem(a.path), stem(b.path)) || compare(a.path, b.path);

const IDENTIFIED = new Set<Kind>([
  "feature",
  "table",
  "endpoint",
  "screen",
  "rule",
  "flow",
  "fixture",
  "component",
  "archflow",
  "adr",
  "stack",
  "nfr",
  "threat",
]);

const empty = (): ParsedSpec => ({
  features: [],
  tables: [],
  relations: [],
  endpoints: [],
  screens: [],
  tests: [],
  roles: [],
  rules: [],
  flows: [],
  fixtures: [],
  components: [],
  archFlows: [],
  adrs: [],
  stacks: [],
  operations: [],
  nfrs: [],
  environments: [],
  threats: [],
  securityData: [],
  rights: [],
  asvs: [],
  securitySummaries: [],
});

/** List of the snapshot that receives each entity kind (`project` is a separate field). */
const LIST_OF = {
  feature: "features",
  table: "tables",
  relations: "relations",
  endpoint: "endpoints",
  screen: "screens",
  test: "tests",
  roles: "roles",
  rule: "rules",
  flow: "flows",
  fixture: "fixtures",
  component: "components",
  archflow: "archFlows",
  adr: "adrs",
  stack: "stacks",
  nfr: "nfrs",
  environments: "environments",
  threat: "threats",
  security_data: "securityData",
  rights: "rights",
  asvs: "asvs",
  security_summary: "securitySummaries",
} as const satisfies Record<Exclude<Kind, "project">, keyof ParsedSpec>;

/** Stores a valid entity in the right list of the snapshot. */
function place(spec: ParsedSpec, kind: Kind, path: string, value: unknown): void {
  const entry = { path, value } as Parsed<never>;
  if (kind === "project") spec.project = entry;
  else if (kind === "endpoint" && !isRestEndpoint(value)) spec.operations.push(entry);
  else spec[LIST_OF[kind]].push(entry);
}

/** Identifier that disagrees with the file name, or already taken: the entity is excluded. Otherwise reserves the identifier. */
function identityIssue(
  path: string,
  kind: Kind,
  id: string,
  claimed: Map<string, string>,
): Issue | undefined {
  if (!idMatchesFile(path, id)) {
    const message = `L'identifiant ${id} ne correspond pas au nom du fichier ${path}.`;
    return structIssue("STRUCT_ID_MISMATCH", path, message, "/id", id);
  }
  const key = `${kind}:${id}`;
  const first = claimed.get(key);
  if (first !== undefined) {
    const message = `L'identifiant ${id} est déjà défini par ${first}.`;
    return structIssue("STRUCT_DUPLICATE_ID", path, message, "/id", id);
  }
  claimed.set(key, path);
  return undefined;
}

/**
 * Text -> entities. Files processed by increasing path; a failing entity is excluded from
 * `spec` and reported; the first identifier met wins, duplicates are reported.
 */
export function parseSpecFiles(files: readonly SpecFile[]): { spec: ParsedSpec; issues: Issue[] } {
  const spec = empty();
  const issues: Issue[] = [];
  const claimed = new Map<string, string>();
  const version = specVersionOf(files);
  const ordered = [...files].sort(byPath);
  for (const file of ordered) {
    const kind = kindOf(file.path);
    const unknown = unknownFileIssue(file.path, kind, version);
    if (unknown) issues.push(unknown);
    if (kind === undefined || (kind === "relations" && version === 2)) continue;
    const result = parseOne(file, kind, version);
    if (!result.ok) {
      issues.push(...result.issues);
      continue;
    }
    const id = IDENTIFIED.has(kind) ? result.id : undefined;
    const identity = id === undefined ? undefined : identityIssue(file.path, kind, id, claimed);
    if (identity) {
      issues.push(identity);
      continue;
    }
    place(spec, kind, file.path, result.value);
  }
  return { spec, issues: sortIssues(issues) };
}
