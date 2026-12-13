# 0004 — Un cœur, des modules, des connecteurs : le Kit de Koklo

- **Statut** : accepté le 2026-12-13 (décision de Jo)
- **S'appuie sur** : [0001](0001-base-d-abord.md) (la base fait foi), [0005](0005-une-operation-trois-portes.md)
  (une opération, trois portes)

## Contexte
Koklo doit accueillir de nouvelles apps, des widgets et des intégrations (Google Analytics, un CRM, la facturation),
écrits par l'équipe ou par des contributeurs, et pouvoir évoluer vers un outil de gestion d'entreprise. Le dépôt
était découpé en paquets techniques (`sync`, `schema`, `db`, `contract`…) : ajouter une app voulait dire toucher au
contrat, au routeur, au bureau et au schéma, dans quatre paquets.

## Décision
- Le dépôt se range en quatre familles :
  - `apps/` : exécutables minces (`api`, `worker`, `web`, `cli`) qui assemblent la liste des modules activés ;
  - `core/` : la plateforme (`kit`, `platform`, `db`, `sync`, `spec-format`, `agent`, `llm`, `ui`, `shell`,
    `config`), qui ne connaît aucune app ;
  - `modules/` : une app de Koklo = un module (`idea`, `functional`, `versions`, `tickets`…), y compris les nôtres ;
  - `connectors/` : les intégrations vers des services extérieurs (`github`, `google-analytics`, `mcp-remote`).
- `@koklo/kit` est la seule API publique pour écrire un module : `defineModule`, `defineOperation`, `defineApp`,
  `defineWidget`, `defineConnector`, `defineTable`, `defineJob`, `defineProposal`. Un module se décrit dans
  `koklo.module.ts` et range son code toujours de la même façon (`domain/`, `operations/`, `entities/`, `db/`,
  `jobs/`, `agent/`, `ui/app`, `ui/widgets`, `ui/client`, `messages/`).
- Frontières vérifiées en CI (`turbo boundaries`) : un module n'importe que `@koklo/kit`, `@koklo/ui` et
  `@koklo/shell` ; il parle aux autres modules par leurs opérations (`ctx.call`) et leurs événements (`ctx.on`) ;
  le cœur n'importe jamais un module ; un connecteur n'importe que `@koklo/kit`.
- Deux sortes de données : les **éléments de spec** (`entities`), versionnés, relus, signés et synchronisés avec git
  par un codec (ADR 0001) ; les **données métier** (`tables`), tables ordinaires du module, préfixées par son id,
  toujours rattachées à une organisation et à un espace, journalisées, sans passage par git. C'est ce qui permet un CRM ou de la
  facturation sans détourner la spec.
- Un connecteur déclare son authentification (OAuth 2, clé), ses opérations, ses webhooks et ses limites. Le cœur
  gère pour tous le coffre chiffré par organisation, le parcours OAuth, les nouveaux essais et les limites d'appels.
  Un serveur MCP distant (Gmail, Drive) se branche par le connecteur générique `mcp-remote`.
- Les apps de la communauté suivent le standard de la maquette « Créer une app » : un projet web à part
  (`npm create koklo-app`), un manifeste `koklo-app.json` (nom, version, droits, connexions, entrées app et widget),
  exécuté dans un cadre isolé (iframe) par `@koklo/app-sdk`, qui n'appelle que les opérations autorisées, avec la
  même liste de droits que les agents. L'app ne voit jamais les clés des services : elle passe par les connexions de
  Koklo. Publication au catalogue après relecture par l'équipe Koklo.
- Les modules s'activent par espace (Catalogue, voir [0006](0006-espaces-et-equipes.md)). Un module désactivé
  disparaît du bureau, de MCP et de l'agent pour cet espace.

## Conséquences
- Ajouter une app ne touche plus au cœur. Si le Kit suffit pour construire Tickets, il suffit pour un CRM.
- Les paquets actuels sont déplacés sans réécriture ; `packages/domain` et `packages/rules`, repris de l'ancien
  Koklo, sont vidés module par module puis supprimés.
- Le cadre isolé des apps de la communauté coûte un SDK de messages entre fenêtres, mais permet d'ouvrir un catalogue
  sur l'offre hébergée sans exécuter de code inconnu dans le serveur.
- Les conventions de nommage sont fixées dans [`docs/guides/nommage.md`](../guides/nommage.md).
