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

En développement, connectez-vous avec n'importe quelle adresse : le lien de connexion s'affiche dans le terminal de
l'API. Le premier passage crée votre organisation, puis votre premier projet.

### Comptes, organisations, GitHub

- **Connexion** : Better Auth, avec GitHub (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`) ou un lien envoyé par
  e-mail. Session en cookie sur la même origine que l'écran.
- **Organisations** : chaque projet, clé d'IA et installation GitHub appartient à une organisation. Rôles : `owner`,
  `admin` (gèrent l'organisation, GitHub, les clés et les projets), `dev`, `designer` (écrivent la spec), `business`
  (lit), `client` (aura sa propre vue).
- **Application GitHub** : installée depuis Réglages → GitHub. Au retour, Koklo vérifie avec le jeton de la personne
  qu'elle voit bien l'installation, sinon n'importe qui pourrait relier l'installation d'un autre. Réglages de l'app :
  Setup URL `$PUBLIC_URL/api/github/callback`, « Request user authorization (OAuth) during installation » coché,
  permission Contents en lecture et écriture, événement `push` vers `$PUBLIC_URL/webhooks/github`.
- **Clés d'IA** : une par fournisseur et par organisation, chiffrées avec `KOKLO_ENCRYPTION_KEY`, jamais renvoyées
  à l'écran (seuls les quatre derniers caractères).

## Organisation

Le dépôt passe à un découpage en cœur, modules et connecteurs ([ADR 0004](docs/adr/0004-modules-et-kit.md)) au
sprint 0 ; le plan de développement est dans [`docs/suivi/`](docs/suivi/README.md).

| Dossier | Rôle |
| --- | --- |
| `apps/api` | API Hono : contrat oRPC, Better Auth, flux SSE `/events`, installation et webhook GitHub |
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

Les tests de `packages/sync` et de `apps/api` utilisent Postgres (`TEST_DATABASE_URL`, par défaut
`postgres://postgres@localhost:5432/koklo_test` ; l'API crée sa propre base `koklo_test_api` à côté).

## Licence

Koklo est **fair source**, pas open source : le code est public, sous [Business Source License 1.1](LICENSE).
Vous pouvez l'installer sur votre serveur et l'utiliser en production, y compris pour vos clients, sauf deux cas :
le proposer à d'autres comme service hébergé, ou l'utiliser dans une organisation de 50 personnes ou plus, ou de
plus de 10 M€ de chiffre d'affaires. Dans ces cas, une licence commerciale ou l'offre Koklo hébergée est nécessaire.
Chaque version passe sous licence Apache 2.0 trois ans après sa publication.

Le détail, avec des exemples : [`LICENSING.md`](LICENSING.md). Le nom et le logo : [`TRADEMARKS.md`](TRADEMARKS.md).
Pour contribuer : [`CONTRIBUTING.md`](CONTRIBUTING.md) et l'accord de contribution [`CLA.md`](CLA.md).
