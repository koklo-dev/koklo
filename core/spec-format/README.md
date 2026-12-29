# @koklo/schema

Entity model of the Koklo spec repository (vision §12 and §16): Zod schemas, generated JSON Schemas,
hardened parsers (YAML, JSON, Markdown), consistency rules 4, 5 and 7 and validation report.
Private package of the monorepo, tag `schema`: no dependency on another application package.

## Role

The spec repository is a set of text files. This package reads, validates and
reports on them, **without ever reading the disk or the network**: the caller provides `{ path, content }`,
the package returns typed entities and a sorted report.

## Entities

| Spec repository file               | Type                                                        | Zod schema                               |
| ---------------------------------- | ----------------------------------------------------------- | ---------------------------------------- |
| `koklo.project.yaml`               | project manifest                                            | `ProjectManifestSchema`                  |
| `versions.yaml`                    | the project's versions (format 3)                           | `parseVersionsYaml`                      |
| `versions/vX.Y.Z/content.yaml`     | what the client signed in a version (format 3)              | `parseVersionContentYaml`                |
| `features/F-*.md`                  | feature (front matter + `## Description` + `AC-n` criteria) | `FeatureSchema`                          |
| `data/tables/<slug>.yaml`          | table, format v2 (`id: T-<slug>`)                           | `TableV2Schema`                          |
| `data/tables/T-*.yaml`             | table, format v1 (still read)                               | `TableSchema`                            |
| `data/relations.yaml`              | relations between fields (v1 only)                          | `RelationsFileSchema` / `RelationSchema` |
| `api/endpoints/*.yaml`             | endpoint: `E-<slug>` (v1) or `<zone>.<verbe>` (v2)          | `EndpointSchema`                         |
| `design/screens/S-*.json`          | screen (tree of annotated nodes)                            | `ScreenSchema`                           |
| `{tests,quality}/scenarios/*.yaml` | test scenario linked to a feature                           | `TestScenarioSchema`                     |
| `domain/roles.yaml`                | product roles (`RL-`) and permissions (`PM-`)               | `RolesFileSchema`                        |
| `domain/rules/R-*.md`              | business rule (front matter + `## Énoncé` + `## Exemples`)  | `BusinessRuleSchema`                     |

All objects are `z.strictObject` (unknown key refused), except the screen node
(`z.looseObject`): only the keys the rules need are typed, the others pass. The file type
is inferred from the path (`parse/kinds.ts`); a file outside the model is ignored. The file
name must be the entity's identifier (or start with `<id>-`); for a table, the slug
is enough (`T-x` -> `x.yaml`).

Spec format (TK-106): the manifest's `spec_version` is 1, 2 or 3 (default 1; any other value:
`STRUCT_UNSUPPORTED_SPEC_VERSION`). In v2 and v3 the tables follow `TableV2Schema` (`nom`, `zone`, typed
fields `texte(n)`, `ref(T-x)`, `enum`, `relations: [{vers, cardinalite}]`) and `data/relations.yaml`
is refused (`STRUCT_UNKNOWN_FILE`). `domaine:` is read as an alias of `zone:` (tables, endpoints,
features); both keys with different values are a schema violation. Any file of
`data/tables/` outside the format (apart from `.gitkeep`) is reported (`STRUCT_UNKNOWN_TABLE_FILE`).

## Parallel versions (format 3, ADR 0003)

Format 3 (`spec_version: 3`) carries the project's parallel versions: the v2 schemas, plus `planned_for`
on element files and `versions.yaml`. `splitPlannedFor` / `withPlannedFor` read and write the key,
`emitVersionsYaml` / `parseVersionsYaml` the file (number, title, goal, state, `signed_at` and `tag` once signed and
tagged), `emitVersionContentYaml` / `parseVersionContentYaml` a signed version's `content.yaml` (KO-606: `version`,
`fingerprint`, `signed_by`, `signed_at`, `elements` with `kind`, `id`, `fingerprint`). The other rows of the table are
not implemented yet.

