# 0002 — Les projets avancent par versions, marquées par deux tags du même numéro

- **Statut** : accepté le 2026-12-11 (décision de Jo), modifié le 2026-12-13 par
  [0003](0003-versions-paralleles.md) (versions parallèles : plusieurs versions ouvertes, champ « Prévu pour »)
- **S'appuie sur** : [0001](0001-base-d-abord.md) (la base fait foi, GitHub est une copie synchronisée)

## Contexte
Koklo ne connaissait qu'un jalon, la Baseline 0 (tag `baseline-0` posé à la signature de la cliente), et rien après.
Un projet réel vit plusieurs versions : un premier périmètre signé, puis une V2, une V3, chacune avec sa spec et le code
qui la livre. Le code de Koklo est déjà versionné par release-please (tag `vX.Y.Z` qui déclenche la production par
l'infra) ; les projets que Koklo pilote n'avaient aucun équivalent.

## Décision

### Une version
Une version est un objet du projet : un numéro semver, un périmètre de spec signé par la cliente, les tickets qui le
construisent, une recette et une livraison. Elle vit en base ; Git en garde la trace par ses tags.

- **Numéro**, lu du point de vue de la cliente : majeure = rupture pour les utilisateurs ou première mise en service
  réelle (v1.0.0) ; mineure = nouveau périmètre signé ; correctif = code corrigé sans changement de spec. Koklo propose
  le numéro à partir du diff, l'équipe peut le changer avant la soumission.
- **La première version validée est v0.1.0.** La Baseline 0 n'est plus un cas à part : c'est la validation de v0.1.0.
- **Cycle de vie** : En cadrage → Chez la cliente (→ Changements demandés → En cadrage) → Validée → En construction →
  En recette → Livrée. *Remplacé par 0003* : plusieurs versions peuvent être ouvertes et en cadrage en même temps,
  avec un état Idées en tête ; seules la signature et la livraison suivent l'ordre des numéros.

### La spec d'une version
- ~~La spec en cours est la prochaine version.~~ *Remplacé par 0003* : chaque élément porte `prevu_pour` ;
  `spec_entities` est la copie de travail et `spec_evolutions` garde les changements prévus pour une version
  supérieure.
- **Une version validée ne change plus.** À la signature, ses éléments sont copiés en base (instantané) et restent
  lisibles en lecture seule. Une erreur trouvée ensuite se corrige dans la version suivante.
- **Les validations par élément sont reprises** : un élément validé et inchangé reste validé dans la version suivante ;
  seuls les éléments modifiés repassent en relecture. « Figer » un livrable devient « Figer pour vX.Y.Z ».
- **Les demandes de changement sont un diff**, sans branche de spec (remplace la conception v0.6 §6.1 et §6.2 sur ce
  point). *Précisé par 0003* : le diff d'une version se calcule avec la version qui la précède, signée ou non.

### Deux tags du même numéro
| Tag | Posé par | Sur | Quand |
|---|---|---|---|
| `spec-vX.Y.Z` | Koklo (worker), jamais un humain ni l'agent | le commit de spec qui contient l'instantané signé | à la signature de la cliente |
| `vX.Y.Z` | release-please, à la fusion de la PR de release | le commit livré, dans chaque dépôt de code du projet | recette passée |

Le préfixe `spec-` évite toute collision quand la spec et le code partagent un dépôt (`projects.spec_path`).

- **Côté spec** : la signature est liée à une empreinte du contenu de l'instantané, pas à un SHA, puisque le commit
  arrive après. Une tâche du worker attend que la synchro ait commité jusqu'à la dernière modification incluse, pose un
  tag annoté et publie une release GitHub (récapitulatif client). GitHub en panne : la version est « validée, tag en
  attente », comme un commit en attente aujourd'hui. Le dépôt de spec porte `versions.yaml` et un `CHANGELOG.md` de la
  spec, écrits par un codec. Un tag `spec-v*` posé à la main est signalé, pas importé.
- **Côté code** : au passage en construction, Koklo fixe le numéro attendu (`release-as` dans
  `release-please-config.json` de chaque dépôt de code), crée un jalon GitHub `vX.Y.Z` pour les tickets et les PR, et
  publie un check `koklo/version` sur la PR de release, vert quand les tickets sont terminés et la recette passée. Les
  webhooks `release` et `deployment_status` font passer la version à Livrée puis en production. Un correctif (vX.Y.1)
  suit release-please sans signature ni tag de spec.
- Les dépôts déployés par `josias-koffi/infra` gardent le circuit actuel (`develop` → staging, tag `vX.Y.Z` →
  production).

### Droits
Soumettre, préparer la version suivante, lancer la construction : propriétaire ou admin. Signer ou demander des
changements : la cliente seule. Poser un tag : Koklo seul. L'agent ne signe ni ne livre. Chaque étape est écrite au
journal d'audit et notifiée.

## Conséquences
- Nouvelles tables : `project_versions`, `version_entities` (instantané), `version_deliverables` (état des livrables
  par version), `version_reviews` (journal immuable des soumissions, signatures, demandes) ; `tickets.version_id` quand
  les tickets arriveront. *Complété par 0003* : `spec_evolutions`, `spec_entities.planned_version_id` et
  `retired_in_version_id`, `spec_changes.target_version_id`.
- `SpecGit` gagne `createTag` et `createRelease` (GitHub et `GIT_MODE=local`) ; nouvelle file `version-tag`.
- API `versions.*` (list, get, diff, checks, prepareNext (remplacé par `create` dans 0003), submit, withdraw, approve, requestChanges, startBuild) et un
  paramètre `at` sur les lectures de spec.
- Écrans : l'app « Baseline 0 » devient l'app « Versions » (le lot 11 = page de v0.1.0), pastille de version et
  « Comparer » dans les apps de livrable, Relecture limitée aux changements, tickets et recette rattachés à une version.
- Le tag `baseline-0` de l'ancien Koklo n'est plus posé ; un projet repris de l'ancien Koklo avec ce tag reçoit
  `spec-v0.1.0` sur le même commit.
- Rien n'est implémenté à ce stade : le cadrage du code (structure, sprints, tâches reliées aux écrans) se fait à part.
