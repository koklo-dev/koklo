# Releases

Koklo is released with [release-please](https://github.com/googleapis/release-please). Nothing in this folder creates a
tag or a version: the tag `vX.Y.Z` is made when the release pull request is merged.

| File | What it is |
| --- | --- |
| `CHANGELOG.md` (root) | Written by release-please from the Conventional Commits that reach `main`. Never edited by hand. |
| `version.txt` (root) | The version the API answers on `/health`. release-please keeps it in step with the manifest. |
| `docs/releases/vX.Y.Z.md` | The release notes written for people: what you can do in that version. Written by hand before the release, linked from the GitHub release. |

## How a version is made

1. Pull requests merge into `develop` (staging deploys on each push, with the last released version on `/health`).
2. A maintainer promotes `develop` to `main` with the **Promote** workflow.
3. release-please opens (or updates) the release pull request on `main`: it changes `CHANGELOG.md`,
   `version.txt` and `.release-please-manifest.json` together.
4. Merging that pull request creates the tag `vX.Y.Z` and the GitHub release; the tag starts the **Deploy** workflow,
   which builds the images and deploys production (`deploy: tag` in `.deploy/manifest.yaml`).
5. Production's `GET /health` then answers `{ "ok": true, "version": "X.Y.Z" }`.

## The first release: v0.1.0

The manifest starts at `0.0.0` and `bump-minor-pre-major` is on, so the first release pull request proposes `0.1.0`
(a `feat` commit bumps the minor before 1.0.0, a breaking change does too, never to 1.0.0). Check that the release pull
request says `0.1.0` before merging it. If it proposes anything else, force the number once with a commit on `main`
(or an empty one) that has this footer:

```
Release-As: 0.1.0
```

Do not set `release-as` in `release-please-config.json`: it would stay there and pin every later release. Do not edit
the manifest, `version.txt` or the changelog by hand either; a test checks that the two version files agree.

The notes of that release are in [`v0.1.0.md`](v0.1.0.md).

## Before production

The release is deployed by the infrastructure repository. The v0.1.0 checklist that is not in this repository:

- daily encrypted database backups kept off the server;
- one restore tested on staging and written down in the infrastructure repository;
- the operator's legal facts filled in `apps/web/src/legal/operator.ts` (see [`docs/legal.md`](../legal.md)).
