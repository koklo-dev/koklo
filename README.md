# Koklo

De l'idée à la livraison : spec, données, architecture, design, code et suivi client dans un seul espace, pensé comme
un système d'exploitation (un bureau, des apps, plusieurs fenêtres ouvertes).

Ce dépôt est la nouvelle base de Koklo. L'ancienne vit dans `koklo-dev/koklo-legacy-2`.

## Le principe : la base d'abord, GitHub ensuite

Chaque modification est écrite en base dans la requête (quelques millisecondes), avec une version par élément. Un
worker regroupe ensuite les modifications en attente et écrit un seul commit dans le dépôt de spec du projet. Ce qui
est poussé hors de Koklo est réimporté élément par élément, avec une fusion à trois voies. Les écrans reçoivent chaque
changement en temps réel par SSE. Voir [ADR 0001](docs/adr/0001-base-d-abord.md).

```
Fenêtre ──modif + version──▶ API (Hono) ──transaction──▶ Postgres (éléments, journal, NOTIFY)
   ▲                                                         │            │
   └──────────── flux SSE ◀── LISTEN ────────────────────────┘            │ tâche pg-boss (3 s)
                                                                          ▼
                                              GitHub ◀── un commit groupé ── worker de synchro
                                                     ──── push étranger ──▶ import et fusion
```

## Démarrer

Prérequis : Node 22.18 ou plus récent, pnpm 10, Postgres 16 (ou Docker), git.

```bash
docker compose up -d postgres
cp .env.example .env
pnpm install
pnpm build
set -a; . ./.env; set +a
pnpm --filter @koklo/api dev      # API sur :4000
pnpm --filter @koklo/worker dev   # worker de synchronisation
pnpm --filter @koklo/web dev      # écran sur :5173
```

Avec `GIT_MODE=local`, chaque projet est synchronisé avec un dépôt git nu sous `.koklo/git/` : pas besoin de
l'application GitHub pour contribuer. Clonez ce dépôt, poussez-y une modification, puis cliquez sur « Réessayer »
dans l'indicateur : elle est importée.

## Organisation

| Dossier | Rôle |
| --- | --- |
| `apps/api` | API Hono : contrat oRPC, flux SSE `/events`, webhook GitHub |
| `apps/worker` | worker pg-boss : synchronisation avec GitHub ou un dépôt git local |
| `apps/web` | écran Vite, React, TanStack Router et Query : le bureau Koklo OS |
| `packages/sync` | le cœur : écriture en base, commit groupé, import, fusion, conflits |
| `packages/db` | schéma Drizzle et migrations |
| `packages/contract` | contrat oRPC partagé entre l'API et l'écran |
| `packages/schema` | format de la spec (YAML, Markdown), analyse et sérialisation |
| `packages/github` | application GitHub, jetons, Git Data, webhooks |
| `packages/llm` | fournisseurs d'IA |
| `packages/domain`, `packages/rules`, `packages/config` | règles métier, catalogue de règles, outillage |

## Vérifier

```bash
pnpm build && pnpm typecheck && pnpm lint && pnpm test
```

Les tests de `packages/sync` utilisent Postgres (`TEST_DATABASE_URL`, par défaut
`postgres://postgres@localhost:5432/koklo_test`).
