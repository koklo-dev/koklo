# 0003 — Versions parallèles : une version est un panier, pas une étape

- **Statut** : accepté le 2026-12-13 (décision de Jo)
- **Modifie** : [0002](0002-versions-du-projet.md). Restent valables : le numéro semver lu par la cliente, le départ à
  v0.1.0, les deux tags `spec-vX.Y.Z` et `vX.Y.Z`, la correction d'une version signée dans une version suivante,
  release-please côté code. Sont remplacés : « une seule version en cadrage », « la spec en cours est la prochaine
  version » et « les demandes de changement sont le diff avec le dernier instantané ».
- **S'appuie sur** : [0001](0001-base-d-abord.md) (la base fait foi, GitHub est une copie synchronisée)

## Contexte
L'ADR 0002 faisait des versions une suite d'étapes : finir et signer v0.1.0, puis ouvrir v0.2.0. Ce n'est pas comme
ça qu'une équipe travaille. Dès la première version, on range des idées pour la V2 ou la V3, et on peut commencer à
cadrer la V2 avant d'avoir figé la V1. Le cadrage est libre depuis le 12/12 (livrables sans ordre imposé) ; les
versions doivent l'être aussi.

## Décision

### Plusieurs versions ouvertes en même temps
- On crée une version quand on veut. Chacune a son propre état : **Idées → En cadrage → Chez la cliente
  (→ Changements demandés) → Validée → En construction → En recette → Livrée**. Exemple : v0.1.0 en construction,
  v0.2.0 en cadrage, v0.3.0 à l'état d'idées. Aucune limite au nombre de versions ouvertes ni en cadrage.
- **« Plus tard » n'est pas une version** : c'est la réserve des éléments qui n'ont pas encore de version.
- Le numéro d'une version non signée peut changer (Koklo propose le numéro à la soumission à partir du diff, comme
  dans 0002) ; il reste unique dans le projet et devient définitif à la signature.
- Une version non signée peut être supprimée. La confirmation demande où vont ses éléments : une autre version ou
  « Plus tard ».
- **L'ordre ne compte qu'à deux moments.** Une version ne se signe que si toutes les versions de numéro inférieur
  sont signées ou supprimées, parce que le contenu de v0.2.0 comprend celui de v0.1.0. Les livraisons suivent aussi
  l'ordre des numéros, parce que release-please est linéaire. Le cadrage, la relecture, la validation par élément et
  la construction peuvent se chevaucher.

### Le champ « Prévu pour »
- Chaque élément porte `prevu_pour` : fonctionnalité, critère d'acceptation, règle, rôle, table, composant, décision,
  opération, menace, écran, scénario de test, ticket. Valeur : une version non signée, ou « Plus tard » (vide).
- Un sous-élément (critère d'une fonctionnalité, scénario d'un critère) **hérite** de son parent, et ne peut pas être
  prévu pour une version antérieure à celle de son parent.
- On le change librement tant que la version quittée et la version visée ne sont pas signées. Un élément entré dans
  une version signée n'en sort plus ; le modifier crée une **évolution** pour une version suivante.
- Un élément créé prend la version choisie dans le sélecteur du haut, sinon la plus petite version non signée. Une
  proposition de Koklo porte aussi un `prevu_pour`, modifiable avant d'appliquer.
- Retirer un élément à partir d'une version : `retire_dans: vX.Y.Z`. Les versions inférieures le gardent.
- **Le contenu d'une version V** = les éléments prévus pour V ou pour une version inférieure, non retirés à V,
  chacun dans son état à V (évolutions appliquées). C'est une fonction pure, `resolveVersion`, utilisée partout :
  écrans, diff, signature, tickets, recette, `koklo verify`.

### Les évolutions prévues
- Pour changer un élément dans une version supérieure sans toucher la version inférieure, on écrit une
  **évolution** : le contenu complet de l'élément tel qu'il sera dans la version visée. Exemple : F-001 Inscription
  par e-mail dans v0.1.0, et son évolution « avec Google » dans v0.2.0.
