# Conventions de nommage

Le code, les fichiers et les identifiants sont en anglais ; les textes de l'interface et la documentation sont en
français. Chaque convention est vérifiée par un outil, pas par la relecture.

| Quoi | Convention | Exemple | Vérifié par |
| --- | --- | --- | --- |
| Dossiers et fichiers | kebab-case, y compris les composants | `ticket-card.tsx` exporte `TicketCard` | Biome `useFilenamingConvention` |
| Id de module, de connecteur, d'app | kebab-case, nom du métier | `acceptance`, `google-analytics` | schéma du manifeste |
| Opération | `module.verbeNom` | `tickets.move`, `idea.publish` | schéma du manifeste |
| Outil MCP | dérivé de l'opération | `tickets_move` | généré |
| Fichier d'opération | verbe-nom | `move-ticket.ts` | test du module |
| Événement | `module.nomAuPassé` | `functional.frozen`, `versions.signed` | schéma du manifeste |
| Droit | `module.read`, `module.write` ou `module.<action>` | `project.read`, `versions.sign` | schéma du manifeste |
| Table | `module_nom`, snake_case, pluriel | `tickets_sprints` | test de migration |
| Colonnes de cloisonnement | `organization_id` et `space_id` sur toute table de module (sauf donnée propre à l'organisation) | — | test de migration |
| Modèle d'espace | kebab-case, anglais | `product`, `client` | schéma du manifeste |
| Tâche de fond | `module.nom` | `tickets.compare-screen` | schéma du manifeste |
| Route d'écran | `/p/$projectId/<module>/…` | `/p/$projectId/tickets/sprints/2` | routeur |
| Clé de texte | `module.zone.sens` | `tickets.board.empty` | test : aucun texte en dur dans `ui/` |
| Branche git | `type/sujet` | `feat/idea-publish` | CI |
| Commit et titre de PR | Conventional Commits, portée = module ou dossier du cœur | `feat(tickets): déplacer un ticket (KO-912)` | commitlint, release-please |
| Ticket du suivi | `KO-nnn` (centaine = sprint) | `KO-203` | gabarit |
| Écran de référence | nom de la planche de maquette | `FinTicketsSprint` | test : la capture existe dans `docs/ecrans/` |

## Règles de code gardées

- Une fonction de 50 lignes au plus.
- TypeScript exécuté tel quel par Node dans les apps : pas de syntaxe qui demande une transformation
  (`erasableSyntaxOnly`), ni `enum`, ni propriétés de paramètre.
- Les noms disent le métier, pas la technique : `signVersion`, pas `updateVersionStatus`.
