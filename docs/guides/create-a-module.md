# Create a module

A module is a Koklo app written in this repository: it can have its own tables, operations, background jobs and
spec entity kinds. For an app written in your own repository, see [Create an app](create-an-app.md). The decisions
behind this guide: [ADR 0004](../adr/0004-modules-and-kit.md) and
[ADR 0005](../adr/0005-one-operation-three-doors.md).

## 1. Start from the template

```bash
pnpm koklo new module notes
```

The command copies [`templates/module`](../../templates/module) into `modules/notes`, with every spelling of the
template's id replaced (`notes`, `notesMessages`, `NotesScreen`, message keys `notes.area.meaning`), formats it with
the repository's Biome settings, runs `pnpm install` to link it into the workspace and compiles its messages. Add
`--no-install` to only write the files. It writes a complete module that passes `pnpm build`, `pnpm typecheck`,
`pnpm lint`, `pnpm boundaries` and `pnpm test` as it is:

```text
modules/notes/
├─ koklo.module.ts        manifest: id, name, color, permissions, operations, the window and the widget
├─ package.json           @koklo/notes; `turbo.json` tags it `module` for the boundaries
├─ src/
│  ├─ domain/             pure rules, no database or network: title.ts
│  ├─ operations/         one operation per file: check-title.ts (notes.checkTitle, a read)
│  ├─ ui/app/             the window, with its left sidebar (Home, About): notes-screen.tsx
│  ├─ ui/widgets/         the desktop widget: notes-widget.tsx
│  ├─ messages/           fr.json (reference) and en.json
│  └─ generated/          compiled messages (git-ignored, `pnpm messages`)
├─ project.inlang/        settings.json: languages and the ICU plugin (see "Write the texts")
├─ test/                  domain, operation (manifest included) and catalog parity tests
└─ README.md
```

**The id** is the module's business name in kebab-case: lowercase letters and digits, words joined by dashes,
starting with a letter (`notes`, `google-analytics`), see [naming](naming.md). The command refuses any other id and
states this rule (`pnpm koklo new module Notes` fails), as well as an id already used by a module or a workspace
package. Message keys start with the id in camelCase (`googleAnalytics.app.title`), as Paraglide needs.

**On the desktop at once.** Nothing is registered anywhere: in development (`pnpm dev`), the web app finds every
`modules/<id>/koklo.module.ts` by itself and puts its apps and widgets on the desktop, translated with the catalog the
manifest file exports (`<camelId>Messages`). The template places both on the second page (`desktop: { page: "more" }`).
Production builds and tests never load the repository's modules this way. The API serves a module's operations
(screen, MCP, Koklo) once it is listed in `installedModules` (`apps/api/src/modules.ts`); the template's window reads
nothing from the API yet, so it works before that.

As the module grows, add the folders it needs, each with the Kit's declaration shown below:

```text
src/entities/   spec entity kinds (if the module has any)
src/db/         notes_* tables (tables.ts) and migrations/
src/jobs/       background jobs
src/agent/      Koklo's instructions for this module (in English)
src/ui/client/  the client's view, if there is one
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
    const note = await ctx.db.insert(notesItems, { projectId: input.projectId, text: input.text });
    await ctx.emit("notes.added", { noteId: note.id });
    return note;
  },
  // The activity log entry: a message key and its parameters, never a sentence (KO-024).
  log: ({ output }) => message("notes.log.added", { text: output.text }),
});
```

The operation is immediately available on screen (route `/rpc/notes/add`), over MCP (`notes_add`) and to Koklo, as
the agent tool `notes_add`. The parity test checks it. A module never gives Koklo a tool of its own (no `ai`,
`@ai-sdk/*` or `@koklo/llm` import, no `tools` key in the manifest): an architecture test refuses it, and the AI SDK
lives only in `core/llm` (ADR 0011). Before `run`, every door checks the same things: a session, an active
organization, the project (`projectId` in the input) or space (`spaceId`) the call is about, which must be visible
to the person (otherwise `NOT_FOUND`), then the operation's permission there (otherwise `FORBIDDEN`). The screen calls
it with the client typed from the manifest, and translates the error's message key:

```ts
import { createOperationsClient, operationErrorOf } from "@koklo/contract/client";

const client = createOperationsClient<[typeof notes]>(link);
await client.notes.add({ projectId, text }); // typed from addNote's input and output schemas
```

`modules/example` is the smallest complete module (one read, one write) to copy from. A window does not build the client
itself: `useModuleHost()` from `@koklo/shell` gives it the open project (`projectId`), `call("notes.add", input)`, `can(permission)`
and `errorOf(error)` (the message key of a failed operation), as the host implements them.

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

