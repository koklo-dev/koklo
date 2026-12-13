# Gabarit de ticket

Un ticket dit quoi construire, à quoi ça doit ressembler et comment on sait que c'est fini. Il est assez précis
pour qu'un agent de code le réalise sans poser de question, et assez court pour être relu en une minute.

```markdown
### KO-nnn · Verbe + ce que la personne obtient

**Module** `module` · **Taille** S | M | L · **État** À faire · **Dépend de** KO-…

**Écrans** : `FinNomDeLaPlanche` (état), `FinNomSombre`, `FinMarie…` (vue cliente)

**Pourquoi** : une phrase, du point de vue de la personne.

**À construire**
- Le comportement, étape par étape, avec les textes exacts des maquettes.

**Critères d'acceptation**
- Soit …, quand …, alors …  (un test par critère)

**États à couvrir** : vide, chargement, erreur, droits insuffisants, sombre, téléphone si concerné.

**Opérations** : `module.verbe` (droit `module.write`, effet lecture | écriture | irréversible).

**Données** : tables, genres d'éléments de spec, migrations.

**Hors périmètre** : ce qui est laissé à un autre ticket.
```

## Tailles

| Taille | Durée | Au-delà |
| --- | --- | --- |
| S | une demi-journée au plus | — |
| M | une journée au plus | — |
| L | deux jours au plus | on découpe le ticket |

## Définition de fini

La même pour tous les tickets :

1. Les critères d'acceptation ont chacun leur test, et la CI est verte (`pnpm build && pnpm typecheck && pnpm lint
   && pnpm test`).
2. L'écran construit est comparé à ses planches par le banc de comparaison (`e2e/`) : aucun écart signalé au-delà
   de 4 px, en clair et en sombre, sur ordinateur et sur téléphone quand la planche existe.
3. Chaque opération ajoutée est disponible à l'écran, par MCP et pour l'agent Koklo (test de parité vert).
4. Aucun texte en dur dans `ui/` : tout passe par le catalogue de messages du module.
5. Le README du module liste ses opérations et ses écrans de référence.
6. Les états vide, chargement et erreur existent et suivent les composants de `@koklo/ui`.
