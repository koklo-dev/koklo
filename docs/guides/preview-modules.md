# Preview modules

`develop` stays releasable as the current version while the next one is built. The modules of the version being built
are **preview modules**: they are off unless the instance lists them.

```bash
KOKLO_PREVIEW_MODULES=framing,functional,review
```

- Accepted names: `framing`, `functional`, `review` (v0.2.0). Anything else stops the process with a configuration error.
- A preview module that is not listed serves no operation on any door (screen, MCP, Koklo agent) and shows no app on
  the desktop. The screen reads the list from `/api/config`.
- The `versions.*` operations are served while `framing` is listed.
- Spec repositories are written in format 3 (`planned_for`, `versions.yaml`, `spec_version: 3`) only while `framing` is
  listed. Without it, what is committed to Git is what v0.1.0 commits.
- Set it on the API and on the worker. Development has it on (`dev.env`), and so does staging
  (`.deploy/manifest.yaml`); production does not.
- Migrations run whether a module is on or not, and what a module stored is still exported and erased with a person or
  an organization.
- With `functional` off, the minimal Functional app of v0.1.0 is unchanged (its `features` tile and its
  `functional.listEntities`, `createEntity`, `updateEntity` and `deleteEntity` operations), and the sync leaves the
  repository's `functional/` folder alone. With it on, the Functional module takes that app's place: its operations
  replace those four and the `features` tile is gone.
- The Functional module is opened from the Framing folder only: `functional` without `framing` is a configuration
  error that stops the process.
- The Review (KO-501) lists the deliverables of the Framing folder: `review` without `framing` is a configuration error
  too. With `functional` off, no deliverable takes part in it yet, and every card says there is nothing to review.

The list is `PREVIEW_MODULE_IDS` (`core/platform/src/preview-modules.ts`). The flag goes away when v0.2.0 ships.