To appear in search ⌘K, declare the module's `search` operation with `defineSearch`. It is optional; the desktop calls
it only for people who hold its permission, in the spaces they can reach, and shows its results as one group titled
with the module's app. The core's `search.query` operation asks every module's `search` through the operations
pipeline, so each one checks its own permission, and a module named `notifications` or `search` is refused (those
are the core's own operations). Titles people typed stay as they are; the line under them is a message of the module:

```ts
export const searchNotes = defineSearch({
  module: "notes",
  permission: "notes.read",
  async run({ input, ctx }) {
    const rows = await ctx.db.select(notes, { limit: input.limit });
    const found = rows.filter((row) => row.text.toLowerCase().includes(input.query.toLowerCase()));
    return {
      items: found.map((row) => ({
        id: row.id,
        title: row.text,
        detail: { key: "notes.search.inProject" },
        app: "notes",
        path: `/notes/${row.id}`,
      })),
    };
  },
});
// koklo.module.ts: operations: [addNote, searchNotes]
```

**Propose with Koklo.** A module that wants Koklo to propose content (the idea's pages, a feature list…) writes only its
instructions: `defineProposal` generates the `<module>.propose` operation and wires it to the agent core (the
proportion rule, the shared frame, the isolation of untrusted data and the refusal of a pasted AI key come with it, KO-204,
ADR 0011, ADR 0012). The dialog and the cards are the platform's (`ProposalDialog` in `@koklo/ui`): no screen code to write.

```ts
// src/agent/instructions.ts: what the module tells Koklo is a `Trusted` instruction (ADR 0011): a template with no
// interpolation, so nothing a person typed can end up in it.
import { trusted } from "@koklo/kit";
export const proposePagesInstructions = trusted`Propose the notes this project is missing. One note per topic, a title and two sentences.`;

// koklo.module.ts
export const proposePages = defineProposal({
  id: "notes", // the module: the operation is `notes.propose`
  permission: "notes.write",
  // The operation an accepted card calls: a normal operation of the module, so it is saved under the person's
  // name, through the usual permission check and activity log. Koklo never writes by itself.
  target: "notes.add",
  // Written in English, about what to propose; the core adds the frame and answers in the person's language.
  instructions: proposePagesInstructions,
  // Turns an item (title, body, why) into the target's input. The Kit adds the `projectId`; the second argument is
  // what the person asked (`depth`, `request`…) when the input depends on it.
  output: ({ title, body }) => ({ text: `${title}\n${body}` }),
});
// koklo.module.ts: operations: [addNote, proposePages]
```

- `<module>.propose` is a `read` on a project: its input holds the `projectId` (it scopes the call and its permission like
  any operation of a project), then `request`, `depth` (`essential`, the default, at most 8 items; `complete`, at most
  60), `sources` and, for "Go further", `alreadyProposed`. It returns items (each with its complete `accept` call,
  `projectId` included, so a local agent can make it as is), Koklo's `questions`, what it left aside (`leftOut`, the
  reason `over-limit` is the proportion rule's) and `notices`. Nothing changes until a person accepts a card. Startup
  refuses a `<module>.propose` that was not made with `defineProposal`.
- A proposal often depends on what the project already holds, and some limits cannot be left to the screen. Give
  `defineProposal` a `prepare` (it reads with `ctx`, on every call, and returns `{ state, sources, maxItems, notices }`:
  the sources go to Koklo as data before the person's, `maxItems` is a cap the Kit enforces (0 asks no model), and the
  `state` reaches the next two), a `select(items, state, ctx)` (the module's rules on what Koklo returned: what it keeps,
  with a `key`, and what it drops with a reason the person reads) and read `state` in `output(item, input, state)`. The
  idea's pages are the example (`modules/idea/src/operations/propose.ts`). A card's `key` is sent back with an edit, so the
  module knows what an edited card is about.
- When the person edits a card, the dialog sends the edited `{ title, body, why }` back in the same operation (`edited`):
  Koklo is asked nothing (no AI call, no cost) and the answer holds that one item with its accept call, rebuilt by your
  `output`. A module never has to know how its fields map to the card.
- The agent is not on `ctx`: the platform gives it to `defineProposal`'s `run` alone, so no other operation can call a
  model, and a module never imports `@koklo/llm` or the AI SDK (ADR 0011). The platform runs `runProposal` with the
  organization's own AI key (the router, KO-104), within its monthly AI budget (a spent budget answers `429` with a
  retry delay on every door) and the refusal of a pasted AI key. An organization with no usable key gets
  `kit.error.agentUnavailable`.
- The screen and MCP serve `<module>.propose`; **the Koklo agent does not get it as a tool**. It runs a model, and the Koklo
  agent is one already: a tool would nest a model run inside another (twice the cost, a loop in the making). The agent
  proposes in its own conversation and calls the module's normal operations to do what a card would. The parity test
  names this exclusion.
- A proposal about the organization rather than a project (KO-302 invitations) uses `defineOrganizationProposal`: the
  operation id is given in full (`team.proposeInvitations`), the input has no `projectId`, and the same rules apply
  (`prepare`, `select`, `output`, no agent tool, one call to the accept operation per card).
- On the screen, open the shared dialog with the platform's texts and your two calls; the card's `accept` is sent as it
  is, and `errorText` shows the server's own translated failure (a budget reached, no AI set up) instead of a generic one:

```tsx
const labels = useProposalLabels(); // apps/web: the dialog's texts, French and English
const errorText = useProposalErrorText();
<ProposalDialog
  open={open}
  onOpenChange={setOpen}
  labels={labels}
  errorText={errorText}
  context="Notes"
  sources={pages.map((page) => ({ id: page.id, label: page.title, text: page.text }))}
  run={(input) => client.notes.propose({ projectId, ...input })}
  accept={({ input }) => client.notes.add(input)}
  // Optional: a module that keeps a dismissal (the idea sets the page aside) and its undo.
  onDismiss={(card) => client.notes.dismiss({ projectId, note: card.key })}
  onRestore={(card) => client.notes.restore({ projectId, note: card.key })}
/>;
```

**People and the bell.** `ctx.people` (KO-307) is what an operation may know of the people around the call: `names(userIds)`
gives the display names (never an address) of members of the organization who can read the call's project, and of the
actor; a person who left or lost access has none, show her as a former member. `organizationName()` gives the agency's name,
and `notify({ to, app, path, message, detail })` writes a line in the bell of some people, in the operation's transaction, as
message keys of the module's catalog. `to` always names a permission: `{ holding: "idea.write" }` reaches the members who hold
it on the call's project (the actor excepted), `{ holding: "idea.read", userIds }` only those of `userIds` who still hold it
(a client whose project was unshared is not told). A client is a member of the organization: an operation that reads or
writes data she may see names the project (and, for her, the author) in every query, and a verb that only the client may say
(`idea.comment`) is declared `clientOnly` in `defineModule`: the access policy takes it back from every role outside the client
template, `*` included. An operation that tells someone is `irreversible` and throttles the person who calls it (the idea's
comments are the example): `ctx.db.tryLock(name)` guards the count-then-insert of a throttle without waiting (refuse the call
when it is false).

**Taking part in the Review.** A module whose deliverable Koklo writes proposals for (KO-501) declares
`review: { deliverable, summary }` in its manifest: one of the framing folder's deliverables (Versions aside) and its own
read operation that counts the proposals of a version, made with `defineReviewSummary({ module, permission, run })`
(input `{ projectId, version? }`, output `{ version, toReview, reviewed, total, proposedAt }`). The Review app lists every
deliverable and asks the declared modules only, through the operations pipeline; startup refuses a `review` that names
anything else, and two modules declaring the same deliverable. `functional.reviewSummary` is the example. To open the
deliverable's page with its groups (KO-502), it also names `groups`, a read made with `defineReviewGroups` (the groups of
proposals with their counts, and the proposals of one group or a search, ten a page), and `acceptGroup`, a logged write
made with `defineReviewAcceptGroup` (input `{ projectId, group, version? }`): `functional.reviewGroups` and
`functional.acceptGroup` are the examples. To give each proposal its page (KO-503), it names `proposal` (a read made with
`defineReviewProposal`: the proposal whole, Koklo's reason, its group's proposals and the versions it may enter),
`acceptProposal` (`defineReviewAcceptProposal`: accepts with an optional `plannedFor` and the person's changes, which make
it modified) and `dismissProposal` (`defineReviewDismissProposal`): `functional.reviewProposal`,
`functional.acceptProposed` and `functional.dismissProposed` are the examples.

