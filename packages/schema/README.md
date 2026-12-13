# @koklo/schema

Modèle d'entités du dépôt de spec Koklo (vision §12 et §16) : schémas Zod, JSON Schema générés,
parseurs durcis (YAML, JSON, Markdown), règles de cohérence 4, 5 et 7 et rapport de validation.
Paquet privé du monorepo, tag `schema` : aucune dépendance vers un autre paquet applicatif.

## Rôle

Le dépôt de spec est un ensemble de fichiers texte. Ce paquet les lit, les valide et les
signale, **sans jamais lire le disque ni le réseau** : l'appelant fournit `{ path, content }`,
le paquet rend des entités typées et un rapport trié.

## Entités

| Fichier du dépôt de spec           | Type                                                        | Schéma Zod                               |
| ---------------------------------- | ----------------------------------------------------------- | ---------------------------------------- |
| `koklo.project.yaml`               | manifeste projet                                            | `ProjectManifestSchema`                  |
| `features/F-*.md`                  | feature (front matter + `## Description` + critères `AC-n`) | `FeatureSchema`                          |
| `data/tables/<slug>.yaml`          | table, format v2 (`id: T-<slug>`)                           | `TableV2Schema`                          |
| `data/tables/T-*.yaml`             | table, format v1 (toujours lue)                             | `TableSchema`                            |
| `data/relations.yaml`              | relations entre champs (v1 seulement)                       | `RelationsFileSchema` / `RelationSchema` |
| `api/endpoints/*.yaml`             | endpoint : `E-<slug>` (v1) ou `<zone>.<verbe>` (v2)         | `EndpointSchema`                         |
| `design/screens/S-*.json`          | écran (arbre de nœuds annotés)                              | `ScreenSchema`                           |
| `{tests,quality}/scenarios/*.yaml` | scénario de test lié à une feature                          | `TestScenarioSchema`                     |
| `domain/roles.yaml`                | rôles produit (`RL-`) et permissions (`PM-`)                | `RolesFileSchema`                        |
| `domain/rules/R-*.md`              | règle métier (front matter + `## Énoncé` + `## Exemples`)   | `BusinessRuleSchema`                     |

Tous les objets sont des `z.strictObject` (clé inconnue refusée), sauf le nœud d'écran
(`z.looseObject`) : seules les clés utiles aux règles sont typées, les autres passent. Le type de
fichier se déduit du chemin (`parse/kinds.ts`) ; un fichier hors modèle est ignoré. Le nom du
fichier doit être l'identifiant de l'entité (ou commencer par `<id>-`) ; pour une table, le slug
suffit (`T-x` -> `x.yaml`).

Format de spec (TK-106) : `spec_version` du manifeste vaut 1 ou 2 (défaut 1 ; autre valeur :
`STRUCT_UNSUPPORTED_SPEC_VERSION`). En v2 les tables suivent `TableV2Schema` (`nom`, `zone`, champs
typés `texte(n)`, `ref(T-x)`, `enum`, `relations: [{vers, cardinalite}]`) et `data/relations.yaml`
est refusé (`STRUCT_UNKNOWN_FILE`). `domaine:` est lu comme alias de `zone:` (tables, endpoints,
fonctionnalités) ; les deux clés différentes sont une violation de schéma. Tout fichier de
`data/tables/` hors format (hors `.gitkeep`) est signalé (`STRUCT_UNKNOWN_TABLE_FILE`).

## Versions parallèles (format 3, prévu par l'ADR 0003, pas encore implémenté)

Le format 3 (`spec_version: 3`) porte les versions parallèles du projet. Tant qu'il n'est pas implémenté, les
formats 1 et 2 restent les seuls acceptés.

| Fichier ou champ                                | Rôle                                                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `planned_for: v0.2.0` (front matter ou YAML)    | Version de l'élément ; absent ou vide en format 3 = « Plus tard »                          |
| `retired_in: v0.3.0`                            | L'élément disparaît à partir de cette version                                              |
| `_Prévu pour : v0.2.0_` sous `### AC-n — titre` | Critère prévu pour une autre version que sa fonctionnalité (jamais une version antérieure) |
| `versions.yaml`                                 | Toutes les versions : numéro, titre, objectif, état, dates, tag `spec-vX.Y.Z`              |
| `versions/vX.Y.Z/evolutions/<chemin>`           | Évolution d'un élément pour cette version, au format de son fichier principal              |
| `versions/vX.Y.Z/content.yaml`                  | Écrit à la signature : éléments de la version (genre, id, empreinte), empreinte globale    |

