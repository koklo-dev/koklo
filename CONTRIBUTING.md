# Contribuer à Koklo

Merci de votre intérêt. Quelques règles pour que le projet reste simple à lire et rapide.

## Licence et accord de contribution

Koklo est *fair source* sous Business Source License 1.1 (voir [`LICENSING.md`](LICENSING.md)). Avant que votre
première pull request soit fusionnée, signez une seule fois l'accord de contribution ([`CLA.md`](CLA.md)) : un robot
vous le demande en commentaire, il suffit de répondre par la phrase indiquée. Vous gardez la propriété de votre code ;
le CLA permet de le distribuer dans l'offre hébergée, et chaque version passe en open source (Apache 2.0) trois ans
après sa publication.

## Règles de code


1. **Une modification de la spec passe toujours par `writeEntity`** (`packages/sync`). Jamais d'écriture directe dans
   `spec_entities` ou dans le dépôt git : sinon le journal, le temps réel et la synchronisation se désaccordent.
2. **Un nouveau genre d'élément = un codec** (`packages/sync/src/codecs.ts`) : validation, chemin, écriture et lecture
   du fichier. Le reste (journal, commit, import, conflits, temps réel) fonctionne sans autre code.
3. **Pas d'appel à GitHub dans une requête de l'API.** Ce qui touche GitHub va dans le worker.
4. **Tests** : toute règle de synchronisation a son test d'intégration contre Postgres et `MemoryGit`
   (`@koklo/sync/testing`).
5. **TypeScript exécuté tel quel par Node** dans les apps : pas de syntaxe qui demande une transformation
   (`erasableSyntaxOnly`), comme les propriétés de paramètre ou les `enum`.
6. Les textes de l'interface sont en français, en phrases simples.

Avant d'ouvrir une pull request : `pnpm build && pnpm typecheck && pnpm lint && pnpm test`.