**A deliverable declared once (KO-1302).** A module whose deliverable is groups and items in the spec (Data, Technical,
Architecture, later Security and Quality) does not write these operations by hand: `defineDeliverable({ module,
deliverable, sections, items })` from the Kit gives its `permissions` (`<module>.read`, `<module>.write`), `entities`,
`operations` (`overview`, `groups`, `items` 8 a page, `item` with its exact file, `createItem`, `updateItem`, `moveItem`,
`deleteItem`, `createGroup`, `updateGroup`, `deleteGroup`, the Review's six, `diff`, `framingState`) and its `review`,
`versionChanges` and `framing` participations, which the module spreads into `defineModule`. The module brings each item
kind's `unit`, its `input` schema, its `titleField`, its `sheet` rows and `table`, and what it counts (`measures`). The
`framing` participation (`defineFramingState`) is what the Framing folder, its freeze and the Versions page read: started,
items, to review, whether Koklo writes it, and the counts ("6 tables · 31 champs"). A write that counts then writes takes
the project's spec lock first, `ctx.spec.lock()`.

**What Koklo knows of the open page, and what it suggests (KO-505).** Koklo's panel sends the open app, its route and
its page with each message. A screen whose page shows content the sidebar does not name (a group, one proposal) tells
Koklo what it shows with `useKokloPage({ title, subject })` from `@koklo/shell`: `title` in the person's language, and
`subject` the ids of what is shown, named as the module's operations name them (`{ deliverable: "functional", group:
"reservation", proposal: "F-016" }`, six at most, short plain values). The server writes them in the context block
("Open item: group=reservation; proposal=F-016"), as data, and Koklo reads that content with its tools before it answers;
it grants nothing. The Review's window is the example (`pageForKoklo`). Under an answer, Koklo may attach up to three
chips with the platform's `koklo.suggest` (a read, on the three doors like any operation): a reply (`label` alone:
the chip sends exactly the words it shows, so nothing hidden reaches the conversation) or a change (`label`, `tool` and
its whole `input`). The server keeps a change only in a Koklo conversation, when it names a write or irreversible
operation the person may call, with an input that operation accepts and whose `projectId` is the conversation's project
as the server stored it (an operation without `projectId` is never a chip; never `agents.*`, `koklo.*` or a proposal).
Nothing runs when Koklo suggests it: the person's click on the chip shows the change as the confirmation card, and only
"Confirmer" runs it, with `koklo.runSuggestion`: the server runs the change stored under Koklo's last answer, on the
screen door, as her, then writes Koklo's note into the conversation, so the chip is never offered twice and Koklo knows
it ran. The panel then calls the host's `changed()`, so a window listening with `onChanged` reads its data again. So a
module has nothing to write for its operations to be suggested: a clear `summary` is the card's title.

**Reading again after a change (KO-1280).** A window reads what it shows again when the host says something changed
(`onChanged`): after a deliverable is frozen (`framing.changed`), after a module's own event (only that module's reads
are fetched again: `tickets.changed` reads `tickets.*`), or after another window's `changed()`. Those reads go through
`readOf(host)` (`host.read`), not `host.call`: the same operation and input read by several windows is fetched once, and
its answer is kept until an event, a call to the same module or a `changed()` says it moved, so a window told to read
again costs nothing when what it shows did not change. A window that makes a change reads its own data at once and calls
`changed()` for the others; the desktop then reads at most once a second while changes keep coming. A poll, which wants
a fresh answer each time, keeps `host.call`. A read refused by the rate limit is tried again after the delay the API
asks, twice at most, and the window keeps what it showed.

**What waits for the client.** An app's shared view (`apps[].client`) may declare `attention: { operation, permission, load }`:
the client's desktop calls the module's own read `operation` with `{ projectId }` (only for a person who holds `permission`, and
only in a space where the module is enabled) and hands its output to the function `load` gives, which returns the lines of
the card "Ce qui attend votre avis" already in her words. The host knows nothing of the module's data.

**What Koklo may prepare for the client.** The same view may declare `koklo: { message: "<module>.<operation>" }`, an
`irreversible` operation of the module that Koklo's small window prepares as a message to the team. It is shown as the
client's own card ("Préparé par Koklo · rien n'est parti") and the server runs the stored request once she clicks, with no
model turn. The pages Koklo speaks of are the names of the view's sidebar entries; clean the input in its schema
(`.transform(...)`) so that the card shows the very text that is posted.

**Emails.** An operation that has to write to a person calls `ctx.mail.send(...)`: it queues the email, the worker sends
it in the recipient's language and time zone, and a mail server that is down never fails the operation. See
[Send an email](send-an-email.md).

**Reading and writing the spec.** A module reads the project's spec elements with `ctx.spec.list(kind)` (the project the
call is about, deleted elements left out) and changes them with `ctx.spec.write({ op, kind, … })`. The platform backs the
write with `writeEntity` in the operation's own transaction (CONTRIBUTING rule 1): validation by the codec, version check,
change log and real time, then the git sync is requested once the operation has committed (a queue that is down never
undoes the save). `ctx.spec.write` refuses to run in a `read` operation. A read that shows less to someone without a
permission asks `ctx.can("module.write")`, so the three doors agree. An operation called again and again by one person
(an autosave) sets `logWindowMinutes` to leave one activity line per person and message in that window. An update names
the `baseVersion` the person read; a newer one throws a `Conflict` (`kit.error.editedMeanwhile`) and writes nothing, which the screen turns into a choice between the
two texts (`ConflictList`, with its `labels`). Both calls only reach the kinds the module declares. A new kind of element
is declared in the manifest (`entities: [{ kind: "idea-page" }]`) and its codec registered in `core/sync` (`ideaPageCodec`
is the example, CONTRIBUTING rule 2).

## 3. Declare the tables

Business data lives in plain module tables ([ADR 0004](../adr/0004-modules-and-kit.md)), declared with the Kit in
`src/db/tables.ts`:

```ts
import { date, defineTable, integer, person, text, uuid } from "@koklo/kit";

