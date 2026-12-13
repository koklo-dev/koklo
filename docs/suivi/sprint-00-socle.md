# Sprint 0 · Socle extensible

**Durée** : deux semaines · **Version** : v0.1.0 · **But** : poser le Kit, les trois portes, les espaces et le bureau, pour que
chaque app suivante ne soit plus qu'un module.

À la fin du sprint, un module d'exemple créé par `pnpm koklo new module` apparaît sur le bureau, son opération est
appelable à l'écran, par MCP et par l'agent, et son écran est comparé à une planche par la CI.

| Ticket | Titre | Taille |
| --- | --- | --- |
| KO-001 | Réorganiser le dépôt en cœur, modules et connecteurs | L |
| KO-002 | Écrire le Kit : modules, opérations, widgets, connecteurs | L |
| KO-003 | Monter les opérations en routes oRPC, avec droits et organisation | L |
| KO-004 | Ouvrir le serveur MCP sur les mêmes opérations | L |
| KO-005 | Donner les opérations à l'agent Koklo et tester la parité | M |
| KO-006 | Poser organisation, espaces, équipes et droits par portée | L |
| KO-007 | Émettre des événements et tenir le journal d'activité | M |
| KO-008 | Donner aux modules leurs tables et leurs migrations | M |
| KO-009 | Construire `@koklo/ui` : jetons et composants de base | L |
| KO-010 | Construire le bureau : pages, dock, barres flottantes, fenêtres | L |
| KO-011 | Ajouter recherche, notifications, bannière, clic droit et actions rapides | M |
| KO-012 | Ouvrir toute app, même avant son étape | S |
| KO-013 | Passer tous les textes par un catalogue de messages | M |
| KO-014 | Comparer chaque écran à sa planche dans la CI | L |
| KO-015 | Créer un module en une commande | M |
| KO-016 | Lancer Koklo avec les données de démo et une IA simulée | M |
| KO-017 | Mesurer les opérations et les files d'attente | S |
| KO-018 | Appliquer les conventions de nommage par l'outillage | S |
| KO-019 | Porter l'existant (Fonctionnel minimal, conflits, réglages) sur le Kit | M |

---

### KO-001 · Réorganiser le dépôt en cœur, modules et connecteurs

**Module** dépôt · **Taille** L · **État** À faire · **Dépend de** —

**Écrans** : aucun.

**Pourquoi** : un contributeur doit trouver chaque chose au même endroit et ne jamais toucher au cœur pour ajouter
une app.

**À construire**
- Créer `core/`, `modules/`, `connectors/`, `templates/`, `e2e/` et les déclarer dans `pnpm-workspace.yaml`.
- Déplacer sans réécrire : `packages/sync` → `core/sync`, `packages/schema` → `core/spec-format`, `packages/db` →
  `core/db`, `packages/contract` → `core/platform` (contrat du cœur), `packages/llm` → `core/llm`,
  `packages/config` → `core/config`, `packages/github` → `connectors/github`.
- Garder `packages/domain` et `packages/rules` le temps de les vider : chaque règle rejoindra le module qui
  l'utilise, le reste sera supprimé (suivi dans les tickets des modules).
- Réécrire les `boundaries` de `turbo.json` : un module n'importe que `@koklo/kit`, `@koklo/ui`, `@koklo/shell` ;
  un connecteur que `@koklo/kit` ; le cœur n'importe jamais un module.

**Critères d'acceptation**
- Soit le dépôt réorganisé, quand on lance `pnpm build && pnpm typecheck && pnpm lint && pnpm test`, alors tout passe
  comme avant le déplacement.
- Soit un module qui importe `@koklo/db`, quand la CI tourne, alors `turbo boundaries` échoue en nommant l'import.
- Soit `git log --follow` sur un fichier déplacé, alors son historique est conservé.

**Hors périmètre** : le contenu du Kit (KO-002).

---

