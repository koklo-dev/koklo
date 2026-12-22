# Ticket template

A ticket says what to build, what it must look like and how we know it is done. It is precise enough for a coding
agent to complete it without asking questions, and short enough to be reviewed in a minute.

```markdown
### KO-nnn · Verb + what the person gets

**Module** `module` · **Size** S | M | L · **Status** To do · **Depends on** KO-…

**Screens**: `FinBoardName` (state), `FinBoardNameSombre`, `FinMarie…` (client view)

**Why**: one sentence, from the person's point of view.

**To build**
- The behaviour, step by step, with the exact texts from the mockups (in French, quoted).

**Acceptance criteria**
- Given …, when …, then …  (one test per criterion)

**States to cover**: empty, loading, error, insufficient permissions, dark, phone when relevant.

**Operations**: `module.verb` (permission `module.write`, effect read | write | irreversible).

**Data**: tables, spec element kinds, migrations.

**Out of scope**: what is left to another ticket.
```

## Sizes

| Size | Duration | Beyond that |
| --- | --- | --- |
| S | half a day at most | — |
| M | one day at most | — |
| L | two days at most | split the ticket |

## Definition of done

The same for every ticket:

1. Each acceptance criterion has its test, and CI is green (`pnpm build && pnpm typecheck && pnpm lint && pnpm test`).
2. The built screen is compared with its boards by the screen comparison bench (`e2e/`): no drift reported beyond
   4 px, in light and dark mode, on desktop and on phone when the board exists.
   Where a board predates an interface rule, the rule wins and the gap is reported, never hidden: windows follow
   "one window, one block" ([ux-rules](../guides/ux-rules.md#one-window-one-block)) even though the `Fin*` boards
   still draw a floating left bar, and content takes the window's whole width even though the boards cap it; the moved
   parts are `drift` regions with `"ticket": "one-window-rule"` or `"full-width-rule"`, listed in
   the pull request.
3. Every added operation is available on screen, over MCP and to the Koklo agent (parity test green).
4. No hard-coded text in `ui/`: everything goes through the module's message catalog, in French and English.
5. The module's README lists its operations and its reference screens.
6. Empty, loading and error states exist and use `@koklo/ui` components.
7. Code, comments and docs are in English.
