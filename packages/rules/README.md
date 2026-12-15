# @koklo/rules

Catalog of the Koklo engineering rules: zod schemas, parsing (`parseCatalog`) and the shipped
catalog (`loadBuiltInCatalog`). Private package, tag `rules`, **pure**: only dependency `zod`, no
clock, no randomness, no I/O in `src`. Batch A of TK-71: catalog; batch B: layered
composition, locked rules, waivers, resolution and explanation; batch C adds
`koklo-strict` and `validateEvidence`.

## Usage

```ts
import { loadBuiltInCatalog, parseCatalog } from "@koklo/rules";

const result = parseCatalog(jsonText); // never throws
if (result.ok) console.log(result.value.rules.length);
else console.error(result.error.code, result.error.path, result.error.message);

const builtIn = loadBuiltInCatalog(); // 34 rules, 13 profiles, 4 protected rules
```

The input is in snake_case (`schema_version`, `catalog_version`, `protected_rule_ids`), the output
in camelCase. Maximum size: `MAX_CATALOG_BYTES` (1 MiB of UTF-8 bytes).

## Composition and resolution (batch B)

```ts
import { loadBuiltInCatalog, renderExplanation, resolveEffectiveRules } from "@koklo/rules";

const result = resolveEffectiveRules({
  catalog: loadBuiltInCatalog(),
  layers: [
    {
      level: "project",
      author: "jane",
      override: [
        /* traced overrides */
      ],
    },
  ],
  role: "developer",
  path: "packages/api/src/a.ts",
  now: "2026-11-01", // injected: no clock in the package
  profiles: ["node", "typescript"],
});
if (result.ok) console.log(renderExplanation(result.value));
else console.error(result.error.code); // never throws
```

- **Layers**: `organization` < `group` < `project`, at most one per level, whatever the
  order of the array. The catalog (level `catalog`) is never a layer: a layer of
  level `catalog` or unknown is a `layer.invalid-level` error.
- **Monotonic lock**: a protected rule (or one listed in `lock` of a higher level, or
  added with `protected: true`) can no longer be weakened by a lower level. Any
  override that weakens it is rejected as a whole (`Conflict` `locked`), the rule stays
  strictly identical, trace included; hardening is still allowed. On a locked rule, an
  `enforcement` override is accepted only if it keeps the same kind, adapter, command and
  evidence, the same params apart from `max`, and a `max` that is an integer, ≥ 0 and at most the current one
  (`isLockedSafe`); swapping the adapter, changing `level`/`rule`/`scope` or adding a
  `command` is a `locked` conflict.
- **Base catalog**: it MUST come from `parseCatalog`, `loadBuiltInCatalog` or
  `withKokloStrict`; `resolveEffectiveRules` does not validate it again (consistency of `protectedRuleIds`
  and `protected` included). `withKokloStrict` replaces a pre-existing `strict.*` rule with the
  koklo-strict definition (protected); it is idempotent.
- **`canPass`** is relative to the given resolution: blocking `instruction` rules are
  not judged (nothing to prove). `packages[].profiles` replaces the root selection: a package
  with `profiles: []` removes `koklo-strict` for that path, by design.
- **Known limits**: a `file: "."` or `**` waiver covers the whole repository and `expires`
  has no maximum horizon; §17.2 asks for "per file", to be tightened in a follow-up ticket.
- **Traced overrides and waivers**: author, justification, `expires` (`YYYY-MM-DD`,
  bound included). Once expired, they are ignored and reported (`expired`). A waiver requires
  `expires` and only applies to its file.
- **`Resolution`**: JSON-serializable, deeply frozen, sorted by id; `rules`,
  `conflicts`, `disabled`, `waivers`. The inputs are never modified.
- **In-house path matcher (D6)**: `*` within a segment, `**` = 0..n segments, dotfiles
  included, neither `?` nor `[]`; a pattern without a wildcard covers the path and its descendants.
- **Sources of truth (D5)**: the koklo catalog is the source of truth; there is no
  automatic synchronization with Shipyard (the copy is checked by a drift test).

