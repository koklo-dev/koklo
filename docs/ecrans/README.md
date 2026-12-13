# Écrans de référence

Ce dossier contient une capture par planche de maquette, la référence que l'agent de code et la CI comparent à
l'écran construit. Les tickets citent les planches par leur nom (`FinIdee`, `FinTicketsSprint`…).

- Nom des fichiers : `<Planche>.<variante>.png`, variantes `clair`, `sombre`, `telephone`.
- `index.json` relie chaque planche à son module, à ses tickets et à l'état de démo qui la reproduit
  (`pnpm seed --etat …`).
- Les captures sont exportées des maquettes et ajoutées au sprint 0 (KO-014), puis tenues à jour quand une planche
  change.

Une capture qui change est une décision d'interface : la pull request qui la modifie le dit dans sa description.
