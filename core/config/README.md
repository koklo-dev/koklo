# @koklo/config

Shared configuration of the monorepo: tsconfig, Biome, Vitest, and the boundary checks between packages.

## Boundaries between packages (CDC §16.4)

Two checks, both run by `pnpm lint`:

1. **`turbo boundaries`** applies the `boundaries.tags` rules of the root `turbo.json`. Each tag lists, through `dependencies.allow` (or `deny` for `api` and `worker`), the tags a package may depend on. These rules encode the table of §16.4.
2. **`src/check-deep-imports.ts`** refuses any deep import (`@koklo/pkg/src/...`): only the entry points declared in the target package's `exports` field are allowed. `turbo boundaries` does not detect it.

### Declaring the tag of a new package

**Each future package declares its tag in its own `turbo.json`**, at the root of the package:

```json
{ "extends": ["//"], "tags": ["domain"] }
```

The tag is the package's short name from §16.2 (`domain`, `db`, `contract`, `schema`, `github`, `rules`, `delivery`, `cli`, `api`, `worker`, `web`, `ui`, `config`). A package without a tag is subject to no rule: do not forget it. If a package must depend on another one the table does not allow, the change goes through an update of §16.4 of the vision, then of the rules of the root `turbo.json`.

### Tests

`test/boundaries.test.ts` plays the rules of the root `turbo.json` on the workspaces of `fixtures/boundaries/`: `domain` depending on `db` makes `turbo boundaries` fail, a deep import is refused by `check-deep-imports`.