### KO-002 · Écrire le Kit : modules, opérations, widgets, connecteurs

**Module** `core/kit` · **Taille** L · **État** À faire · **Dépend de** KO-001

**Écrans** : aucun.

**Pourquoi** : le Kit est la seule API publique pour étendre Koklo ; s'il suffit pour nos apps, il suffira pour
celles des autres.

**À construire**
- `defineModule({ id, name, color, spaces, permissions, apps, widgets, operations, entities, tables, jobs, events, requires })`,
  `spaces` listant les modèles d'espace pour lesquels le module est fait (`["product"]`, `["client"]`…).
- `defineOperation({ id, summary, permission, input, output, effect, run })`, `effect` valant `read`, `write` ou
  `irreversible`.
- `defineApp` (fenêtre : routes, barre de gauche, vue cliente facultative), `defineWidget` (tailles petit, moyen,
  grand ; état vide ; droits), `defineConnector` (authentification, opérations, webhooks, limites), `defineJob`.
- Un contexte unique passé à `run` : `actor`, `organizationId`, `spaceId`, `projectId`, `db` filtré, `call`, `emit`, `jobs`,
  `storage`, `vault`, `mail`, `log`.
- Validation de chaque manifeste au démarrage (zod), avec des erreurs lisibles : id en kebab-case, opérations
  préfixées par l'id du module, droits connus, `requires` présents.

**Critères d'acceptation**
- Soit un manifeste dont une opération s'appelle `foo.bar` dans le module `tickets`, quand l'API démarre, alors elle
  refuse avec « L'opération foo.bar doit commencer par tickets. ».
- Soit un module qui déclare `requires: ["versions"]` alors que `versions` est désactivé, quand l'API démarre, alors
  elle refuse en nommant le module manquant.
- Soit le paquet `@koklo/kit`, alors il ne dépend ni de Hono, ni de Drizzle, ni de React dans son point d'entrée
  serveur (test de pureté).

**Hors périmètre** : le montage en routes (KO-003), MCP (KO-004).

---

### KO-003 · Monter les opérations en routes oRPC, avec droits et organisation

**Module** `core/platform`, `apps/api` · **Taille** L · **État** À faire · **Dépend de** KO-002, KO-006

**Écrans** : aucun.

**Pourquoi** : l'écran appelle des routes typées sans que personne n'écrive de routeur à la main.

**À construire**
- Un registre qui lit les modules activés et produit le contrat et le routeur oRPC (`/rpc/<module>/<opération>`).
- Avant chaque appel : session, organisation active, vérification du droit de l'opération, accès au projet.
- Les erreurs du Kit (`NotFound`, `Forbidden`, `Conflict`, `Invalid`) deviennent des erreurs oRPC avec un message en
  français.
- Le client typé pour l'écran est généré depuis le registre (`@koklo/platform/client`).
- Les routes actuelles (`me`, `projects`, `spec`, `sync`, `conflicts`, `settings`, `github`) restent servies le temps
  de leur portage (KO-019).

**Critères d'acceptation**
- Soit l'opération `example.hello` d'un module activé, quand l'écran l'appelle, alors il reçoit une réponse typée.
- Soit une personne sans le droit demandé, quand elle appelle l'opération, alors elle reçoit `FORBIDDEN` et rien n'est
  écrit.
- Soit deux organisations, quand une personne de la première demande un projet de la seconde, alors elle reçoit
  `NOT_FOUND`.

**Hors périmètre** : MCP (KO-004), outils de l'agent (KO-005).

---

### KO-004 · Ouvrir le serveur MCP sur les mêmes opérations

**Module** `core/platform`, `apps/api`, `apps/cli` · **Taille** L · **État** À faire · **Dépend de** KO-003

**Écrans** : aucun ici ; l'écran « Brancher un agent » vient au sprint 9 (`FinAgentsBrancher`).