export const notesItems = defineTable(
  "notes_items",
  {
    projectId: uuid(),
    text: text(),
    pinnedOn: date().optional(),
    votes: integer().default(0),
    authorId: person().optional(), // a person column: export and erasure must handle it (KO-027)
  },
  { indexes: [{ columns: ["projectId", "createdAt"] }] },
);

// Data shared by the whole organization, with no space: declare it as such.
export const notesTags = defineTable("notes_tags", { name: text() }, { scope: "organization" });
```

- The name starts with the module id (`notes_`, `google_analytics_` for `google-analytics`), snake_case, plural:
  startup refuses any other name. Columns are camelCase in code and snake_case in the database.
- `defineTable` adds `id` (uuid), `organization_id`, `space_id` (unless `scope: "organization"`), `created_at` and
  `updated_at`. Columns are `not null` unless `.optional()`; `.default(value)`, `.unique()`, `.person()` and
  `.references(() => otherTable)` complete them. Column types: `text`, `integer`, `boolean`, `timestamp` (an instant),
  `date` (a calendar date), `uuid`, `json<T>()` and `person()` (a user id).
- List the tables and the migrations folder in the manifest:
  `tables: [notesItems, notesTags], migrations: new URL("./src/db/migrations/", import.meta.url)`.

**Migrations.** `pnpm db:generate add-tags` writes the next migration of every module whose tables changed, in
`modules/<id>/src/db/migrations` (SQL, drizzle snapshot and journal, like drizzle-kit). Review the SQL and commit it.
`pnpm db:migrate` (and the API and worker at startup) applies the core's migrations first, then each module's, a
module after the modules it `requires`; each module records what it applied in its own table
(`drizzle.__drizzle_migrations_<module>`). The migration test fails when a module's tables changed without a new
migration, or when a migrated table misses `organization_id` or, for space data, `space_id`.

**Queries.** `ctx.db` is scoped: it only sees the current organization, and in it the spaces the person can access
plus the rows shared with those spaces (a `core_shares` row whose `resource_kind` is the table name and
`resource_id` the row id). Writes reach only the person's own spaces; an insert lands in the current space unless it
names another accessible one.

```ts
const pinned = await ctx.db.select(notesItems, {
  where: { projectId: input.projectId, pinnedOn: null }, // equality, an array for "one of", null for "is null"
  orderBy: [{ column: "createdAt", direction: "desc" }],
  limit: 20,
});
const note = await ctx.db.get(notesItems, input.noteId); // undefined when it is out of reach
if (!note) throw new NotFound();
await ctx.db.update(notesItems, { id: input.noteId }, { votes: note.votes + 1 });
await ctx.db.delete(notesItems, { id: input.noteId });
```

A query that must cross organizations or spaces calls `ctx.db.unscoped()` explicitly; every such call is flagged in
review.

**Person data and privacy (KO-027).** GDPR gives every person the right to a copy of her data and to its erasure, so a
module whose tables hold person data must say how it exports and erases it. A column holds person data when it is
marked (`person()`, `.person()`) **or** when its SQL name says so: `user_id`, `email`, or a name ending in `_user_id`
or `_email` (`ownerUserId`, `contactEmail`). The rule is deterministic: a plain `userId: text()` counts. Startup refuses
a module with such a column and no `privacy` handlers, and names it:

```
Module notes has no privacy handler, but its table notes_items holds person data (author_id): add privacy: { exportPerson, erasePerson, exportOrganization } to defineModule (KO-027).
```

Declare the handlers in the manifest (`privacy` in `src/privacy.ts`, as the template does). Each one runs in one
organization at a time, as the platform: `ctx.db` reaches every space of it.

```ts
import { definePrivacy, tablePrivacy } from "@koklo/kit";

