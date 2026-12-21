# Idea

The `idea` module of Koklo (KO-201 to KO-203): the project's first step, written as five short pages: Besoin, Pour qui, Objectifs,
Périmètre, Concurrence. See [Create a module](../../docs/guides/create-a-module.md) for everything a module can declare.

## What is in it

| Path               | What                                                                                                                                                                                                                                                                                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `koklo.module.ts`  | The manifest: amber app on page 1 of the project desktop, `idea.get`, `idea.publish`, the `idea-page` and `idea-version` spec kinds, the `idea.published` event.                                                                                                                                                                                                  |
| `src/domain/`      | Pure rules: the five pages, which one is required, how stored pages merge with the empty ones.                                                                                                                                                                                                                                                                    |
| `src/operations/`  | One operation per file: `get.ts` (`idea.get`, `idea.read`), `update.ts` (`idea.updatePage`), `dismiss.ts` (`idea.dismissPage`, `idea.restorePage`), all three `idea.write`; `publish.ts` (`idea.publish`, `idea.publish`); `comments.ts` (`idea.comment`, `idea.comment`, the Client role only; `idea.replyComment`, `idea.write`; `idea.comments`, `idea.read`). |
| `src/db/`          | `idea_comments` (the client's comments and the team's answers, KO-307) and its migration; `pnpm build` copies the migrations next to `dist/`.                                                                                                                                                                                                                     |
| `src/privacy.ts`   | What the module holds about a person (the comments): GDPR export and erasure (KO-027).                                                                                                                                                                                                                                                                            |
| `src/ui/client/`   | The client's "Votre projet › Votre idée" (`apps[].client`): the published pages read-only, her comments and the team's answers (KO-307).                                                                                                                                                                                                                          |
| `src/ui/comments/` | The pieces both sides share: the thread, the form, the team's answer form, the errors' words.                                                                                                                                                                                                                                                                     |
| `src/ui/app/`      | The window: one editable page per sidebar entry, `PageSession` (autosave, conflict, dismiss), the board's empty page.                                                                                                                                                                                                                                             |
| `src/messages/`    | The texts: `fr.json` (reference) and `en.json`, keys `idea.area.meaning`.                                                                                                                                                                                                                                                                                         |
| `test/`            | Domain, operation and catalog parity tests.                                                                                                                                                                                                                                                                                                                       |

## The spec element

A page is a spec element of kind `idea-page`, one Markdown file per page (`idea/<id>.md`, YAML front matter then the
text). The module declares the kind in `entities`; its codec lives in `core/sync` (`ideaPageCodec`), as CONTRIBUTING
asks. Writes go through `ctx.spec.write`, i.e. `writeEntity` (KO-202); `idea.get` reads them with `ctx.spec.list`. A dismissed page has
`dismissed: true` (`ecartee: true` in the file, absent otherwise); `idea.get` says whether the caller can write (`canWrite`).

Publishing freezes the idea as an `idea-version` element (`idea/versions/<n>.yaml`: the text of each kept page). The client side (no `idea.write`) is given nothing before it, then only the frozen Besoin, Pour qui and Objectifs (`CLIENT_PAGES`): the rest never leaves the server.

## Work on it

```bash
pnpm dev                          # the desktop finds the module by itself: no registration
pnpm --filter @koklo/idea test    # its tests
pnpm --filter @koklo/idea messages # after editing a catalog while `pnpm dev` is not running
```

## Comments (KO-307)

A client comments on a page she reads (`idea.comment`): the comment goes to the team as a whole, never to a named person, and
tells everyone who can write the idea in their bell. The team answers in the thread (`idea.replyComment`); the answer is signed with
the display name of whoever writes it, never an address, and tells her in her bell. `idea.comment` is held by the Client role only
(declared `clientOnly` in the module, so the Kit takes it back from every role outside the client template), so nobody of the agency, and no agent of an agency
member, can write it for her; both operations are `irreversible`, so an agent asks a person to confirm. A client writes at most 5
comments in 10 minutes and 30 a day on a project, the team at most 20 in 10 minutes and 200 a day (each side has its own count);
a second call of the same person at the same moment is refused for a second (`ctx.db.tryLock`), so the count cannot be raced; a comment is plain text of at most 2000 characters, stored as it was written (control, zero-width and bidirectional-override characters are dropped) and
shown as text with `dir="auto"`. A person's export holds only the messages she wrote, not the answers of others in her threads. The client reads only her own threads (`idea.comments`); the team reads all of them. The rows live in the project's
space and are read through `ctx.db.unscoped()` with the organization, the project and, for a client, the author named in every
query: her own spaces do not hold them.