**Pourquoi** : un agent local doit pouvoir faire tout ce que fait l'agent Koklo, sans ouvrir Koklo.

**À construire**
- Un point d'entrée `/mcp` (HTTP en flux, SDK officiel `@modelcontextprotocol/sdk`) qui expose chaque opération
  comme un outil (`tickets.move` → `tickets_move`), avec son `summary` et le schéma JSON de son entrée.
- Authentification par jeton personnel lié à une personne et à une organisation (table `core_agent_tokens`, jeton
  haché, dernier usage, révocation). Le jeton porte les droits de sa personne, jamais plus, et peut être restreint à un espace.
- Une opération `irreversible` renvoie d'abord une demande de confirmation que la personne valide dans Koklo ;
  l'agent ne peut pas la valider lui-même.
- `apps/cli` : commande `koklo mcp` qui sert les mêmes outils en stdio pour un agent local, en relayant vers l'API.

**Critères d'acceptation**
- Soit un jeton de Léa (Designer), quand son agent liste les outils, alors il voit les mêmes outils que les autres,
  et `versions_sign` répond « Ce droit appartient au propriétaire et aux admins. ».
- Soit `idea_publish` appelé par MCP, alors le journal note l'action avec la personne et la mention « par son agent ».
- Soit un jeton révoqué, quand l'agent appelle un outil, alors il reçoit une erreur d'authentification.

**Hors périmètre** : l'app Agents (sprint 9).

---

### KO-005 · Donner les opérations à l'agent Koklo et tester la parité

**Module** `core/agent`, `core/platform` · **Taille** M · **État** À faire · **Dépend de** KO-004

**Écrans** : aucun.

**Pourquoi** : la parité MCP doit être garantie par un test, pas par la vigilance.

**À construire**
- Générer les outils de l'agent (AI SDK `tool()`) depuis le registre, avec les droits de la personne qui parle à
  Koklo.
- Un test de parité dans la CI : l'ensemble des opérations, des routes oRPC, des outils MCP et des outils de l'agent
  doit être identique. Le test nomme ce qui manque.
- Interdire, par un test d'architecture, qu'un module donne à l'agent un outil qui n'est pas une opération.

**Critères d'acceptation**
- Soit une route ajoutée à la main dans `apps/api` sans opération, quand la CI tourne, alors le test de parité échoue
  en nommant la route.
- Soit une opération `irreversible` appelée par l'agent Koklo, alors la conversation affiche une carte de
  confirmation et rien n'est fait avant l'accord.

---

### KO-006 · Poser organisation, espaces, équipes et droits par portée

**Module** `core/platform` · **Taille** L · **État** À faire · **Dépend de** KO-002

**Écrans** : `FinEquipeRoles` (référence des rôles), `FinAgentsDroits` (même liste pour les agents et les apps).
Le sélecteur et la gestion des espaces n'ont pas encore de planche : rien n'est affiché dans ce ticket.

**Pourquoi** : cloisonner dès le socle (ADR 0006) pour que Koklo puisse accueillir demain d'autres métiers
(commercial, finance) sans reprendre le modèle ; une seule liste de droits pour les personnes, leurs agents et les
apps du catalogue.

**À construire**
- Tables `core_spaces` (organisation, modèle, nom, responsable), `core_teams` (espace, nom), `core_team_members`,
  `core_role_grants` (personne, portée `organization` | `space` | `project`, id de la portée, rôle),
  `core_space_modules` (modules actifs par espace), `core_shares` (ressource d'un espace partagée avec un autre,
  avec la vue autorisée).
- `defineSpaceTemplate({ id, name, roles, defaultModules })` dans le Kit ; modèles livrés : `product` (Produit) et
  `client` (Client).
- Droits nommés `module.read`, `module.write` ou `module.<action>` (`project.read`, `idea.publish`,
  `versions.sign`), déclarés par chaque module.
- Rôles : Propriétaire et Admin sur l'organisation ; Développeur et Designer dans un espace Produit ; Client (valide)
  et Suivi (lit) dans un espace Client.