// Author columns only (who created, who is assigned): export the rows that name her, set them to null on erasure.
export const privacy = tablePrivacy([notesItems, notesTags]);

// Or by hand, when some rows are the person's own data and must go with her:
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    return { items: await ctx.db.select(notesItems, { where: { authorId: person.userId } }) }; // → notes/<org>/items.json
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.update(notesItems, { authorId: person.userId }, { authorId: null }); // shown as "Former member"
  },
  async exportOrganization({ ctx }) {
    return { items: await ctx.db.select(notesItems), tags: await ctx.db.select(notesTags) };
  },
});
```

- `exportPerson` returns files by name; the archive holds them as `<module>/<organization>/<name>.json`, next to the
  core's own files (`koklo/profile.json`, `koklo/activity.json`…). `exportOrganization` gives `<module>/<name>.json`
  for the Owner's export. Never put secrets in them.
- `erasePerson` is irreversible and must be idempotent. Remove her authorship (person columns to null: screens show
  "Ancien membre" / "Former member" from `kit.actor.formerMember`), delete what is only hers, and keep content that
  belongs to the project. Do not copy her name or email into other columns or log parameters: what is copied there
  cannot be found again.
- The platform does the rest: it calls the handlers for every organization the person belongs to, removes her address
  from log parameters, event payloads and pending agent inputs, renames her spec changes' author, then deletes her
  account (sessions, memberships, tokens and notifications go with it; her log entries stay, without her).
- The operations are the core's: `account.exportData` (the person; a job prepares the archive and emails a download
  link, valid 7 days), `account.erase` (the person, or the Owner for a member of no other organization; irreversible,
  `confirmation` must repeat the account's email address; the person is signed out at once and a job erases her) and
  `organization.export` (Owner). The worker's daily retention job deletes expired sessions, email codes, invitations
  never accepted and expired export archives.

**Why the Kit does not expose Drizzle.** A module imports only `@koklo/kit`, and the Kit's server entry depends on
zod alone (purity test): modules must not be tied to a query builder, and their data access must stay scoped by
construction. So the Kit describes tables with its own column builders and a small query port (`KitDatabase`), and
`@koklo/db` materialises those declarations as Drizzle tables, generates migrations with drizzle-kit, and implements
the scoped `ctx.db`. When a module needs a query this port cannot express, the port grows in the Kit rather than
handing out Drizzle.

## 4. Build the window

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

A module whose apps have their own colours gives each a `color`. An app with `folder` colours gathers other things (the
Framing folder): its tile shows those colours and it opens over the desktop instead of in a window; the screen of its
first route draws `FolderView` from `@koklo/shell` (a title, items that each open an app, a sentence).

A route's file exports its screen as `default`; it receives `AppWindowProps` (`path`, `params`, `navigate`) and can
call `useShell()` to open another app's window. The `sidebar` entries become the window's own sidebar, inside its frame. A sidebar entry's `icon` is optional: leave it out for content people write (the idea's pages), see [ux-rules](ux-rules.md). The host can leave sections out of the bar for a person (`ShellAppInfo.hidden`, by entry id): the Idea hides, for the client side, the pages `idea.get` did not give.

**For the client.** A person whose only grants are in a Client space (ADR 0006) opens a desktop of her own: one page,
the six stages of her project, and only the apps that declare a shared view with `client`. The Kit turns each
`apps[].client` into a tile, a window sidebar and routes of that desktop, and the server still gives only what her
permissions allow (`*.read`, `*.comment`, `*.validate`).

```ts
defineApp({
  id: "tickets",
  // …
  client: {
    title: "tickets.client.title", // "Avancement"
    icon: "timeline",
    color: "#e8590c", // optional; the module's color when left out
    order: 20, // position among her apps
    stage: "construction", // idea (default), framing, validation, construction, acceptance or delivery
    waiting: {
      // required when `stage` is not "idea": the "coming up" screen (KO-012) shown until the stage is reached
      purpose: "tickets.client.waiting.purpose",
      need: "tickets.client.waiting.need",
      stage: "tickets.client.waiting.stage", // "Après votre validation"
    },
    routes: [{ path: "/", load: () => import("./ui/client/progress-screen.tsx") }],
    sidebar: [{ id: "progress", label: "tickets.client.sidebar.progress", route: "/" }],
  },
});
```

The manifest schema checks it: a color is `#rrggbb`, there is at least one route, sidebar entries point to existing
routes with distinct ids, routes are not repeated, `waiting` is present for a later stage (and absent from the first one),
and a module shares one app with the client side (its stage and coming-up screen belong to the module). `client.permission` defaults to the app's
`permission`. The module must also list `"client"` in `spaces`. Never reuse the agency's window: the client's view shows
what she may read and do, nothing about the team, costs or versions.

