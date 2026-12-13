# Créer une app pour le catalogue

Une app Koklo est un petit projet web, avec un fichier qui dit ce qu'elle demande. Les mêmes règles pour tout le
monde, Koklo compris. Ce standard suit la planche `FinCatalogueCreer` ; il est construit au sprint 14.

## 1. Partir du modèle

```bash
npm create koklo-app@latest mon-app
```

Le modèle contient une app, un widget et les composants de Koklo, déjà aux bonnes couleurs.

## 2. Dire ce qu'elle demande, dans `koklo-app.json`

```json
{
  "name": "Analytics",
  "version": "1.2.0",
  "permissions": ["project.read", "environments.read"],
  "connections": ["google-analytics"],
  "entry": {
    "app": "src/App.tsx",
    "widget": "src/Widget.tsx"
  }
}
```

Les droits viennent d'une liste fixe, la même que pour les agents. L'accès aux outils externes passe par les
connexions de Koklo : l'app ne voit jamais les clés.

## 3. L'essayer sur votre bureau

```bash
npm run dev
```

Elle apparaît sur votre bureau, marquée « En essai ». Personne d'autre ne la voit.

## 4. La proposer au catalogue

L'équipe Koklo relit les droits demandés et le code avant de la publier. L'app tourne dans un cadre isolé et ne parle
à Koklo que par `@koklo/app-sdk`, qui n'appelle que les opérations autorisées.
