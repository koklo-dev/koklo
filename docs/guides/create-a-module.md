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
│  ├─ messages/           fr.json (reference) and en.json
│  └─ generated/          compiled messages (git-ignored, `pnpm messages`)
├─ project.inlang/        settings.json: languages and the ICU plugin (see "Write the texts")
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
  // The activity log entry: a message key and its parameters, never a sentence (KO-024).
  log: ({ output }) => ({ key: "notes.log.added", params: { text: output.text } }),
});
```

The operation is immediately available on screen, over MCP (`notes_add`) and to Koklo. The parity test checks it.

- A `write` or `irreversible` operation must give `log`: the platform writes the entry (who, door, when, version) in
  the same transaction as the operation. Startup refuses a write without it.
- `ctx.emit` only publishes events declared in the module's `events`, with a payload that matches their schema. The
  event is written in the operation's transaction: if the operation fails afterwards, nobody hears of it.

To react to another module's event, declare a subscription; the worker runs it, retries it (5 tries in all) and
marks it failed without holding back the other subscribers, so `run` must be idempotent:

```ts
export const rememberIdea = defineSubscription({
  id: "notes.remember-idea",
  event: "idea.published",
  summary: "Adds a note when an idea is published.",
  async run({ event, ctx }) {
    // event.payload was checked against the idea module's schema when it was emitted.
  },
});
// koklo.module.ts: subscriptions: [rememberIdea]
```

## 3. Build the window

- Use the components from `@koklo/ui` (table, pagination, search, empty states) and follow the
  [interface rules](ux-rules.md).
- Read and write only through operations, never through a direct server call.
- Every text goes in `messages/fr.json` and `messages/en.json` (see below); the key-parity test fails if one is
  missing, and a text written in JSX in `src/ui/` fails CI with its file and line.

**On the desktop.** The shell (`@koklo/shell`) reads the manifest: nothing to register anywhere else. Once the
module is enabled, its tile appears on the page `desktop.page` names (`journey`: page 1 and the dock, in `order`;
`more`: page 2, the default), and its widgets fill the desktop's slots (`journey` page by default).

```ts
defineApp({
  id: "notes",
  title: "notes.app.title",
  icon: "sticky_note_2",
  permission: "notes.read",
  routes: [{ path: "/", load: () => import("./ui/app/notes-screen.tsx") }],
  sidebar: [{ id: "all", label: "notes.sidebar.all", icon: "list", route: "/" }],
  desktop: { page: "more" },
});
```

A route's file exports its screen as `default`; it receives `AppWindowProps` (`path`, `params`, `navigate`) and can
call `useShell()` to open another app's window. The `sidebar` entries become the floating left bar of the window.

## 4. Write the texts

Koklo speaks French and English from v0.1.0, in the person's language ([ADR 0007](../adr/0007-languages-and-time-zones.md)).
No text is written in code: each one is a message in the module's catalogs, compiled by
[Paraglide JS](https://paraglidejs.com) into typed functions that run in the browser, the API, the worker and email
templates alike.

**Catalogs.** `src/messages/fr.json` is the reference (the mockups' language), `src/messages/en.json` has the same
keys. Keys are `module.area.meaning`, starting with the module id. Messages use
[ICU MessageFormat 1](https://unicode-org.github.io/icu/userguide/format_parse/messages/): parameters in braces,
plurals and selects instead of string concatenation.

```json
{
  "notes.list.empty": "Aucune note pour l'instant.",
  "notes.list.count": "{count, plural, one {# note} other {# notes}}",
  "notes.sheet.author": "Écrite par {name}"
}
```

**Compilation: one inlang project per package.** Each package with messages has its own `project.inlang` folder,
which the template creates and nobody edits afterwards:

```json
{
  "$schema": "https://inlang.com/schema/project-settings",
  "baseLocale": "fr",
  "locales": ["fr", "en"],
  "modules": ["./node_modules/@inlang/plugin-icu1/dist/index.js"],
  "plugin.inlang.icu-messageformat-1": { "pathPattern": "./src/messages/{locale}.json" }
}
```

The package depends on `@inlang/paraglide-js` and `@inlang/plugin-icu1` (dev dependencies, the versions of
`core/kit`) and has a `messages` script:

```json
"messages": "paraglide-js compile --project ./project.inlang --outdir ./src/generated/paraglide --silent --no-emit-readme --no-emit-prettier-ignore"
```

Turbo runs `messages` before `build`, `typecheck`, `test` and `dev`, so you never call it by hand except after
editing a catalog while `dev` runs (`pnpm --filter <package> messages`). The plugin is loaded from `node_modules`,
not from a CDN: compiling works offline and the version is the one in the lockfile. Standard inlang tools (the
Sherlock VS Code extension, `npx @inlang/cli check`) read the same project. A package that ships `dist/` copies
`src/generated` next to it in its `build` script (see `core/kit/package.json`).

**In a screen**, bind the compiled catalog to the person's language; keys and parameters are type-checked:

```tsx
import { bindMessages } from "@koklo/kit";
import * as messages from "../generated/paraglide/messages/_index.js";

const m = bindMessages(messages, locale); // the locale comes from the shell
<p>{m["notes.list.count"]({ count: notes.length })}</p>
```

**In an operation, a job or an email**, `ctx.t` translates in the actor's language (`ctx.locale`), with every
loaded catalog: `ctx.t("notes.list.empty")`. What is stored to be read later (activity log, notifications) keeps the
key and its parameters, never the rendered sentence (KO-024). Kit errors carry a message key (`new Conflict({ key:
"notes.sheet.editedMeanwhile" })`) that the reader's screen translates.

**Adding a language** is one more `src/messages/<locale>.json` per package and the locale in each
`project.inlang/settings.json` and in `LOCALES` (`core/kit/src/i18n.ts`); the parity test lists every missing key.

## 5. Check

```bash
pnpm build && pnpm typecheck && pnpm lint && pnpm test
pnpm e2e:screens FinNotes        # if the screen has a reference board
```

Then open a pull request that cites its ticket (see [`CONTRIBUTING.md`](../../CONTRIBUTING.md)).
