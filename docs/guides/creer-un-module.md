# Créer un module

Un module est une app de Koklo écrite dans ce dépôt : elle peut avoir ses tables, ses opérations, ses tâches de
fond et ses genres d'éléments de spec. Pour une app écrite dans votre propre dépôt, voir
[Créer une app](creer-une-app.md). Les décisions derrière ce guide : [ADR 0004](../adr/0004-modules-et-kit.md) et
[ADR 0005](../adr/0005-une-operation-trois-portes.md).

> La commande et le Kit arrivent au sprint 0 (KO-002, KO-015). Ce guide décrit le résultat attendu.

## 1. Partir du gabarit

```bash
pnpm koklo new module notes
```

```text
modules/notes/
├─ koklo.module.ts        manifeste : id, nom, couleur, droits, apps, widgets, opérations, événements
├─ src/
│  ├─ domain/             règles pures, sans base ni réseau
│  ├─ operations/         une opération par fichier : add-note.ts
│  ├─ entities/           genres d'éléments de spec (si le module en a)
│  ├─ db/                 tables notes_* et migrations
│  ├─ jobs/               tâches de fond
│  ├─ agent/              consignes de Koklo pour ce module
│  ├─ ui/app/             la fenêtre
│  ├─ ui/widgets/         les widgets du bureau
│  ├─ ui/client/          la vue de la cliente, s'il y en a une
│  └─ messages/fr.json    les textes
├─ test/
└─ README.md
```

## 2. Écrire une opération

```ts
export const addNote = defineOperation({
  id: "notes.add",
  summary: "Ajoute une note au projet.",
  permission: "notes.write",
  input: z.object({ projectId: ProjectId, text: z.string().min(1).max(2000) }),
  output: Note,
  effect: "write",
  async run({ input, ctx }) {
    const note = await ctx.db.insert(notes).values({ projectId: input.projectId, text: input.text }).returning();
    await ctx.emit("notes.added", { noteId: note.id });
    return note;
  },
});
```

L'opération est aussitôt disponible à l'écran, par MCP (`notes_add`) et pour Koklo. Le test de parité le vérifie.

## 3. Construire la fenêtre

- Utiliser les composants de `@koklo/ui` (tableau, pagination, recherche, états vides) et suivre les
  [règles d'interface](regles-ux.md).
- Lire et écrire uniquement par les opérations, jamais par un appel direct au serveur.
- Tous les textes dans `messages/fr.json`.

## 4. Vérifier

```bash
pnpm build && pnpm typecheck && pnpm lint && pnpm test
pnpm e2e:ecrans FinNotes        # si l'écran a une planche de référence
```

Puis ouvrir une pull request qui cite son ticket (voir [`CONTRIBUTING.md`](../../CONTRIBUTING.md)).