- Le même mécanisme sert après une signature : corriger F-001 signé dans v0.1.0, c'est écrire son évolution dans la
  version suivante.
- Un élément peut avoir une évolution par version. Si la version inférieure change ensuite, Koklo fusionne champ par
  champ dans les évolutions supérieures (même règle que la synchro, ADR 0001) et signale un conflit quand le même
  champ a changé des deux côtés.

### En base (Drizzle, `packages/db`)
- **`spec_entities` reste la copie de travail** : une ligne par élément, dont le contenu est son état dans la plus
  petite version non signée qui le contient (le **socle** de l'élément). Si toutes ses versions sont signées, c'est
  son état dans la dernière. Colonnes ajoutées : `planned_version_id` (`null` = Plus tard) et
  `retired_in_version_id`.
- **`spec_evolutions`** (nouvelle) : `entity_id`, `version_id`, `data`, `version` (verrou optimiste),
  `base_entity_version` (version du socle quand l'évolution a été écrite, pour savoir qu'elle est à revoir),
  `deleted_at`, `updated_at`, `updated_by`. Unique `(entity_id, version_id)`.
- **`spec_changes`** gagne `target_version_id` (`null` = copie de travail) : le journal, le commit groupé et le temps
  réel savent quelle version une modification touche. Changer `prevu_pour` est une modification journalisée comme
  une autre.
- **`project_versions`** (0002) : on retire la contrainte « une seule version en cadrage » et le champ
  `previous_version_id` (la précédente se déduit du numéro). On ajoute `title` et `goal` (objectif en une phrase),
  l'état `ideas`, et l'unicité `(project_id, major, minor, patch)`.
- **`version_entities`** (instantané à la signature) reste : le contenu résolu de la version, copié à la signature,
  avec l'empreinte qui lie la signature. **`version_deliverables`** reste : un livrable se fige « pour vX »
  indépendamment dans chaque version, et peut y être écarté (« Pas pour cette version »). **`version_reviews`** reste
  inchangé.
- **Validations par élément** : liées à l'élément, à la version et à l'empreinte de son contenu résolu dans cette
  version. Un élément validé dans v0.1.0 et inchangé dans v0.2.0 reste validé.
- **`tickets.version_id`** : la version que le ticket construit. Elle suit l'élément du ticket et peut changer tant
  que le ticket n'a pas commencé et que sa version n'est pas livrée.
- **À la signature de V** : instantané, empreinte, tâche `version-tag` (0002), puis repli des évolutions : pour
  chaque élément dont V était le socle, l'évolution de la version suivante (s'il y en a une) devient le contenu de
  `spec_entities`, dans une transaction journalisée.

### Dans Git
- **Pas de branche par version** (0002 confirmé) : une seule branche suivie, la base fait foi.
- L'arbre principal reflète `spec_entities`. Chaque fichier porte `prevu_pour` et, s'il y a lieu, `retire_dans`. Un
  critère prévu pour une autre version que sa fonctionnalité porte la ligne `_Prévu pour : v0.2.0_` sous son titre.
- `versions.yaml` (racine de la spec) liste toutes les versions : numéro, titre, objectif, état, dates, tag.
- `versions/vX.Y.Z/evolutions/<chemin de l'élément>` contient les évolutions, au même format que le fichier
  principal (exemple : `versions/v0.2.0/evolutions/features/F-001-inscription.md`).
- `versions/vX.Y.Z/contenu.yaml`, écrit à la signature, liste les éléments de la version (genre, identifiant,
  empreinte), l'empreinte globale, la signataire et la date. Le commit tagué `spec-vX.Y.Z` contient aussi les éléments
  prévus plus tard : `contenu.yaml` dit lesquels font partie de la version. Le commit suivant replie les évolutions de
  la version suivante dans l'arbre principal.
- Le manifeste passe à `spec_version: 3`. Un fichier sans `prevu_pour` (formats 1 et 2) est lu comme prévu pour la
  première version. Une version inconnue dans `prevu_pour` est une erreur de validation ; un push qui fait entrer ou
  sortir un élément d'une version signée est refusé comme conflit.

