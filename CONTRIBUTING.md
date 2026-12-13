# Contribuer à Koklo

Merci de votre intérêt. Quelques règles pour que le projet reste simple à lire et rapide.

## Licence et accord de contribution

Koklo est *fair source* sous Business Source License 1.1 (voir [`LICENSING.md`](LICENSING.md)). Avant que votre
première pull request soit fusionnée, signez une seule fois l'accord de contribution ([`CLA.md`](CLA.md)) : un robot
vous le demande en commentaire, il suffit de répondre par la phrase indiquée. Vous gardez la propriété de votre code ;
le CLA permet de le distribuer dans l'offre hébergée, et chaque version passe en open source (Apache 2.0) trois ans
après sa publication.

## Par où commencer

- **Le plan** : [`docs/suivi/`](docs/suivi/README.md) liste les versions, les sprints et les tickets. Chaque ticket est
  relié à ses écrans de référence ([`docs/ecrans/`](docs/ecrans/README.md)).
- **L'architecture** : un cœur, des modules, des connecteurs ([ADR 0004](docs/adr/0004-modules-et-kit.md)) ; une
  opération, trois portes ([ADR 0005](docs/adr/0005-une-operation-trois-portes.md)) ; organisation, espaces et
  équipes ([ADR 0006](docs/adr/0006-espaces-et-equipes.md)).
- **Les guides** : [créer un module](docs/guides/creer-un-module.md), [créer une app](docs/guides/creer-une-app.md),
  [nommage](docs/guides/nommage.md), [règles d'interface](docs/guides/regles-ux.md).

## Pull requests

1. **Une pull request = un ticket** du suivi (`KO-nnn`), ou une issue acceptée pour une app de la communauté. Titre en
   Conventional Commits, portée = module : `feat(idea): publier l'idée (KO-203)`.
2. **L'UX compte autant que le code** : un écran est fini quand il correspond à sa planche (banc de comparaison,
   clair et sombre). Une pull request qui change un écran montre ses captures.
3. **Le contrôle du Kit passe avant la relecture** : manifeste valide, frontières respectées, parité MCP, aucun texte
   en dur, tables avec `organization_id` et `space_id`, états vide, chargement et erreur.
4. **CI verte, une relecture humaine.** Aucun agent ne fusionne.

## Règles de code

1. **Une modification de la spec passe toujours par `writeEntity`** (`packages/sync`). Jamais d'écriture directe dans
   `spec_entities` ou dans le dépôt git : sinon le journal, le temps réel et la synchronisation se désaccordent.
2. **Un nouveau genre d'élément = un codec** (`packages/sync/src/codecs.ts`, déclaré par son module dans
   `entities`) : validation, chemin, écriture et lecture du fichier. Le reste (journal, commit, import, conflits, temps réel) fonctionne sans autre code.
3. **Pas d'appel à GitHub dans une requête de l'API.** Ce qui touche GitHub va dans le worker.
4. **Tests** : toute règle de synchronisation a son test d'intégration contre Postgres et `MemoryGit`
   (`@koklo/sync/testing`).
5. **TypeScript exécuté tel quel par Node** dans les apps : pas de syntaxe qui demande une transformation
   (`erasableSyntaxOnly`), comme les propriétés de paramètre ou les `enum`.
6. Les textes de l'interface sont en français, en phrases simples, dans le catalogue de messages du module.
7. **Toute action est une opération du Kit** (dès le sprint 0) : plus de route écrite à la main dans `apps/api`.

Avant d'ouvrir une pull request : `pnpm build && pnpm typecheck && pnpm lint && pnpm test`.