- `can(actor, permission, resource)` : union des rôles sur les portées qui contiennent la ressource, limitée aux
  modules actifs dans l'espace ; utilisé par les trois portes.
- À la création d'une organisation, son espace Produit est créé et le créateur en est responsable.
- Migration des rôles actuels (`owner`, `admin`, `dev`, `designer`, `client`, `business` → Suivi).

**Critères d'acceptation**
- Soit un module qui déclare `tickets.write`, quand on liste les droits du rôle Développeur, alors il y figure.
- Soit une personne Suivi de l'espace Client de Salon Lumière, quand elle appelle une opération d'écriture, alors
  elle reçoit `FORBIDDEN`.
- Soit un projet partagé avec l'espace Client de Salon Lumière, quand Marie liste les projets, alors elle ne voit que
  celui-là, et aucune donnée de l'espace Produit qui n'est pas partagée.
- Soit un module désactivé dans un espace, alors ses opérations y sont refusées, même au Propriétaire.

---

### KO-007 · Émettre des événements et tenir le journal d'activité

**Module** `core/platform` · **Taille** M · **État** À faire · **Dépend de** KO-002

**Écrans** : `FinJournal` (forme des entrées, au sprint 11).

**Pourquoi** : les modules se parlent sans s'importer, et chaque action laisse une trace lisible.

**À construire**
- `ctx.emit("idea.published", payload)` écrit l'événement dans la même transaction que l'action (table
  `core_events`), puis `pg_notify` ; `ctx.on` abonne un module, exécuté par le worker (pg-boss) avec nouvel essai.
- Journal d'activité : chaque opération d'écriture produit une entrée (qui, par quelle porte, quoi, quand, version
  concernée), avec un texte lisible fourni par le module.
- Le flux SSE `/events` existant relaie aussi ces événements aux écrans.

**Critères d'acceptation**
- Soit une opération qui échoue après `emit`, alors aucun événement n'est publié (transaction annulée).
- Soit un abonné qui plante, alors l'événement est rejoué jusqu'à 5 fois puis marqué en échec, sans bloquer les
  autres abonnés.

---

### KO-008 · Donner aux modules leurs tables et leurs migrations

**Module** `core/kit`, `core/db` · **Taille** M · **État** À faire · **Dépend de** KO-002

**Écrans** : aucun.

**Pourquoi** : un module apporte ses données sans toucher au schéma du cœur, et aucune donnée ne fuit d'une
organisation ou d'un espace à l'autre.