Règles prévues : un fichier sans `planned_for` en format 1 ou 2 est lu comme prévu pour la première version ; une
version inconnue de `versions.yaml` est une erreur de référence ; un sous-élément hérite de la version de son parent.
Le contenu d'une version se calcule par `resolveVersion` (`packages/domain`), jamais en lisant l'arbre tel quel.

## JSON Schema générés

`src/json-schemas.ts` produit un JSON Schema draft 2020-12 par entité avec `z.toJSONSchema`
(`io: "input"`, `$id` = `https://koklo.dev/schemas/spec/v1/<nom>.schema.json`). Les dix fichiers
sont versionnés dans `schemas/` (`endpoint`, `feature`, `project`, `relation`, `roles`, `rule`,
`screen`, `table`, `table-v2`, `test-scenario`) et régénérés par :

```bash
pnpm --filter @koklo/schema schemas:generate
```

Un test anti-dérive compare le contenu de `schemas/` à la sortie de Zod : modifier un schéma sans
régénérer fait échouer la CI. `schemas/` est exclu du formateur Biome (`biome.json` du paquet)
pour que la sérialisation canonique reste intacte.

## Sérialisation canonique

`canonicalize(value)` rend un JSON déterministe : clés triées (unités de code UTF-16), tableaux
dans l'ordre, indentation de 2 espaces, un seul `\n` final. Une propriété `undefined` est omise ;
toute autre valeur non JSON (nombre non fini, `bigint`, fonction, objet non simple, référence
circulaire) lève une `CanonicalizeError` dont `path` est le pointeur JSON fautif.

## Parseurs durcis

- **YAML** (`yaml` 2.9.1, `parseDocument`, jamais `parse`) : YAML 1.2, schéma `core`, clé dupliquée
  refusée, fusion `<<` désactivée, un seul document, alias / ancres / étiquettes explicites
  refusés, `toJS({ maxAliasCount: 0 })`.
