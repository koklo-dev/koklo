# Idea

The `idea` module of Koklo (KO-201): the project's first step, written as five short pages: Besoin, Pour qui, Objectifs,
Périmètre, Concurrence. See [Create a module](../../docs/guides/create-a-module.md) for everything a module can declare.

## What is in it

| Path              | What                                                                                               |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| `koklo.module.ts` | The manifest: amber app on page 1 of the project desktop, `idea.get`, the `idea-page` spec kind.   |
| `src/domain/`     | Pure rules: the five pages, which one is required, how stored pages merge with the empty ones.     |
| `src/operations/` | One operation per file: `get.ts` (`idea.get`, permission `idea.read`).                             |
| `src/privacy.ts`  | What the module holds about a person: GDPR export and erasure (KO-027).                            |
| `src/ui/app/`     | The window: the sidebar (no icons, these are pages) and the empty page with "Proposer avec Koklo". |
| `src/messages/`   | The texts: `fr.json` (reference) and `en.json`, keys `idea.area.meaning`.                          |
| `test/`           | Domain, operation and catalog parity tests.                                                        |

## The spec element

A page is a spec element of kind `idea-page`, one Markdown file per page (`idea/<id>.md`, YAML front matter then the
text). The module declares the kind in `entities`; its codec lives in `core/sync` (`ideaPageCodec`), as CONTRIBUTING
asks. Writes go through `writeEntity` (KO-202); `idea.get` reads them with `ctx.spec`.

## Work on it

```bash
pnpm dev                          # the desktop finds the module by itself: no registration
pnpm --filter @koklo/idea test    # its tests
pnpm --filter @koklo/idea messages # after editing a catalog while `pnpm dev` is not running
```
