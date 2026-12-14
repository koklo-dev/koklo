# Module template

The `module-template` module of Koklo, created with `pnpm koklo new module module-template`. See
[Create a module](../../docs/guides/create-a-module.md) for everything a module can declare.

## What is in it

| Path              | What                                                                                |
| ----------------- | ----------------------------------------------------------------------------------- |
| `koklo.module.ts` | The manifest: id, name, color, permissions, operations, the window and the widget.  |
| `src/domain/`     | Pure business rules, no database or network: `title.ts`.                            |
| `src/operations/` | One operation per file: `check-title.ts` (`module-template.checkTitle`).            |
| `src/privacy.ts`  | What the module holds about a person: GDPR export and erasure (KO-027).             |
| `src/ui/app/`     | The window, with its left sidebar (Home, About).                                    |
| `src/ui/widgets/` | The desktop widget.                                                                 |
| `src/messages/`   | The texts: `fr.json` (reference) and `en.json`, keys `moduleTemplate.area.meaning`. |
| `test/`           | Domain, operation and catalog parity tests.                                         |

## Work on it

```bash
pnpm dev                                     # the desktop finds the module by itself: no registration
pnpm --filter @koklo/module-template test    # its tests
pnpm --filter @koklo/module-template messages # after editing a catalog while `pnpm dev` is not running
```

The app's tile and its widget are on the second page of the desktop (`desktop: { page: "more" }` in the manifest).
