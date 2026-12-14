# Modules

A module is a Koklo app written in this repository (Ideas, Functional, Versions, Tickets…), our own included. Each
module lives in its own folder, `modules/<name>/`, with its manifest (`koklo.module.ts`), operations, tables, jobs,
windows, widgets and message catalogs.

A module imports only `@koklo/kit`, `@koklo/ui` and `@koklo/shell` (plus the `@koklo/config` tooling presets). It
never imports another module, the database or any other core package directly. The rule is enforced by
`turbo boundaries` through the `module` tag: give every module a `turbo.json` with `"tags": ["module"]`.

See [Create a module](../docs/guides/create-a-module.md) and [ADR 0004](../docs/adr/0004-modules-and-kit.md).