| File or field                                    | Role                                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `planned_for: v0.2.0` (front matter or YAML)     | Version of the item; empty = "Later", missing = first version                        |
| `retired_in: v0.3.0`                             | The item disappears from this version on                                             |
| `_Prévu pour : v0.2.0_` under `### AC-n — titre` | Criterion planned for another version than its feature (never an earlier version)    |
| `versions.yaml`                                  | All the versions: number, title, goal, state, dates, tag `spec-vX.Y.Z`               |
| `versions/vX.Y.Z/evolutions/<path>`              | Change of an item for this version, in the format of its main file                   |
| `versions/vX.Y.Z/content.yaml`                   | Written at signing: items of the version (kind, id, fingerprint), global fingerprint |

A file without `planned_for` (any format) is read as planned for the first version. Planned rules, not
implemented yet: a version unknown to `versions.yaml` is a reference error; a sub-item inherits the version of
its parent. The content of a version is computed by `resolveVersion` (`core/platform`), never by reading the
tree as is.

## Generated JSON Schemas

`src/json-schemas.ts` produces one draft 2020-12 JSON Schema per entity with `z.toJSONSchema`
(`io: "input"`, `$id` = `https://koklo.dev/schemas/spec/v1/<name>.schema.json`). The ten files
are versioned in `schemas/` (`endpoint`, `feature`, `project`, `relation`, `roles`, `rule`,
`screen`, `table`, `table-v2`, `test-scenario`) and regenerated by:

```bash
pnpm --filter @koklo/schema schemas:generate
```

