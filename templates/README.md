# Templates

Starting points copied by the Koklo command line. A template is a complete, buildable package, so it is checked like
any other workspace package: built, type-checked, linted, tested and held to the boundaries.

- `module/`: the module `pnpm koklo new module <id>` copies into `modules/<id>` (KO-015). It is written with the id
  `module-template`; the command replaces each of its spellings (`module-template`, `moduleTemplate`,
  `ModuleTemplate`, `Module template`) in file names and contents, so write new template code with these spellings
  only where the new module's name belongs. `apps/cli/test/new-module.test.ts` generates a module from it and runs
  that module's tests, types and lint.

See [Create a module](../docs/guides/create-a-module.md).