- **Taille** : 1 048 576 caractères au plus par fichier (`STRUCT_FILE_TOO_LARGE`).
- **JSON** (écrans) : `JSON.parse` sous `try/catch`. Limite connue : une clé dupliquée n'y est pas
  détectée, la dernière valeur gagne (`JSON.parse` ne l'expose pas).
- **Markdown de feature** : front matter entre deux lignes `---`, section `## Description`,
  section `## Critères d'acceptation` avec `### AC-n — titre` et puces `**Étant donné**`,
  `**Quand**`, `**Alors**`, `**Et**`. Le corps **remplace** les clés `description` et `criteres`
  d'un éventuel front matter, sans issue.
- **Émetteur** `emitFeatureMarkdown(feature)` (TK-44a) : l'inverse du parseur, pure, qui ne lève que
  `EmitFeatureError` (`path` = pointeur JSON de la valeur refusée). Front matter à ordre de clés
  FIXE (`id, titre, statut, priorite, tables, endpoints, ecrans, roles, regles, nfr`, listes en
  style flux), puis `## Description` et les critères ; ordre des listes et des critères conservé,
  identifiants `AC-n` jamais renumérotés. `parseFeatureMarkdown(emit(f))` rend `f` et l'émission est
  idempotente (la fixture F-001 est réémise à l'octet près). Refus : feature invalide au sens de
  `FeatureSchema`, identifiants de critères dupliqués, titre, titre de critère ou texte d'étape sur
  plusieurs lignes (ou avec NUL, ou espace de bord pour les deux derniers), description contenant
  une ligne `## ...` ou `---` (injection de front matter ou de section). Le titre est cité en YAML
  si nécessaire, jamais d'ancre ni d'étiquette.
- **Rôles et permissions** (`domain/roles.yaml`, TK-53b) : `{ roles, permissions }`, les deux
  listes facultatives (`roles: []` du scaffold et `{}` sont valides). Rôle : `id` `RL-…`, `nom`,
  `description?`, `permissions` (ids `PM-…`). Permission : `id` `PM-slug(.slug)*`, `action`
  (`lire`, `creer`, `modifier`, `supprimer`, `executer`), `ressource` (table `T-…` ou endpoint
  `E-…`), `conditions` (textes), `endpoints`. Un id répété dans le fichier donne
  `STRUCT_DUPLICATE_ID` (pointeur `/roles/<i>/id` ou `/permissions/<i>/id`) et exclut le fichier.
- **Règle métier** (`domain/rules/R-nnn-slug.md`, `parseRuleMarkdown`) : front matter `id`
  (`R-` et 3 chiffres au moins), `type` (`contrainte`, `calcul`, `workflow`), `tables`,
  `endpoints` ; section `## Énoncé` obligatoire (`/enonce`) ; `## Exemples` facultative, une puce
  par exemple (`/exemples`). Les autres sections sont ignorées. Le corps remplace `enonce` et
  `exemples` du front matter. Les autres fichiers de `domain/` sont ignorés. TK-103 : `titre?`,
  `etats?` (noms d'états d'un workflow, le premier est l'état initial) et `fonctionnalites?`
  (`F-nnn`, règle 4) s'ajoutent, `emitRuleMarkdown` écrit le fichier canonique.
- **Rôles, suite (TK-103)** : le rôle porte `restrictions?` (`PM-… -> texte`), la permission
  `libelle?` ; `ressource` et `action` acceptent un nom métier (`agenda`, `modifier`), la règle 4
  ne vérifiant que `T-…` et `E-…` ; `emitRolesYaml` écrit le fichier canonique.
- **Parcours** (`design/flows/P-<slug>.yaml`, `parseFlowFile`, genre `flow`, TK-103) : `id`
  `P-slug`, `titre`, `acteur`, `depart { libelle, ecran? }`, `etapes`, `erreurs [{ etape, texte }]`,
  `fonctionnalites` ; `emitFlowYaml` l'écrit. Un `.json` hérité reste lu par l'indexeur du worker.
- **Cahier technique (TK-115)** : `tech/stack/<slug>.yaml` (genre `stack`, identifiant `ST-<slug>`),
  `api/endpoints/<zone.verbe>.yaml` sans clé `methode` (opération, `spec.operations` ; le format REST
  reste lu dans `spec.endpoints` et n'est jamais écrit), `nfr/NFR-nnn.yaml` et
  `tech/environments.yaml` (variables : nom et usage seuls). Émetteurs `emitStackYaml`,
  `emitOperationYaml`, `emitNfrYaml`, `emitEnvironmentsYaml`. Les sections
  `tech/cahier-technique/NN-<slug>.md` suivent le format des sections d'architecture.
- **Valeurs de secret (TK-115)** : `findSecretPaths` rend les pointeurs des textes fautifs, jamais la
  valeur ; l'API et le worker refusent avec `SECRET_REFUSAL_MESSAGE`.
- **Livrable Sécurité (TK-117)** : `security/threats/SEC-Txx.yaml` (`spec.threats`),
  `security/data.yaml`, `security/rights.yaml` (généré), `security/asvs.yaml` et
  `security/summary.md` (sept sections aux titres fixes, aucun identifiant technique). Émetteurs
  `emitThreatYaml`, `emitSecurityDataYaml`, `emitRightsYaml`, `emitAsvsYaml`,
  `emitSummaryMarkdown`. Les sections `security/dossier/NN-<slug>.md` suivent le même format de
  section ; les scénarios générés `quality/scenarios/abuse/*.feature` ne sont pas lus.
- **Règles de la Sécurité** (`src/security/`, pures) : matrice des droits et cas d'abus, scénarios
  Gherkin, blocages de la validation, niveau et couverture ASVS, résumé client, registre RGPD.
  Aucune durée de conservation codée.
- Aucun parseur ne lève : toute erreur devient une `Issue` `STRUCT_*`.

## Règles et codes d'issue

Le rapport est une liste d'`Issue` `{ rule, code, severity, path, pointer, entityId?, message }`,
triée par `path`, `pointer`, `code`, `message`. `ok` vaut `true` s'il n'y a aucune erreur ; les
avertissements (règle 7) ne le font pas échouer. Les 61 codes de `ISSUE_CODES` font partie du
contrat public.

| Règle                                                                                                                                                              | Gravité       | Codes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4 : tout lien pointe vers une entité existante                                                                                                                     | erreur        | `R4_UNKNOWN_FEATURE`, `R4_UNKNOWN_CRITERION`, `R4_UNKNOWN_TABLE`, `R4_UNKNOWN_FIELD`, `R4_UNKNOWN_ENDPOINT`, `R4_UNKNOWN_SCREEN`, `R4_MALFORMED_DATA_REF`, `R4_UNKNOWN_ROLE`, `R4_UNKNOWN_PERMISSION`, `R4_UNKNOWN_RULE`                                                                                                                                                                                                                                                                                                    |
| 5 : `specifiee` a un écran ou un endpoint, `implementee` un test par critère ; dès `specifiee`, chaque critère a ses étapes dans l'ordre Étant donné, Quand, Alors | erreur        | `R5_SPECIFIED_WITHOUT_SCREEN_OR_ENDPOINT`, `R5_IMPLEMENTED_CRITERION_WITHOUT_TEST`, `R5_IMPLEMENTED_WITHOUT_CRITERIA`, `R5_CRITERION_INCOMPLETE`                                                                                                                                                                                                                                                                                                                                                                            |
| 7 : aucune entité orpheline                                                                                                                                        | avertissement | `R7_ORPHAN_TABLE`, `R7_ORPHAN_ENDPOINT`, `R7_ORPHAN_SCREEN`, `R7_ORPHAN_TEST`, `R7_ORPHAN_ROLE`, `R7_ORPHAN_PERMISSION`, `R7_ORPHAN_RULE`                                                                                                                                                                                                                                                                                                                                                                                   |
| 4 (architecture, TK-111) : une référence de composant, de flux ou de décision pointe vers une entité existante                                                     | erreur        | `ARCH_UNKNOWN_TABLE`, `ARCH_UNKNOWN_FEATURE`, `ARCH_UNKNOWN_COMPONENT`, `ARCH_UNKNOWN_DECISION`, `ARCH_UNKNOWN_FLOW`, `ARCH_UNKNOWN_RULE`                                                                                                                                                                                                                                                                                                                                                                                   |
| avertissements d'architecture (`architectureChecks`, jamais bloquants, hors rapport)                                                                               | avertissement | `ARCH_TABLE_UNOWNED`, `ARCH_TABLE_MULTI_OWNER`, `ARCH_EXT_OWNS_TABLE`, `ARCH_FEATURE_UNSERVED`, `ARCH_FLOW_MISSING`, `ARCH_SYNC_CYCLE`                                                                                                                                                                                                                                                                                                                                                                                      |
| 4 (cahier technique, TK-115) : composant, décision, fonctionnalité ou règle cité par un choix, une opération ou une exigence                                       | erreur        | `TECH_UNKNOWN_COMPONENT`, `TECH_UNKNOWN_DECISION`, `TECH_UNKNOWN_FEATURE`, `TECH_UNKNOWN_RULE`                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 7 (cahier technique, TK-115) : exigence ou choix technique cité et pas encore enregistré                                                                           | avertissement | `TECH_UNKNOWN_NFR`, `TECH_UNKNOWN_STACK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 4 (Sécurité, TK-117) : fonctionnalité ou rôle cité par une menace, les droits ou une exigence ASVS                                                                 | erreur        | `SEC_UNKNOWN_FEATURE`, `SEC_UNKNOWN_ROLE`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 7 (Sécurité, TK-117) : autre référence inconnue, ou champ classé absent du modèle                                                                                  | avertissement | `SEC_UNKNOWN_FIELD`, `SEC_UNKNOWN_LINK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| structure                                                                                                                                                          | erreur        | `STRUCT_YAML_SYNTAX`, `STRUCT_DUPLICATE_KEY`, `STRUCT_YAML_FORBIDDEN_FEATURE`, `STRUCT_MULTIPLE_DOCUMENTS`, `STRUCT_FILE_TOO_LARGE`, `STRUCT_JSON_SYNTAX`, `STRUCT_FRONT_MATTER_MISSING`, `STRUCT_MARKDOWN_SYNTAX`, `STRUCT_SCHEMA_VIOLATION`, `STRUCT_UNSUPPORTED_SPEC_VERSION`, `STRUCT_ID_MISMATCH`, `STRUCT_DUPLICATE_ID`, `STRUCT_UNKNOWN_TABLE_FILE`, `STRUCT_UNKNOWN_FILE`, `STRUCT_MIGRATION_ALREADY_V2`, `STRUCT_MIGRATION_SOURCE_INVALID`, `STRUCT_MIGRATION_UNKNOWN_REFERENCE`, `STRUCT_MIGRATION_TARGET_EXISTS` |

Une référence de donnée vaut `T-table` ou `T-table.champ`. Une entité qui échoue au parsing est
exclue du snapshot (`ParsedSpec`) et signalée ; les règles 4, 5 et 7 s'exécutent sur le reste.
Le premier identifiant rencontré gagne, les doublons sont signalés (`STRUCT_DUPLICATE_ID`).

Liens du domaine (TK-53b). Règle 4, erreurs : un rôle cité par une feature ou un écran
(`R4_UNKNOWN_ROLE`, `/roles/<i>`), une règle citée par une feature (`R4_UNKNOWN_RULE`,
`/regles/<i>`), une permission citée par un rôle (`R4_UNKNOWN_PERMISSION`), la ressource ou les
endpoints d'une permission et les tables / endpoints d'une règle (`R4_UNKNOWN_TABLE` /
`R4_UNKNOWN_ENDPOINT`) doivent exister. Un lien non résolu est une erreur même quand
`domain/roles.yaml` est `roles: []` ou absent, ou invalide. Règle 7, avertissements : rôle cité
par aucune feature ni aucun écran (`R7_ORPHAN_ROLE`), permission détenue par aucun rôle
(`R7_ORPHAN_PERMISSION`), règle citée par aucune feature (`R7_ORPHAN_RULE`).

## Pureté

`src/` n'importe ni `node:*`, ni `fetch`, ni `process`, ni `Date`, ni `Math.random`, ni `console` :
un test de pureté le vérifie. Mêmes entrées, même rapport, quel que soit l'ordre des fichiers
(ordre interne : chemin sans extension, puis chemin complet, afin que `S-register` précède
`S-register-success`). Seul `scripts/generate-schemas.ts` touche au disque.

## Exemple

```ts
import { checkSpec, type SpecFile } from "@koklo/schema";

const files: SpecFile[] = [
  { path: "koklo.project.yaml", content: "projet: demo\norganisation: acme\nspec_version: 1\n" },
  { path: "data/tables/T-user.yaml", content: "id: T-user\nchamps: []\n" },
];

const report = checkSpec(files); // parse puis règles 4, 5 et 7
if (!report.ok) {
  for (const issue of report.issues) console.error(`${issue.code} ${issue.path}${issue.pointer}`);
}
// report.counts -> { error, warning } ; ici : R7_ORPHAN_TABLE (avertissement), ok === true
```

`parseSpecFiles(files)` ne rend que `{ spec, issues }` ; `validateSpec(spec)` n'applique que les
règles sur des entités déjà parsées ; `parseFeatureMarkdown(path, content)` lit une feature seule.

## Commandes

```bash
pnpm --filter @koklo/schema test              # vitest + couverture (seuils 80 % / 70 %)
pnpm --filter @koklo/schema schemas:generate  # régénère schemas/*.schema.json
pnpm --filter @koklo/schema build             # dist/
```

## Mise en page

```text
src/
  codes.ts, types.ts, issue.ts, pointer.ts, canonical.ts, validate.ts, json-schemas.ts, index.ts
  entities/   ids, feature, project, data (table, relations, endpoint), screen (+ scénario de test), domain (rôles, permissions, règles)
  parse/      kinds (chemin -> type), yaml / JSON durcis, feature-markdown, rule-markdown, roles-file,
              markdown-sections,
              zod-issues (erreurs Zod -> issues), files (parseSpecFiles)
  rules/      index (index de résolution), rule4 (+ rule4-links, rule4-domain), rule5, rule7 (+ rule7-domain)
scripts/generate-schemas.ts   schemas/  test/
```

### Critères structurés (`R5_CRITERION_INCOMPLETE`)

Dès `specifiee` (donc aussi `implementee` et `adoptee`), chaque critère doit contenir au moins une
étape `etant_donne`, une `quand` et une `alors`, dans cet ordre (répétitions permises). Une étape
`et` prend le rôle de l'étape précédente ; en tête, elle est une faute. Une seule issue par
critère (la première faute) : pointeur `/criteres/<i>/etapes/<j>` pour une étape mal placée,
`/criteres/<i>/etapes` pour un rôle manquant ou une liste vide. Les `brouillon` restent tolérés ;
le parseur Markdown et le schéma Zod n'ajoutent aucune contrainte. `splitFrontMatter`
(`src/parse/frontmatter.ts`) est partagé par les parseurs de feature (usage interne).

## Migration v1 vers v2 (TK-106)

`migrateSpecToV2(files)` (`src/migrate/`, pure, aucune E/S) rend `{ changes, issues }` : les écritures et suppressions
qui font passer une spec v1 au format v2 (tables `<slug>.yaml` avec relations rangées dans la table source,
endpoints `<zone>.<verbe>` et références réécrites, scénarios sous `quality/`, `design/rules.yaml`, sections `01-*`,
`spec_version: 2`). Tout ou rien : une issue (`STRUCT_MIGRATION_*`, erreur de `checkSpec`) vide `changes`. Le résultat
est vérifié par `checkSpec`. `MIGRATION_EXTRA_PATHS` liste les fichiers hors entités que l'appelant doit lire en plus.