**Joining another app's client window.** A module whose client view belongs in another module's window, instead of a
tile of its own, declares `clientGroup` on its app (KO-507: the Functional spec joins the Idea's "Votre projet"). Once
the project reached `stage`, the Kit adds its routes and sidebar entries to the joined app's client view, under the
`label` header, and the window opens on `start`. A `section` is a lazy component drawn under the window's own entries
whatever page shows, for entries that come from data (the groups and their state); a section that fails draws nothing.

```ts
defineApp({
  id: "functional",
  // …
  clientGroup: {
    joins: "idea", // the app whose client window this group joins
    label: "functional.client.group", // "Ce que fera votre site", the sidebar header
    stage: "validation", // shown from this stage on
    permission: "functional.read", // defaults to the app's permission
    start: "/functional", // the joined window opens here once the group shows
    routes: [
      { path: "/functional", load: () => import("./ui/client/client-spec-screen.tsx") },
      { path: "/functional/$group", load: () => import("./ui/client/client-spec-screen.tsx") },
    ],
    sidebar: [], // fixed entries, if any; each points to one of the routes
    section: () => import("./ui/client/client-spec-sidebar.tsx"), // gets { path, navigate }
    attention: {
      operation: "functional.clientSpec",
      permission: "functional.validate",
      load: () => import("./ui/client/attention.ts"),
    },
  },
});
```

The manifest checks it: `joins` is an app id, every route starts with `/<module id>`, routes are not repeated, sidebar
entries and `start` are among the routes, and `attention` names a read of the module with one of its permissions. The
module must not import the joined one: the shell does the merging, and a joined app that is not shared with her simply
shows nothing. The `attention` line asks in the joined app's name, so it opens that window.

**Counting the client's validation.** A module whose deliverable the client validates declares, at module level,
`validation: { deliverable, progress }`, where `progress` is one of its reads built on the Kit's
`clientValidationProgressInput` and `clientValidationProgressOutput` (`{ version, validated, total }`). `versions.get`
calls it through the operation layer for its `progress` slot ("Ce que fera le site · 4 groupes sur 6 validés"); a refusal
gives nothing. When she can ask for changes (KO-508), it also names `changes`, a read built on `clientChangesInput` and
`clientChangesOutput`, and `answerChange`, an irreversible operation taking `clientChangeAnswerInput`: `versions.get`
lists the requests in its `changes` slot, each open one with the operation that answers it. To know which version is with her, a module reads `KitSpecVersion.state` and `submitted` (`{ at, by }`
of the latest submission, or null) from its spec context.

**Giving its part of a version's changes.** A deliverable module declares `versionChanges: { deliverable, diff,
requested? }` (KO-607, ADR 0003). `diff` is one of its reads built on the Kit's `versionDiffInput` and
`versionDiffOutput` (`{ from, to, changes }`, each change `new`, `modified` or `retired` with its lines before and
after); `versions.diff` calls it for the Changes tab. `requested`, built on `versionRequestsInput` and
`versionRequestsOutput`, names the elements planned for a version on the client's request, so `versions.elements` and
the diff say "Demandée par Marie le 8 févr.". A refusal gives nothing; startup refuses a participation whose reads do
not use those schemas.

An app is never locked. When it only makes sense after a step of the project, the module says so with
`availableWhen`: until the step's event has happened, its windows open on the shared "coming up" screen, which says
what the app will be for, what is needed first, and has a button to the app that unlocks it (KO-012, board
`FinIdeeAppAVenir`).

```ts
export const tickets = defineModule({
  id: "tickets",
  // …
  availableWhen: {
    purpose: "tickets.comingUp.purpose", // "Ici, la version signée devient des tickets et des sprints."
    after: [
      {
        event: "idea.published", // declared by the module that emits it
        need: "tickets.comingUp.ideaNeed", // "Il faudra d’abord cadrer l’idée."
        stage: "tickets.comingUp.ideaStage", // "Après l’idée", under the app's name in the window's sidebar
        unlockedBy: "idea", // the app the button opens; leave out with `action` when no app does
        action: "tickets.comingUp.openIdea", // "Ouvrir l’Idée"
      },
    ],
  },
});
```

Steps are listed in the project's order; the screen shows the first one not done yet. Startup refuses an event no
installed module declares and an app no installed module has. The host tells the shell which events have happened
(`happened` on `<Shell>`); without it, every app is available.

## 5. Write the texts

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
editing a catalog while `dev` runs (`pnpm --filter <package> messages`); a module made from the template has a `dev`
script that recompiles its catalogs as you edit them. The plugin is loaded from `node_modules`,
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
key and its parameters, never the rendered sentence (KO-024): build it with `messagesOf`, which checks the key and
its parameters against the compiled catalog at build time, and keep names and titles typed by people as parameters:

```ts
// src/messages.ts
export const message = messagesOf(notesMessages);
// in an operation: a missing or misspelled parameter fails `tsc`
log: ({ output }) => message("notes.log.added", { text: output.text }),
```

The log and the bell are rendered when read, in the reader's language (`activity.list`, `notifications.list` give
the rendered `text` next to the stored message, for MCP and agents). A key whose module was removed since renders
as "Action in {module}", never an error. Emails are rendered when sent, in the recipient's language and time zone.
Kit errors carry a message key (`new Conflict({ key:
"notes.sheet.editedMeanwhile" })`) that the reader's screen translates.

`ctx.locale` and `ctx.timeZone` (IANA, e.g. `Africa/Lome`) are the actor's, on every door: the person's own settings
(`account.setPreferences`), else the organization's defaults (`organization.setDefaults`), else what the browser or
the agent sends (`Accept-Language`, `koklo-time-zone`), else `en` and `UTC` (ADR 0007, KO-022). An agent acting for a
person gets that person's values.

**Dates, numbers and amounts** (KO-023) are written in the reader's locale and time zone, never the runtime's:
`ctx.format` on the server, `useFormat()` and `<DateTime>`, `<RelativeTime>` (exact date in its tooltip), `<Money>`,
`<Duration>` from `@koklo/ui` on the screen. Both are `@koklo/kit/format`, thin cached wrappers over `Intl`.

```ts
ctx.format.dateTime(row.createdAt);                     // "3 mars 2026 à 14:00", "Mar 3, 2026, 8:00 AM"
ctx.format.calendarDate(sprint.endsOn);                 // "17 février 2026", the same day for every reader
ctx.format.money({ amount: row.totalAmount, currency: row.totalCurrency }); // "1 234,50 €"
ctx.format.relative(row.updatedAt);                     // "il y a 5 minutes"
```

- An instant is a `timestamp()`. A calendar date (a deadline, a sprint day) is a `date()` plus the time zone it
  belongs to, never a midnight timestamp; `@koklo/kit/time` (Temporal, through `temporal-polyfill`) converts it:
  `endOfCalendarDate("2026-02-17", "Africa/Lome")`, `nextWallClockTime(now, ctx.timeZone, { hour: 8 })`.
- Money is `...money("total")` in `defineTable`: `totalAmount`, an integer in the currency's minor units, and
  `totalCurrency`, its ISO 4217 code. Operations validate it with `moneySchema`.
- The lint (`core/config/biome-plugins/no-local-time.grit`) refuses `toLocaleString()`, `toLocaleDateString()`,
  `toLocaleTimeString()`, local `Date` getters and setters (`getHours()`, `setDate()`…), `setUTC*()`,
  `getTimezoneOffset()` and `new Date(year, month, …)`. Durations between two instants (`b.getTime() - a.getTime()`)
  stay allowed: they do not depend on a time zone.

**Adding a language** is one more `src/messages/<locale>.json` per package and the locale in each
`project.inlang/settings.json` and in `LOCALES` (`core/kit/src/i18n.ts`); the parity test lists every missing key.

## 6. Demo data

`pnpm seed` resets the database, builds the demo world (Atelier Lumière, its people, Salon Lumière's Client space
and the "Portail de réservation" project), then runs each module's seed, in dependency order. Declare yours in
`src/seed.ts` and give it to the manifest (`seed: notesSeed`):

```ts
import { defineSeed } from "@koklo/kit";

