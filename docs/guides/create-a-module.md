# Create a module

A module is a Koklo app written in this repository: it can have its own tables, operations, background jobs and
spec entity kinds. For an app written in your own repository, see [Create an app](create-an-app.md). The decisions
behind this guide: [ADR 0004](../adr/0004-modules-and-kit.md) and
[ADR 0005](../adr/0005-one-operation-three-doors.md).

> The command and the Kit arrive in sprint 0 (KO-002, KO-015). This guide describes the expected result.

## 1. Start from the template

```bash
pnpm koklo new module notes
```

```text
modules/notes/
├─ koklo.module.ts        manifest: id, name, color, permissions, apps, widgets, operations, events
├─ src/
│  ├─ domain/             pure rules, no database or network
│  ├─ operations/         one operation per file: add-note.ts
│  ├─ entities/           spec entity kinds (if the module has any)
│  ├─ db/                 notes_* tables and migrations
│  ├─ jobs/               background jobs
│  ├─ agent/              Koklo's instructions for this module (in English)
│  ├─ ui/app/             the window
│  ├─ ui/widgets/         desktop widgets
│  ├─ ui/client/          the client's view, if there is one
│  └─ messages/           fr.json (reference) and en.json
├─ test/
└─ README.md
```

## 2. Write an operation

```ts
export const addNote = defineOperation({
  id: "notes.add",
  summary: "Adds a note to the project.",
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

The operation is immediately available on screen, over MCP (`notes_add`) and to Koklo. The parity test checks it.

## 3. Build the window

- Use the components from `@koklo/ui` (table, pagination, search, empty states) and follow the
  [interface rules](ux-rules.md).
- Read and write only through operations, never through a direct server call.
- Every text goes in `messages/fr.json` and `messages/en.json`; the key-parity test fails if one is missing.

## 4. Check

```bash
pnpm build && pnpm typecheck && pnpm lint && pnpm test
pnpm e2e:screens FinNotes        # if the screen has a reference board
```

Then open a pull request that cites its ticket (see [`CONTRIBUTING.md`](../../CONTRIBUTING.md)).
