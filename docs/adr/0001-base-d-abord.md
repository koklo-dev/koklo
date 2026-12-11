# 0001 — La base fait foi pour l'édition, GitHub est une copie synchronisée

- **Statut** : accepté le 2026-12-11 (décision de Jo), remplace l'ADR 0024 de koklo-legacy-2
- **Analyse** : (private study, not published)

## Contexte
Dans l'ancien Koklo, la spec vivait dans des fichiers du dépôt GitHub et la base n'en gardait qu'un index. Chaque
enregistrement attendait GitHub (30 à 45 s mesurées, jusqu'à une minute). L'écriture différée de l'ADR 0024 retirait
l'attente du commit, mais gardait une file dans chaque clic, une réindexation complète de la spec par lot, une seule
écriture à la fois par projet et des écrans qui interrogent le serveur toutes les 2 s.

## Décision
- Les éléments de la spec sont des lignes (`spec_entities`), avec une version par élément. Toute modification passe
  par `writeEntity` : contrôle de version de l'élément seul, journal (`spec_changes`), `pg_notify`, en une transaction.
- Un worker (file pg-boss `project-sync`, politique `stately`, clé = projet) regroupe les modifications en attente et
  écrit UN commit, sans forcer la branche. Un commit en cours est noté avant l'appel (`inflight`) pour être reconnu
  après un arrêt brutal (trailer `Koklo-Changes`).
- Un push fait hors de Koklo est importé : seuls les fichiers dont le SHA de blob a changé sont lus ; fusion à trois
  voies par champ avec ce qui attend d'être commité ; un même champ changé des deux côtés crée un conflit à résoudre.
- Une panne passagère n'efface rien : nouvel essai de 5 s à 5 min. Une panne durable bloque la synchronisation, pas
  l'écriture.
- Les écrans reçoivent les événements par SSE (`GET /events`), rejouables par `Last-Event-ID`.

## Conséquences
- Écriture mesurée à 3 ms en médiane et 7 ms au 95e centile (200 écritures, Postgres local).
- Git n'est plus la source de vérité à chaque instant, mais garde l'historique complet et reste modifiable à la main.
- Tout nouveau genre d'élément s'ajoute par un codec ; les fichiers de la spec sont produits à partir des lignes.
