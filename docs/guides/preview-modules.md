# Preview modules

`develop` stays releasable as the current version while the next one is built. The modules of the version being built
are **preview modules**: they are off unless the instance lists them.

```bash
KOKLO_PREVIEW_MODULES=framing,functional
```

- Accepted names: `framing`, `functional` (v0.2.0). Anything else stops the process with a configuration error.
- A preview module that is not listed serves no operation on any door (screen, MCP, Koklo agent) and shows no app on
  the desktop. The screen reads the list from `/api/config`.
- The `versions.*` operations are served while `framing` is listed.
- Spec repositories are written in format 3 (`planned_for`, `versions.yaml`, `spec_version: 3`) only while `framing` is
  listed. Without it, what is committed to Git is what v0.1.0 commits.
- Set it on the API and on the worker. Development has it on (`dev.env`), and so does staging
  (`.deploy/manifest.yaml`); production does not.
- Migrations run whether a module is on or not, and what a module stored is still exported and erased with a person or
  an organization.
- The `functional.listEntities`, `createEntity`, `updateEntity` and `deleteEntity` operations of the minimal Functional
  app are part of v0.1.0: the flag does not remove them.

The list is `PREVIEW_MODULE_IDS` (`core/platform/src/preview-modules.ts`). The flag goes away when v0.2.0 ships.
