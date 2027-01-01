# Preview modules

`develop` stays releasable as the current version while the next one is built. The modules of the version being built
are **preview modules**: they are off unless the instance lists them.

```bash
KOKLO_PREVIEW_MODULES=framing,functional,review,versions,design,mockups
```

- Accepted names: `framing`, `functional`, `review`, `versions` (v0.2.0), `design` (sprint 7) and `mockups` (sprint 8). Anything else stops the process with a configuration error.
- A preview module that is not listed serves no operation on any door (screen, MCP, Koklo agent) and shows no app on
  the desktop. The screen reads the list from `/api/config`.
- `versions.list` and `versions.create` are served while `framing` is listed. With `versions` listed too, the Versions
  module takes their place: its app (the versions, the page of each version and "Plus tard") and `versions.get`,
  `versions.elements`, `versions.diff` (KO-607), `versions.update`, `versions.delete` (KO-602), `versions.submit` and `versions.remind` (KO-506)
  join them. Without it, no version is ever submitted to the client.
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
- The Versions app (KO-506) submits what the framing froze: `versions` without `framing` is a configuration error too.
- The Design app (KO-701) is opened from the Framing folder's Design tile: `design` without `framing` is a configuration
  error too. With `design` off, its operations are not served and the sync leaves the repository's `design/` folder
  alone (`design/system.yaml`, `design/supports.yaml`, `design/screens.yaml`, `design/screens/S-nn.yaml`,
  `design/flows/P-<slug>.yaml`); the framing's own Design deliverable page stays as it is. With it on, a commit that
  holds a Design change moves a format 3 repository to `spec_version: 4`, and a legacy `design/screens/S-nn.json` is
  rewritten as `S-nn.yaml`.
- The Mockups app (KO-801) draws the screens the Design lists: `mockups` without `design` is a configuration error too.
  Its mockups (`design/mockups/S-nn.yaml` and the documents `design/mockups/S-nn/<support>.html`, KO-802) are part of
  the Design spec, synced only while `design` is listed. A commit that holds a mockup moves a format 4 repository to
  `spec_version: 5` (see the [mockup format](mockup-format.md)).

The list is `PREVIEW_MODULE_IDS` (`core/platform/src/preview-modules.ts`). The flag goes away when v0.2.0 ships.
