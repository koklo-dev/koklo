import {
  type Catalog,
  loadBuiltInCatalog,
  type Resolution,
  type ResolveInput,
  type Rule,
  resolveEffectiveRules,
  withKokloStrict,
} from "../src/index.ts";
import { layer, NOW, SRC_FILE } from "./compose-fixtures.ts";
import { readFixture } from "./helpers.ts";

export interface StrictSnapshotRule {
  readonly id: string;
  readonly severity: Rule["severity"];
  readonly protected: boolean;
  readonly agents: Rule["agents"];
  readonly enforcement: Rule["enforcement"];
}

/** Frozen list of the `strict.*` rules (vision §17.1 to 17.3): any drift breaks a test. */
export const strictSnapshot: readonly StrictSnapshotRule[] = JSON.parse(
  readFixture("koklo-strict-snapshot.json"),
);

/** Ids locked by D3: numeric limits, domain-purity, conventional-commits. */
export const LOCKED_STRICT_IDS: readonly string[] = [
  "strict.cognitive-complexity",
  "strict.conventional-commits",
  "strict.domain-purity",
  "strict.file-size-source",
  "strict.file-size-test",
  "strict.fn-lines",
  "strict.max-params",
  "strict.no-explicit-any",
];

export const STRICT_IDS: readonly string[] = strictSnapshot.map((r) => r.id);
export const strictCatalog = (): Catalog => withKokloStrict(loadBuiltInCatalog());

/** Resolution input on the koklo catalog; `strict` enables the profile through a project layer. */
export const strictInput = (extra: Partial<ResolveInput> = {}): ResolveInput => ({
  catalog: strictCatalog(),
  layers: [],
  role: "developer",
  path: SRC_FILE,
  now: NOW,
  profiles: ["node", "typescript"],
  ...extra,
});

export const activated = layer("project", { profiles: ["koklo-strict"] });

export const resolveStrict = (extra: Partial<ResolveInput> = {}): Resolution => {
  const result = resolveEffectiveRules(strictInput(extra));
  if (!result.ok) throw new Error(`résolution refusée : ${result.error.code}`);
  return result.value;
};

/** Catalog serialized in the input JSON format (snake_case) to go through `parseCatalog` again. */
export const toCatalogJson = (catalog: Catalog): string =>
  JSON.stringify({
    schema_version: catalog.schemaVersion,
    catalog_version: catalog.catalogVersion,
    protected_rule_ids: catalog.protectedRuleIds,
    profiles: catalog.profiles,
    rules: catalog.rules,
  });