**À construire**
- `defineTable("tickets_sprints", …)` : ajoute `id`, `organization_id`, `space_id`, `created_at`, `updated_at`
  (`space_id` omis seulement pour une donnée propre à l'organisation, déclarée comme telle) ; refuse un nom qui ne
  commence pas par l'id du module.
- Migrations par module (`modules/<id>/src/db/migrations`), appliquées dans l'ordre des dépendances par
  `pnpm db:migrate`.
- `ctx.db` filtre automatiquement par organisation et par les espaces accessibles à la personne ; une requête sans ce filtre demande un appel explicite
  `ctx.db.unscoped()` relu en revue.

**Critères d'acceptation**
- Soit une table de module sans `organization_id` ou sans `space_id` (et non déclarée propre à l'organisation), quand les tests tournent, alors le test de migration échoue.
- Soit deux organisations avec chacune des sprints, quand l'une liste ses sprints, alors elle ne voit que les siens.
- Soit deux espaces d'une même organisation, quand une personne d'un seul espace lit une table de module, alors
  elle ne voit que les lignes de son espace et celles qui lui sont partagées.

---

### KO-009 · Construire `@koklo/ui` : jetons et composants de base

**Module** `core/ui` · **Taille** L · **État** À faire · **Dépend de** KO-001

**Écrans** : `FinRegles` (règles, glossaire, pagination), planche statique `FinComposants`, `FinPagination`,
`FinFiche`.

**Pourquoi** : toutes les apps, y compris celles de la communauté, doivent avoir la même finition sans la refaire.

**À construire**
- Jetons clair et sombre (fond teinté, surfaces blanches en relief, textes, bordures, violet réservé à Koklo, une
  couleur par app), typographie Instrument Sans, rayons, ombres, espacements.
- Composants : `Button`, `IconButton`, `Table` (en-têtes, ligne cliquable, colonne Version), `Pagination` (10 par
  page, « 11–20 sur 24 », 7 numéros au plus, page courante en noir), `SearchField` (raccourci « / », état sans
  résultat avec « Demander à Koklo » et « Effacer »), `EmptyState`, `ErrorState`, `Skeleton`, `ProposalCard`
  (Écarter / Modifier / Accepter, « Pourquoi Koklo le propose »), `ConfirmDialog`, `Tabs` (Fiche / YAML), `Menu`,
  `Segmented`, `Badge` (Nouveau, Modifié, Retiré).
- Règles intégrées aux composants : pas d'icône sur un élément créé par l'utilisateur, pas de défilement infini.
- Une page de démonstration en développement (`/dev/ui`) qui montre chaque composant en clair et en sombre.

**Critères d'acceptation**
- Soit la page `/dev/ui`, quand le banc de comparaison tourne, alors chaque composant correspond à `FinComposants` à
  4 px près.
- Soit un tableau de 24 lignes, alors la pagination affiche « 1–10 sur 24 » et trois pages.
- Soit le mode sombre, alors aucun texte n'a un contraste inférieur à 4,5:1 (test axe).

---

### KO-010 · Construire le bureau : pages, dock, barres flottantes, fenêtres

**Module** `core/shell` · **Taille** L · **État** À faire · **Dépend de** KO-009

**Écrans** : `FinBarres`, `FinPleinEcran`, `FinPleinEcranDock`, `FinPleinEcranKoklo`, `FinBureauCadrage`,
`FinBureauPage2`, `FinBureauSombre`.

**Pourquoi** : le bureau est la colonne vertébrale de Koklo ; chaque module s'y branche sans rien recoder.

**À construire**
- Bureau en pages avec points au-dessus du dock (page 1 : apps du parcours ; page 2 : autres apps et catalogue) ;
  grille d'apps et emplacements de widgets fournis par les modules.
- Dock fixe (Koklo, Bureau | apps du parcours | Réglages) ; barres du haut et de gauche flottantes ; fil d'Ariane
  projet → organisation.
- Fenêtres : ouvrir, déplacer, redimensionner, plein écran, pastilles vert / jaune / rouge, nom de l'app dans
  l'en-tête en plein écran ; fenêtres ouvertes dans l'URL (déjà le cas), positions mémorisées par personne.
- En plein écran, dock et barres se cachent dans les bords et reviennent quand la souris s'approche (pas tant qu'un
  panneau est ouvert).

**Critères d'acceptation**
- Soit un module qui déclare une app, quand on l'active, alors sa tuile apparaît sur la bonne page sans toucher au
  shell.
- Soit une fenêtre en plein écran, quand la souris s'approche du bord bas à moins de 8 px, alors le dock réapparaît.
- Soit un rechargement de la page, alors les fenêtres ouvertes et leurs positions sont rétablies.

---

### KO-011 · Ajouter recherche, notifications, bannière, clic droit et actions rapides

**Module** `core/shell` · **Taille** M · **État** À faire · **Dépend de** KO-010

**Écrans** : `FinRecherche`, `FinNotifications`, `FinToast`, `FinMenuBureau`, `FinActionsRapides`,
`FinActionsRapidesMarie`.

**À construire**
- Recherche ⌘K : chaque module fournit une source de résultats (opération `search` facultative), résultats groupés.
- Cloche et panneau de notifications (table `core_notifications`, lues / non lues), bannière éphémère.
- Clic droit sur le bureau (« Changer le fond d'écran » ouvre Réglages › Apparence quand il existera).
- Panneau de l'avatar en 4 blocs : identité ; Ne pas déranger et Apparence clair / sombre ; Organisation (équipe
  seulement) ; Réglages ⌘, / Mes agents / Se déconnecter. Pour une cliente : Mon compte, Se déconnecter.

**Critères d'acceptation**
- Soit Ne pas déranger activé, alors une pastille lune s'affiche sur l'avatar et aucune bannière n'apparaît.
- Soit une cliente, quand elle ouvre l'avatar, alors elle ne voit ni Organisation ni Mes agents.

---

### KO-012 · Ouvrir toute app, même avant son étape

**Module** `core/shell` · **Taille** S · **État** À faire · **Dépend de** KO-010

**Écrans** : `FinIdeeAppAVenir`.

**Pourquoi** : pas de cadenas ; on laisse se promener, et l'app dit ce qu'il faut avant.

**À construire**
- Un module peut déclarer `availableWhen` ; tant que la condition n'est pas remplie, sa fenêtre s'ouvre sur un écran
  commun qui dit à quoi l'app servira, ce qu'il faut d'abord (« Il faudra d'abord cadrer l'idée ») et un bouton vers
  l'app qui débloque.

**Critères d'acceptation**
- Soit un projet sans idée publiée, quand on ouvre Tickets, alors l'écran « à venir » s'affiche avec un bouton vers
  Idée, et aucune icône de cadenas n'existe nulle part.

---

### KO-013 · Passer tous les textes par un catalogue de messages

**Module** `core/kit`, `core/ui` · **Taille** M · **État** À faire · **Dépend de** KO-002

**À construire**
- Catalogue par module (`src/messages/fr.json`) compilé et typé (Paraglide JS), clés `module.zone.sens`.
- Test : aucun texte français en dur dans un dossier `ui/` (analyse des littéraux JSX).
- Le français est la seule langue livrée ; la structure permet d'ajouter `en.json` sans toucher au code.

**Critères d'acceptation**
- Soit un `<p>Bonjour</p>` dans `modules/idea/src/ui`, quand la CI tourne, alors le test échoue en nommant le fichier
  et la ligne.

---

### KO-014 · Comparer chaque écran à sa planche dans la CI

**Module** `e2e/` · **Taille** L · **État** À faire · **Dépend de** KO-010, KO-016

**Écrans** : toutes les planches `Fin*` utilisées par les tickets.

**Pourquoi** : « fini » veut dire « conforme à la maquette », pas « ça marche ».

**À construire**
- Export des captures de référence de chaque planche (clair, sombre, ordinateur 1440 px, téléphone 390 px) dans
  `docs/ecrans/<Planche>.<variante>.png`, avec un fichier `docs/ecrans/index.json` (planche → module, ticket, état
  de démo). Les captures sont versionnées dans le dépôt (décision de Jo du 13/12/2026).
- Tests Playwright qui ouvrent chaque écran dans l'état de démo de la planche, capturent et comparent (pixelmatch) ;
  rapport des écarts avec les deux images côte à côte et superposées, comme l'écran `FinTicketsComparer`.
- Une commande locale `pnpm e2e:ecrans <Planche>` pour l'agent de code.

**Critères d'acceptation**
- Soit un bouton décalé de 6 px par rapport à sa planche, quand la CI tourne, alors le rapport signale l'écart et
  le contrôle échoue.
- Soit un ticket qui cite une planche absente de `docs/ecrans/index.json`, alors le test de cohérence échoue.

---

### KO-015 · Créer un module en une commande

**Module** `templates/`, `apps/cli` · **Taille** M · **État** À faire · **Dépend de** KO-002, KO-013

**À construire**
- `pnpm koklo new module <id>` crée un module complet depuis `templates/module` : manifeste, une opération, une
  fenêtre avec barre de gauche, un widget, catalogue de messages, tests (domaine, opération, parité), README.
- Le module créé apparaît sur le bureau en développement sans autre étape.

**Critères d'acceptation**
- Soit `pnpm koklo new module notes`, quand on lance `pnpm test`, alors les tests du nouveau module passent.
- Soit un id invalide (`Notes`), alors la commande refuse avec la règle de nommage.

---

### KO-016 · Lancer Koklo avec les données de démo et une IA simulée

**Module** `core/db`, `core/llm` · **Taille** M · **État** À faire · **Dépend de** KO-008

**Pourquoi** : contribuer sans compte GitHub ni clé d'IA, et reproduire exactement les états des planches.

**À construire**
- `pnpm seed` : organisation Atelier Lumière (Awa Diallo propriétaire, Moussa Keita, Karim Haddad, Léa Martin),
  cliente Marie Lefèvre, projet de salon de coiffure ; chaque module fournit sa graine.
- États nommés (`pnpm seed --etat idee-publiee`) qui reproduisent ceux des planches, utilisés par KO-014.
- Fournisseur d'IA simulé (réponses enregistrées) activé par `KOKLO_LLM=fake`, repris de `@koklo/domain/testing`.

**Critères d'acceptation**
- Soit un clone neuf, quand on suit le README (`docker compose up -d`, `pnpm install`, `pnpm seed`, `pnpm dev`),
  alors le bureau d'Awa s'ouvre sans aucun compte extérieur.

---

### KO-017 · Mesurer les opérations et les files d'attente

**Module** `core/platform`, `apps/worker` · **Taille** S · **État** À faire · **Dépend de** KO-003

**À construire**
- Journaux structurés (pino) et traces OpenTelemetry : une trace par opération (porte, module, durée, résultat), par
  tâche pg-boss et par appel d'IA (jetons, coût).
- Export désactivé par défaut, activable par variable d'environnement.

**Critères d'acceptation**
- Soit `OTEL_EXPORTER_OTLP_ENDPOINT` défini, quand une opération est appelée par MCP, alors une trace porte
  `koklo.door=mcp` et l'id de l'opération.

---

### KO-018 · Appliquer les conventions de nommage par l'outillage

**Module** dépôt · **Taille** S · **État** À faire · **Dépend de** KO-001

**À construire**
- Renommer les fichiers React en kebab-case (`Desktop.tsx` → `desktop.tsx`).
- Biome `useFilenamingConvention` (kebab-case), commitlint (Conventional Commits, portée = module ou dossier du
  cœur), vérification des noms de branches en CI.
- Guide [`docs/guides/nommage.md`](../guides/nommage.md) relié depuis `CONTRIBUTING.md`.

**Critères d'acceptation**
- Soit un fichier `TicketCard.tsx`, quand Biome tourne, alors il échoue.

---

### KO-019 · Porter l'existant (Fonctionnel minimal, conflits, réglages) sur le Kit

**Module** `modules/functional`, `modules/settings`, `core/shell` · **Taille** M · **État** À faire ·
**Dépend de** KO-003, KO-010

**Pourquoi** : ne garder qu'une façon de faire ; les routes écrites à la main disparaissent.

**À construire**
- Les routes `spec.*`, `sync.*`, `conflicts.*`, `settings.llm.*`, `github.*`, `projects.*`, `me` deviennent des
  opérations du cœur ou de modules provisoires (`functional`, `settings`, `project-info`).
- L'indicateur de synchronisation et la résolution des conflits passent dans le shell.
- Suppression de l'ancien `router.ts` écrit à la main une fois le test de parité vert.

**Critères d'acceptation**
- Soit les tests d'intégration actuels de l'API, alors ils passent sur les nouvelles opérations.
- Soit le fichier `apps/api/src/router.ts`, alors il n'existe plus.