## `koklo-strict` profile and evidence (batch C)

`kokloStrictProfile` groups the 16 `strict.*` rules taken from the vision §17.1 to 17.3. The
profile is of kind `standard`: it is enabled explicitly (layer, root selection or
package), **never inferred** from the other profiles. The numeric limits are typed `params` of
the enforcement (`{ max: 50 }`), not text: fn-lines 50, cognitive complexity 15, source
file 300, test file 500, parameters 4, `noExplicitAny`.

```ts
import {
  loadBuiltInCatalog,
  resolveEffectiveRules,
  validateEvidence,
  withKokloStrict,
} from "@koklo/rules";

const catalog = withKokloStrict(loadBuiltInCatalog()); // adds profile, rules and locks
const resolution = resolveEffectiveRules({
  catalog,
  layers: [{ level: "project", profiles: ["koklo-strict"] }], // explicit activation
  role: "developer",
  path: "packages/api/src/a.ts",
  now: "2026-11-01",
});
const report = validateEvidence(resolution.value, {
  gates: [{ ruleId: "strict.fn-lines", status: "pass" }],
});
```

- **Locks (D3)**: the numeric limits, `strict.domain-purity` and
  `strict.conventional-commits` are protected; a lower level can neither disable nor
  weaken them (including raising a `max`); only hardening is allowed. The other
  `strict.*` rules can be overridden or waived with a trace.
- **`checkBiomeLimits(config)`** compares the `params` of the Biome gates with a configuration
  (`core/config/biome.json`, already read by the caller) and returns the drifts.
- **`validateEvidence(resolution, artefact)`** returns PASS, FAIL or UNVERIFIED per `gate`
  or `evidence` rule. A `blocking` rule without evidence is UNVERIFIED, never PASS; so is incomplete
  evidence (without a reference) or a gate that did not run. `advisory` rules do not
  block `canPass`. Nothing runs here: gate results come from CI, and
  no error repeats the text of an evidence.

- **Open point (tech lead)**: the vision §17.2 allows a `waivers.yaml` waiver on the
  limits; this package treats them as locked (a waiver on a locked rule
  gives a `locked` conflict). Tech-lead decision or another ticket.
- **Adapters**: `check-size` and `check-todo` (gates `strict.file-size-*` and
  `strict.no-dead-code-or-orphan-todo`) do not exist in the repository yet; while they are
  missing, these gates stay UNVERIFIED.
- **Files**: `koklo-strict-rules.ts` (the 16 rules), `koklo-strict.ts` (profile, locks),
  `with-koklo-strict.ts`, `biome-drift.ts`, `verdict.ts` (verdict of one rule),
  `validate-evidence.ts`, `evidence-types.ts`.

## Error codes

`catalog.too-large`, `catalog.invalid-json`, `catalog.invalid-shape`, `catalog.unknown-version`,
`catalog.duplicate-id`, `catalog.missing-enforcement`, `catalog.unknown-enforcement`,
`catalog.unknown-profile`, `catalog.unknown-protected-id`, `catalog.protected-mismatch`
(list `CATALOG_ERROR_CODES`). Composition: `layer.invalid-shape`, `layer.invalid-level`,
`layer.duplicate-level`, `layer.collision`, `layer.invalid-pattern`, `waiver.missing-expires`,
`waiver.invalid-expires`, `resolve.invalid-role`, `resolve.invalid-path`, `resolve.invalid-now`,
`resolve.unknown-profile` (`RULES_ERROR_CODES`). Evidence: `evidence.invalid-shape`
(`EVIDENCE_ERROR_CODES`). Details: `docs/domain-model.md`, sections
"Rules catalog" and "Rules composition".

## Shipped catalog

`src/catalog.json` is a copy of the Shipyard 2026.08.3 catalog, imported with
`with { type: "json" }`; `tsc` copies it to `dist/`. A drift test compares it with the
vault catalog when the vault is present.

## Commands

`pnpm --filter @koklo/rules test` (coverage: branches 90 %, lines 80 %), `lint`, `typecheck`,
`build`.