### Diff, relecture et demandes de changement
- **Les changements de V** = le diff entre le contenu résolu de V et celui de la version qui la précède, signée
  (instantané) ou non (calcul à la volée). « Comparer » fonctionne entre deux versions quelconques.
- La Relecture se fait par version : « Vous relisez v0.2.0 · 4 changements ».
- Déplacer un élément d'une version soumise à la cliente change son empreinte et annule la soumission, comme toute
  modification.
- Une demande de changement de la cliente repasse les éléments visés « À revoir » dans la version soumise. Koklo peut
  proposer de les déplacer dans une version suivante.

### Côté code
- Le circuit de 0002 ne change pas : `release-as`, jalon GitHub `vX.Y.Z`, check `koklo/version`, webhooks.
- Plusieurs jalons peuvent être ouverts. La construction de v0.3.0 peut commencer avant la livraison de v0.2.0, mais
  `release-as` passe à 0.3.0 seulement après cette livraison. Une PR du jalon v0.3.0 fusionnée avant partirait dans
  la release de v0.2.0 : Koklo la signale et propose de la garder derrière un drapeau de fonctionnalité.

### Côté cliente
- Marie ne voit pas de numéros : un élément est « Dans cette version » (celle qu'on lui soumet) ou « Prévu plus
  tard ». Elle signe une version à la fois, dans l'ordre.

### Droits et accès
- Créer, renuméroter ou supprimer une version : propriétaire ou admin. Changer `prevu_pour` ou écrire une
  évolution : les rôles qui écrivent la spec. Signer : la cliente seule. Poser un tag : Koklo seul.
- Parité MCP : un agent local branché par MCP dispose des mêmes procédures que l'agent serveur, dans les limites des
  rôles de son utilisateur.

### API (oRPC, et outils MCP du même nom)
| Procédure | Effet |
|---|---|
| `versions.create({ number?, title, goal? })` | Ouvre une version à l'état Idées (numéro proposé si absent) |
| `versions.update({ id, number?, title?, goal?, status? })` | Renomme, renumérote ou passe en cadrage, tant que non signée |
| `versions.delete({ id, moveTo })` | Supprime une version non signée ; ses éléments vont dans `moveTo` (version ou Plus tard) |
| `versions.list`, `versions.get`, `versions.checks` | Lecture (la cliente sans les contrôles) |
| `versions.diff({ from, to })` | Diff entre deux versions quelconques |
| `spec.plan({ entityIds, versionId \| null })` | Déplace des éléments (règles de `canPlan`) |
| `spec.write({ ..., versionId })` | Écrit dans le socle ou dans l'évolution de `versionId` |
| `spec.get({ at })` | Lit le contenu résolu d'une version |
| `submit`, `withdraw`, `approve`, `requestChanges`, `startBuild` | Inchangés (0002), avec la règle d'ordre pour `submit` et `approve` |

`versions.prepareNext` de 0002 disparaît, remplacé par `versions.create`.

### Logique pure (`packages/domain`)
`resolveVersion(entities, evolutions, versions, v)`, `diffResolved(a, b)`, `canPlan(item, from, to, versions)`,
`isSignable(v, versions)` (toutes les versions inférieures signées ou supprimées), `evolutionsToReview(entity)`,
`proposeNextNumber` (0002).

## Conséquences
- Le cadrage n'impose plus d'ordre entre versions : on prépare v0.2.0 et v0.3.0 pendant que v0.1.0 avance.
- Une seule notion à comprendre côté écran, « Prévu pour », présente sur chaque élément, avec une colonne et un filtre
  Version dans les tableaux, un sélecteur de version dans la pastille du haut et un widget des versions ouvertes.
- Coût : une table de plus (`spec_evolutions`), un repli à la signature, et `resolveVersion` à tester à fond (c'est
  le cœur du modèle).
- Rien n'est implémenté à ce stade ; les tâches seront découpées dans la séance de cadrage du code.
