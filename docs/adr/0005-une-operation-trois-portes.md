# 0005 — Une opération, trois portes : l'écran, MCP et l'agent Koklo

- **Statut** : accepté le 2026-12-13 (décision de Jo)
- **S'appuie sur** : [0011](0011-llm-port-and-untrusted-data.md) (données non fiables dans les prompts)

## Contexte
Règle de Jo (12/12/2026) : tout ce que fait l'agent serveur de Koklo, un agent local branché par MCP (Claude Code,
Codex, Cursor) peut le faire aussi, dans les limites des droits de sa personne, et sans ouvrir Koklo. Tenue à la
main, cette parité se perd à la première route ajoutée trop vite.

## Décision
- Toute action de Koklo est une **opération** du Kit : un id `module.verbe`, une phrase qui la décrit, un droit, une
  entrée et une sortie (zod), un effet (`read`, `write`, `irreversible`) et une fonction `run` qui ne sait pas par
  quelle porte elle est appelée.
- La plateforme expose chaque opération par trois portes, générées depuis le même registre :
  1. **l'écran** : route oRPC typée (`/rpc/<module>/<opération>`), client typé généré ;
  2. **MCP** : outil `module_verbe` sur `/mcp` (HTTP en flux) et en local par `koklo mcp` (stdio) ;
  3. **l'agent Koklo** : outil de l'AI SDK donné à l'agent serveur.
- Les trois portes vérifient le même droit, pour la même personne. Un jeton d'agent porte les droits de sa personne,
  jamais plus. Une app de la communauté reçoit les droits acceptés à son installation, pris dans la même liste.
- Une opération `irreversible` (signer une version, signer un PV, mettre en production) demande une confirmation
  faite par une personne dans Koklo, quelle que soit la porte. Aucun agent ne fusionne une pull request.
- Chaque opération d'écriture laisse une entrée au journal avec la porte utilisée (« Léa, par son agent »).
- Un test de parité en CI vérifie que opérations, routes, outils MCP et outils de l'agent forment le même ensemble.

## Conséquences
- La parité MCP est garantie par construction et par un test, pas par la relecture.
- Le serveur MCP marche sans aucune fenêtre ouverte : on peut piloter un projet entier depuis un agent local.
- Les routes écrites à la main (`apps/api/src/router.ts`) disparaissent au profit du registre.
- L'agent Koklo n'a aucun pouvoir caché : ce qui lui manque manque aussi aux agents locaux, et inversement.
