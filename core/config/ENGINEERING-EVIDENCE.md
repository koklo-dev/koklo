# Evidence for the engineering rules — TK-1 (`packages/config`)

Command: `engineering-rules.sh validate --root . --agent developer --path packages/config --evidence packages/config/ENGINEERING-EVIDENCE.md`

| Rule                         | Evidence                                                                                                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `global.scope`               | Diff limited to `packages/config` and the allowed root files (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, `biome.json`, `tsconfig.json`, `.nvmrc`, `docs/adr`). |
| `global.verification`        | `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (4 tests, 100 % coverage), `pnpm build` green; CI job `ci` green on db49549 (run 40417358677).                |
| `global.dependency-currency` | Versions resolved on the registry on 2026-10-26 (`npm view <pkg> version`): table `package \| chosen version \| latest stable \| source` in the body of PR #6.                             |
| `docs.continuous`            | ADR `docs/adr/0000-template.md` and `docs/adr/0001-monorepo-pnpm-turborepo.md`; report `docs/changelog/reports/2026-10-26-TK-1.md`.                                                        |
| `privacy.minimization`       | Not applicable: the package only holds tooling configuration, no personal data.                                                                                                            |
| `privacy.rights`             | Not applicable: no personal data collected or stored.                                                                                                                                      |
| `privacy.sensitive-logging`  | Not applicable: no application code, no log.                                                                                                                                               |
| `security.authorization`     | Not applicable: no endpoint or access code, only configuration.                                                                                                                            |
