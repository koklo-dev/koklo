# Règles d'interface

Ces règles viennent de la finition des maquettes. Elles valent pour toutes les apps, celles de Koklo comme celles de
la communauté. Les composants de `@koklo/ui` les appliquent déjà : en les utilisant, on les respecte.

## Ton et forme

- Simple, efficace, droit au but, à la manière d'Apple. Phrases courtes, en français, sans jargon.
- Mode clair contrasté : fond teinté, surfaces blanches en relief. Le mode sombre est fourni pour chaque écran.
- Une couleur par app. Le violet est réservé à Koklo, l'agent.

## Bureau et fenêtres

- Dock fixe ; barres du haut et de gauche flottantes ; en plein écran, elles se cachent dans les bords et reviennent
  à l'approche de la souris.
- Pas de cadenas : toute app s'ouvre. Avant son étape, elle dit à quoi elle servira et ce qu'il faut d'abord, avec
  un bouton vers l'app qui débloque.
- Le fil d'Ariane ne descend pas jusqu'à l'élément ouvert quand la barre de gauche le montre déjà.

## Listes

- Modèle des listes : la barre de gauche liste les groupes ; le premier écran est le tableau des groupes ; un clic
  ouvre le tableau des éléments du groupe ; puis la fiche.
- Recherche commune en haut à droite (« / »), résultats en tableau avec une colonne Groupe ; sans résultat,
  « Demander à Koklo » et « Effacer ».
- Pagination en bas de chaque tableau : 10 par page (25 ou 50 dans les tableaux denses), « 11–20 sur 24 » à gauche,
  7 numéros au plus, page courante en noir. Pas de défilement infini ; conversations et journal : « Plus ancien »
  par lots de 20.
- Colonne Version et filtre « Prévu pour » partout où des éléments sont versionnés ; badges Nouveau, Modifié,
  Retiré.

## Icônes

- Réservées à ce qui ne change pas : les apps, les entrées fixes (« Environnements »).
- Aucune icône pour ce qui est créé ou généré : groupes, fonctionnalités, pages d'idée, environnements un par un.

## Koklo, l'agent

- Koklo propose, la personne décide : chaque proposition se garde, se modifie ou s'écarte, avec « Pourquoi Koklo le
  propose ».
- « L'essentiel » par défaut, « Complet » à la demande. Koklo dit ce qu'il a laissé de côté et ce qu'il a besoin de
  savoir.

## Côté cliente

- La cliente ne voit ni numéro de version, ni sprint, ni jargon : « Dans cette version », « Prévu plus tard »,
  « Prochaine étape ».
- Une demande de la cliente part « à l'équipe », jamais à une personne nommée ; une réponse est signée par qui répond.
- Elle valide le Fonctionnel (par groupe) et les écrans ; le reste lui est résumé pour information.