An anti-drift test compares the content of `schemas/` with Zod's output: changing a schema without
regenerating makes CI fail. `schemas/` is excluded from the Biome formatter (the package's `biome.json`)
so that the canonical serialization stays intact.

## Canonical serialization

`canonicalize(value)` returns deterministic JSON: sorted keys (UTF-16 code units), arrays
in order, 2-space indentation, a single final `\n`. An `undefined` property is omitted;
any other non-JSON value (non-finite number, `bigint`, function, non-plain object, circular
reference) throws a `CanonicalizeError` whose `path` is the offending JSON pointer.

## Hardened parsers

- **YAML** (`yaml` 2.9.1, `parseDocument`, never `parse`): YAML 1.2, `core` schema, duplicate key
  refused, `<<` merge disabled, a single document, aliases / anchors / explicit tags
  refused, `toJS({ maxAliasCount: 0 })`.
- **Size**: at most 1,048,576 characters per file (`STRUCT_FILE_TOO_LARGE`).
- **JSON** (screens): `JSON.parse` under `try/catch`. Known limit: a duplicate key is not
  detected there, the last value wins (`JSON.parse` does not expose it).
- **Feature Markdown**: front matter between two `---` lines, `## Description` section,
  `## Critères d'acceptation` section with `### AC-n — titre` and bullets `**Étant donné**`,
  `**Quand**`, `**Alors**`, `**Et**`. The body **replaces** the `description` and `criteres` keys
  of any front matter, without an issue.
- **Emitter** `emitFeatureMarkdown(feature)` (TK-44a): the inverse of the parser, pure, which only throws
  `EmitFeatureError` (`path` = JSON pointer of the refused value). Front matter with a FIXED
  key order (`id, titre, statut, priorite, tables, endpoints, ecrans, roles, regles, nfr`, lists in
  flow style), then `## Description` and the criteria; order of lists and criteria kept,
  `AC-n` identifiers never renumbered. `parseFeatureMarkdown(emit(f))` returns `f` and the emission is
  idempotent (the F-001 fixture is re-emitted byte for byte). Refused: a feature invalid for
  `FeatureSchema`, duplicate criterion identifiers, a title, criterion title or step text on
  several lines (or with NUL, or edge whitespace for the last two), a description containing
  a `## ...` or `---` line (front matter or section injection). The title is quoted in YAML
  when needed, never an anchor or a tag.
- **Roles and permissions** (`domain/roles.yaml`, TK-53b): `{ roles, permissions }`, both
  lists optional (the scaffold's `roles: []` and `{}` are valid). Role: `id` `RL-…`, `nom`,
  `description?`, `permissions` (`PM-…` ids). Permission: `id` `PM-slug(.slug)*`, `action`
  (`lire`, `creer`, `modifier`, `supprimer`, `executer`), `ressource` (table `T-…` or endpoint
  `E-…`), `conditions` (texts), `endpoints`. An id repeated in the file gives
  `STRUCT_DUPLICATE_ID` (pointer `/roles/<i>/id` or `/permissions/<i>/id`) and excludes the file.
- **Business rule** (`domain/rules/R-nnn-slug.md`, `parseRuleMarkdown`): front matter `id`
  (`R-` and at least 3 digits), `type` (`contrainte`, `calcul`, `workflow`), `tables`,
  `endpoints`; `## Énoncé` section required (`/enonce`); `## Exemples` optional, one bullet
  per example (`/exemples`). The other sections are ignored. The body replaces `enonce` and
  `exemples` of the front matter. The other files of `domain/` are ignored. TK-103: `titre?`,
  `etats?` (state names of a workflow, the first one is the initial state) and `fonctionnalites?`
  (`F-nnn`, rule 4) are added, `emitRuleMarkdown` writes the canonical file.
- **Roles, continued (TK-103)**: the role carries `restrictions?` (`PM-… -> text`), the permission
  `libelle?`; `ressource` and `action` accept a business name (`agenda`, `modifier`), rule 4
  only checking `T-…` and `E-…`; `emitRolesYaml` writes the canonical file.
- **Flows** (`design/flows/P-<slug>.yaml`, `parseFlowFile`, kind `flow`, TK-103): `id`
  `P-slug`, `titre`, `acteur`, `depart { libelle, ecran? }`, `etapes`, `erreurs [{ etape, texte }]`,
  `fonctionnalites`; `emitFlowYaml` writes it. A legacy `.json` is still read by the worker's indexer.
- **Technical specification (TK-115)**: `tech/stack/<slug>.yaml` (kind `stack`, identifier `ST-<slug>`),
  `api/endpoints/<zone.verbe>.yaml` without a `methode` key (operation, `spec.operations`; the REST format
  is still read into `spec.endpoints` and is never written), `nfr/NFR-nnn.yaml` and
  `tech/environments.yaml` (variables: name and usage only). Emitters `emitStackYaml`,
  `emitOperationYaml`, `emitNfrYaml`, `emitEnvironmentsYaml`. The
  `tech/cahier-technique/NN-<slug>.md` sections follow the format of the architecture sections.
- **Secret values (TK-115)**: `findSecretPaths` returns the pointers of the offending texts, never the
  value; the API and the worker refuse with `SECRET_REFUSAL_MESSAGE`.
- **Security deliverable (TK-117)**: `security/threats/SEC-Txx.yaml` (`spec.threats`),
  `security/data.yaml`, `security/rights.yaml` (generated), `security/asvs.yaml` and
  `security/summary.md` (seven sections with fixed titles, no technical identifier). Emitters
  `emitThreatYaml`, `emitSecurityDataYaml`, `emitRightsYaml`, `emitAsvsYaml`,
  `emitSummaryMarkdown`. The `security/dossier/NN-<slug>.md` sections follow the same section
  format; the generated scenarios `quality/scenarios/abuse/*.feature` are not read.
- **Security rules** (`src/security/`, pure): rights matrix and abuse cases, Gherkin
  scenarios, validation blockers, ASVS level and coverage, client summary, GDPR register.
  No retention period is hard-coded.
- No parser throws: every error becomes a `STRUCT_*` `Issue`.

## Rules and issue codes

The report is a list of `Issue` `{ rule, code, severity, path, pointer, entityId?, message }`,
sorted by `path`, `pointer`, `code`, `message`. `ok` is `true` when there is no error;
warnings (rule 7) do not make it fail. The 61 codes of `ISSUE_CODES` are part of the
public contract.

| Rule                                                                                                                                                             | Severity | Codes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4: every link points to an existing entity                                                                                                                       | error    | `R4_UNKNOWN_FEATURE`, `R4_UNKNOWN_CRITERION`, `R4_UNKNOWN_TABLE`, `R4_UNKNOWN_FIELD`, `R4_UNKNOWN_ENDPOINT`, `R4_UNKNOWN_SCREEN`, `R4_MALFORMED_DATA_REF`, `R4_UNKNOWN_ROLE`, `R4_UNKNOWN_PERMISSION`, `R4_UNKNOWN_RULE`                                                                                                                                                                                                                                                                                                    |
| 5: `specifiee` has a screen or an endpoint, `implementee` a test per criterion; from `specifiee` on, each criterion has its steps in the order Given, When, Then | error    | `R5_SPECIFIED_WITHOUT_SCREEN_OR_ENDPOINT`, `R5_IMPLEMENTED_CRITERION_WITHOUT_TEST`, `R5_IMPLEMENTED_WITHOUT_CRITERIA`, `R5_CRITERION_INCOMPLETE`                                                                                                                                                                                                                                                                                                                                                                            |
| 7: no orphan entity                                                                                                                                              | warning  | `R7_ORPHAN_TABLE`, `R7_ORPHAN_ENDPOINT`, `R7_ORPHAN_SCREEN`, `R7_ORPHAN_TEST`, `R7_ORPHAN_ROLE`, `R7_ORPHAN_PERMISSION`, `R7_ORPHAN_RULE`                                                                                                                                                                                                                                                                                                                                                                                   |
| 4 (architecture, TK-111): a component, flow or decision reference points to an existing entity                                                                   | error    | `ARCH_UNKNOWN_TABLE`, `ARCH_UNKNOWN_FEATURE`, `ARCH_UNKNOWN_COMPONENT`, `ARCH_UNKNOWN_DECISION`, `ARCH_UNKNOWN_FLOW`, `ARCH_UNKNOWN_RULE`                                                                                                                                                                                                                                                                                                                                                                                   |
| architecture warnings (`architectureChecks`, never blocking, outside the report)                                                                                 | warning  | `ARCH_TABLE_UNOWNED`, `ARCH_TABLE_MULTI_OWNER`, `ARCH_EXT_OWNS_TABLE`, `ARCH_FEATURE_UNSERVED`, `ARCH_FLOW_MISSING`, `ARCH_SYNC_CYCLE`                                                                                                                                                                                                                                                                                                                                                                                      |
| 4 (technical specification, TK-115): component, decision, feature or rule cited by a choice, an operation or a requirement                                       | error    | `TECH_UNKNOWN_COMPONENT`, `TECH_UNKNOWN_DECISION`, `TECH_UNKNOWN_FEATURE`, `TECH_UNKNOWN_RULE`                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 7 (technical specification, TK-115): requirement or technical choice cited and not recorded yet                                                                  | warning  | `TECH_UNKNOWN_NFR`, `TECH_UNKNOWN_STACK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 4 (Security, TK-117): feature or role cited by a threat, the rights or an ASVS requirement                                                                       | error    | `SEC_UNKNOWN_FEATURE`, `SEC_UNKNOWN_ROLE`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 7 (Security, TK-117): other unknown reference, or classified field missing from the model                                                                        | warning  | `SEC_UNKNOWN_FIELD`, `SEC_UNKNOWN_LINK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| structure                                                                                                                                                        | error    | `STRUCT_YAML_SYNTAX`, `STRUCT_DUPLICATE_KEY`, `STRUCT_YAML_FORBIDDEN_FEATURE`, `STRUCT_MULTIPLE_DOCUMENTS`, `STRUCT_FILE_TOO_LARGE`, `STRUCT_JSON_SYNTAX`, `STRUCT_FRONT_MATTER_MISSING`, `STRUCT_MARKDOWN_SYNTAX`, `STRUCT_SCHEMA_VIOLATION`, `STRUCT_UNSUPPORTED_SPEC_VERSION`, `STRUCT_ID_MISMATCH`, `STRUCT_DUPLICATE_ID`, `STRUCT_UNKNOWN_TABLE_FILE`, `STRUCT_UNKNOWN_FILE`, `STRUCT_MIGRATION_ALREADY_V2`, `STRUCT_MIGRATION_SOURCE_INVALID`, `STRUCT_MIGRATION_UNKNOWN_REFERENCE`, `STRUCT_MIGRATION_TARGET_EXISTS` |

A data reference is `T-table` or `T-table.champ`. An entity that fails parsing is
excluded from the snapshot (`ParsedSpec`) and reported; rules 4, 5 and 7 run on the rest.
The first identifier met wins, duplicates are reported (`STRUCT_DUPLICATE_ID`).

Domain links (TK-53b). Rule 4, errors: a role cited by a feature or a screen
(`R4_UNKNOWN_ROLE`, `/roles/<i>`), a rule cited by a feature (`R4_UNKNOWN_RULE`,
`/regles/<i>`), a permission cited by a role (`R4_UNKNOWN_PERMISSION`), the resource or the
endpoints of a permission and the tables / endpoints of a rule (`R4_UNKNOWN_TABLE` /
`R4_UNKNOWN_ENDPOINT`) must exist. An unresolved link is an error even when
`domain/roles.yaml` is `roles: []`, missing or invalid. Rule 7, warnings: role cited
by no feature and no screen (`R7_ORPHAN_ROLE`), permission held by no role
(`R7_ORPHAN_PERMISSION`), rule cited by no feature (`R7_ORPHAN_RULE`).

## Purity

`src/` imports neither `node:*`, nor `fetch`, nor `process`, nor `Date`, nor `Math.random`, nor `console`:
a purity test checks it. Same inputs, same report, whatever the order of the files
(internal order: path without extension, then full path, so that `S-register` comes before
`S-register-success`). Only `scripts/generate-schemas.ts` touches the disk.

## Example

```ts
import { checkSpec, type SpecFile } from "@koklo/schema";

const files: SpecFile[] = [
  { path: "koklo.project.yaml", content: "projet: demo\norganisation: acme\nspec_version: 1\n" },
  { path: "data/tables/T-user.yaml", content: "id: T-user\nchamps: []\n" },
];

const report = checkSpec(files); // parse then rules 4, 5 and 7
if (!report.ok) {
  for (const issue of report.issues) console.error(`${issue.code} ${issue.path}${issue.pointer}`);
}
// report.counts -> { error, warning }; here: R7_ORPHAN_TABLE (warning), ok === true
```

`parseSpecFiles(files)` only returns `{ spec, issues }`; `validateSpec(spec)` only applies the
rules to entities already parsed; `parseFeatureMarkdown(path, content)` reads a single feature.

## Commands

```bash
pnpm --filter @koklo/schema test              # vitest + coverage (thresholds 80 % / 70 %)
pnpm --filter @koklo/schema schemas:generate  # regenerates schemas/*.schema.json
pnpm --filter @koklo/schema build             # dist/
```

## Layout

```text
src/
  codes.ts, types.ts, issue.ts, pointer.ts, canonical.ts, validate.ts, json-schemas.ts, index.ts
  entities/   ids, feature, project, data (table, relations, endpoint), screen (+ test scenario), domain (roles, permissions, rules)
  parse/      kinds (path -> type), hardened yaml / JSON, feature-markdown, rule-markdown, roles-file,
              markdown-sections,
              zod-issues (Zod errors -> issues), files (parseSpecFiles)
  rules/      index (resolution index), rule4 (+ rule4-links, rule4-domain), rule5, rule7 (+ rule7-domain)
scripts/generate-schemas.ts   schemas/  test/
```

### Structured criteria (`R5_CRITERION_INCOMPLETE`)

From `specifiee` on (so also `implementee` and `adoptee`), each criterion must hold at least one
`etant_donne` step, one `quand` and one `alors`, in that order (repetitions allowed). An `et`
step takes the role of the previous step; at the start, it is a fault. A single issue per
criterion (the first fault): pointer `/criteres/<i>/etapes/<j>` for a misplaced step,
`/criteres/<i>/etapes` for a missing role or an empty list. `brouillon` features are still tolerated;
the Markdown parser and the Zod schema add no constraint. `splitFrontMatter`
(`src/parse/frontmatter.ts`) is shared by the feature parsers (internal use).

## Migration from v1 to v2 (TK-106)

`migrateSpecToV2(files)` (`src/migrate/`, pure, no I/O) returns `{ changes, issues }`: the writes and deletions
that move a v1 spec to the v2 format (`<slug>.yaml` tables with relations stored in the source table,
`<zone>.<verbe>` endpoints and rewritten references, scenarios under `quality/`, `design/rules.yaml`, `01-*` sections,
`spec_version: 2`). All or nothing: an issue (`STRUCT_MIGRATION_*`, a `checkSpec` error) empties `changes`. The result
is checked by `checkSpec`. `MIGRATION_EXTRA_PATHS` lists the non-entity files the caller must also read.
