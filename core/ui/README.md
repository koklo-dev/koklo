# @koklo/ui

Design tokens and base components shared by every Koklo app, community apps included. Using them is how an app
follows the [interface rules](../../docs/guides/ux-rules.md).

## Use

```ts
import "@koklo/ui/styles.css"; // once, at the root of the app: tokens, fonts, component styles
import { Button, Pagination, Table } from "@koklo/ui";
```

- **Themes.** Tokens are CSS custom properties (`--ko-*`) written with `light-dark()`. The shell sets
  `data-theme="light" | "dark" | "system"` on the document; any subtree can force a mode the same way (`/dev/ui` shows
  both side by side). Text pairs stay at 4.5:1 or more in both modes (`test/contrast.test.ts`).
  A host app must ship `light-dark()` as written: lowering it for older browsers (Vite's default `build.cssTarget`)
  resolves every token on `:root`, where it becomes invalid, and surfaces turn transparent. `apps/web` targets
  browsers that support it (Chrome and Edge 123, Firefox 120, Safari 17.5).
- **Texts.** Components never write text of their own: labels, accessible names and formatted strings ("11–20 sur 24")
  come in as props, from the message catalogs (KO-013).
- **Colours.** Purple is Koklo's (`variant="koklo"`); a person's actions are ink (`variant="primary"`). Each app picks
  one of `APP_COLORS`.
- **Layout.** CSS logical properties only (ADR 0007): the Biome plugins in `core/config/biome-plugins` refuse physical
  properties in CSS and in React style objects.
- **Motion.** Every animation and transition stops under `prefers-reduced-motion` (`src/styles/motion.css`, checked by
  `test/styles.test.ts`).
- **Accessibility.** Dialog, menu, tabs and segmented choice are built on Radix primitives (focus trap, roving focus,
  Escape, focus return). Menus are not modal, so nothing focusable is hidden from screen readers. Icon buttons
  require a label. Every control shows the `--ko-ring` focus ring on keyboard focus, in light and dark mode.
  `LiveAnnouncer` holds one polite live region for the app, `useAnnounce()` says a text through it, and
  `StreamedText` shows an answer as it streams and says it once, whole, when complete (KO-025).

## Components

`Button`, `IconButton`, `Icon`, `AppTile`, `Badge` (New, Changed, Retired), `Table` (clickable rows, Version column),
`Pagination` with `paginate` and `usePagination` (10 per page, at most 7 page numbers), `SearchField` ("/" shortcut),
`SearchNoResults`, `EmptyState`, `ErrorState`, `Skeleton` and `SkeletonList`, `ProposalCard`, `ProposalDialog` (the shared "Propose with Koklo" window, KO-208), `ConfirmDialog`, `Tabs`
(underlined or segmented, such as Fiche / YAML), `Segmented`, `Menu`.

A deliverable's pages (KO-1303): `DeliverableHeader`, `DeliverableStatus`, `DeliverableGroups`, `DeliverableItems`,
`DeliverableSheet`, `DeliverableCode`, `DeliverableViewSwitch` and `DeliverableSectionPicker`; `DeliverableWindow` of
`@koklo/shell` puts them together.

Formats (KO-023): `FormatProvider` sets the reader's locale and time zone; `useFormat()` returns the formatters of
`@koklo/kit/format` (the same as `ctx.format` on the server); `DateTime`, `RelativeTime` (exact date in its tooltip),
`Money` (minor units and ISO 4217 code) and `Duration` render them in `<time>` or `<span>`.

Run `pnpm dev` and open `/dev/ui` in the web app to see each of them in light and dark mode.