export const notesSeed = defineSeed({
  // The module's rows in every state but `empty`.
  async run({ db, world }) {
    await db.insert(notesItems, {
      projectId: world.project.id,
      text: "Rappeler la veille du rendez-vous",
      authorId: world.people.lea.id,
    });
  },
  // Named states, `<module>-<kebab-name>`: each reproduces one board (`pnpm seed --state notes-pinned`).
  states: [
    {
      name: "notes-pinned",
      summary: "Léa pinned the reminder note (FinNotes).",
      async run({ db }) {
        await db.update(notesItems, { text: "Rappeler la veille du rendez-vous" }, { pinnedOn: "2026-12-14" });
      },
    },
  ],
});
```

- `world` gives fixed ids: `organizationId`, `people.awa` (owner), `moussa` and `karim` (developers), `lea`
  (designer), `marie` (client), `spaces.product`, `spaces.client` and `project`. The same seed gives the same data.
- `db` is the Kit's database, scoped to Atelier Lumière; rows land in the Product space unless they name
  `spaceId: world.spaces.client`.
- A state starts from `default` (every module's `run`), or from another state with `extends: "idea-published"`; it
  adds only what its board shows. Startup refuses a state whose name does not start with the module id, a name used
  twice, and an unknown or circular `extends`.
- Text written by the AI comes from the simulated AI's recorded answers (`KOKLO_LLM=fake`, `@koklo/llm/testing`):
  add the module's own with `new SimulatedLlm({ notes_summary: { text: "…" } })`.
- Everything runs in one transaction: a failing seed leaves the database as it was.

## 7. Check

```bash
pnpm build && pnpm typecheck && pnpm lint && pnpm test
pnpm e2e:screens FinNotes        # if the screen has a reference board
```

Then open a pull request that cites its ticket (see [`CONTRIBUTING.md`](../../CONTRIBUTING.md)).
