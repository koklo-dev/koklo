# @koklo/shell

The desktop every module plugs into (KO-010, boards FinBarres, FinPleinEcran*, FinBureau*): pages of tiles and widget
slots, a fixed dock, a floating top bar, and the apps' windows, each one block with its sidebar and contextual pane. It knows no app by name: it reads the enabled
modules' manifests (`defineApp`, `defineWidget` from `@koklo/kit`).

## Use

```tsx
import "@koklo/ui/styles.css";
import "@koklo/shell/styles.css";
import { Shell } from "@koklo/shell";

<Shell
  locale={locale}
  modules={enabledModules}
  translate={translate} // the modules' message keys, in the reader's language
  happened={(event) => project.events.has(event)} // apps wait on their coming-up screen until then
  windows={{ w: search.w, f: search.f }} // open windows live in the URL
  onWindowsChange={(next) => navigate({ search: (prev) => ({ ...prev, ...next }) })}
  personId={me.user.id} // window positions are remembered per person
  settingsApp="settings"
  breadcrumb={[organizationCrumb, projectCrumb]}
  sync={{ status, onRetry, conflictsApp: "sync" }} // the open project's `sync.status`; "Show" opens conflictsApp
  notifications={bell} // items rendered in the reader's language, unread count, the one that just arrived
  account={me} // the avatar's quick actions; kind "client" drops Organization and My agents
  search={searchModules} // the modules' `search` results; apps and "Ask Koklo" are added by the shell
  searchScope={project.name}
  theme={appearance}
  onThemeChange={setAppearance}
  connection={connection} // "lost" shows the connection banner until the host reaches its API again
/>;
```

- **Pages.** `desktop: { page: "journey" | "more" | "organization" | "hidden", order }` in a manifest places a tile;
  journey apps are also the middle of the dock (Koklo, Desktop | journey | Settings). `organization` is the
  organization's desktop (KO-105, boards FinOrg*): its widgets, the host's `projects` as icons with the "Nouveau
  projet" tile, and its apps in the dock only (Team, Agents, Activity | Settings). `hidden` apps have no tile and no
  dock icon; a button, the search or a notification opens them.
- **Windows: one window, one block** (22/12/2026, [ux-rules](../../docs/guides/ux-rules.md#one-window-one-block)). The
  app's sidebar (its manifest's `sidebar`, with the host's `appInfo`) is the start column of its window; a screen's
  contextual panel goes in the end column with `<WindowPane>`. Koklo is never part of a window: it always floats. The lights are
  20 px and carry their glyph (arrows, minus, cross, Koklo's k).
- **Windows.** Open, move, resize, full screen (green), minimize to the dock (yellow), close (red). Which windows are
  open is in the URL (`w`, `f`); positions, size, full screen and minimized are kept per person in `localStorage`
  until the API stores desktop preferences.
- **Full screen.** The top bar and the dock hide in the edges (the sidebar stays in the window); they come back when the pointer is within 8 px of their
  edge or when keyboard focus reaches them, and stay as they are while a panel is open (`useShell().openPanel`).
- **Search ⌘K** (FinRecherche). ⌘K / Ctrl+K or the button after the breadcrumb: the matching apps, then one group
  per module that answered its `search` operation (`defineSearch`), then "Ask Koklo". Arrow keys choose, Enter opens
  the result's app at its path, Escape closes and gives focus back.
- **Notifications** (FinNotifications, FinToast). The bell counts unread ones; its panel lists them newest first
  with "Mark all as read" and "Older". A new one shows a banner for a few seconds, never under Do not disturb.
- **Quick actions** (FinActionsRapides, FinActionsRapidesMarie). The avatar opens four blocks: who; Do not disturb and
  light / dark; the organizations (team only); Settings ⌘, / My agents / Sign out (a client: My account / Sign out).
  Under Do not disturb a moon sits on the avatar and the bell is paused.
- **Right-click on the desktop** (FinMenuBureau). Change wallpaper opens Settings at `/appearance`; then Settings
  (My account for a client). Every panel and menu closes with Escape and gives focus back to its opener.
- **A deliverable's window** (KO-1303). `DeliverableWindow` draws any deliverable declared with `defineDeliverable`:
  its sections in the window's sidebar with their counts and the open section's groups, the trail, a section's groups,
  a group's items 8 a page, an item's sheet and its exact YAML, the search, the frozen state, and its loading, failure,
  empty and forbidden states; a narrow window gets a section picker. A module gives a `defineDeliverableView` (icons,
  titles, columns, as message keys), `t={useDeliverableTranslate(messages)}`, the `kinds` it draws (`diagram`,
  `summary`), and declares `routes: deliverableRoutes(screen)` with `dynamicSidebar: true`.
- **Coming up** (KO-012, FinIdeeAppAVenir). No padlocks: an app whose module declares `availableWhen` opens, until
  its steps' events have happened (`happened`, given by the host), on a shared screen that says what it will be for,
  what is needed first, and opens the app that unlocks it (`unlockedBy` and `action`; leave both out when no app does, as
  for the organization's apps that arrive with a later release: the screen then has no button). Its window's sidebar shows the
  stage ("Après l’idée") and Home.
- **Sync with git** (KO-019). `sync` puts the open project's state first in the top bar's end island: a dot and a
  sentence (conflicts to resolve, blocked, retrying in N s, syncing, saved, up to date with the last commit as a link),
  "Retry" after a failure (`onRetry`) and "Show" when conflicts wait, which opens `conflictsApp`. That app's window
  renders `<ConflictList conflicts onResolve />`: each item, field by field, with "Keep Koklo" and "Keep GitHub".
- **Keyboard and screen readers** (KO-025). Tab goes "Skip to content" → top bar → desktop or windows (sidebar, then content) →
  dock. A window that opens takes focus; when it closes or goes to the dock, focus goes back to the tile or dock
  button that opened it (else the window now in front, else the desktop). ⌘K search, ⌘J Koklo, ⌘, Settings,
  Ctrl+` the next window (Ctrl+Shift+` the previous one; ⌘` belongs to macOS), Escape closes the panel on top.
- **Koklo's four views** (KO-206, KO-207, KO-209). The side panel, enlarged over the desktop, a small window in a corner,
  or beside the window in front (the purple light, Ctrl+Shift+L / ⌘⇧L): one at a time, given to the `koklo` render
  prop as `panel.mode`. The mode and the corner are kept per person. Beside, the window is drawn in the room the
  panel leaves, 20 px from it, since Koklo floats (its own placement is untouched, so closing Koklo gives back its exact frame) and Koklo follows the
  window brought to the front. A docked Koklo (small or beside) is not closed by a global key: Escape closes it only
  from inside Koklo, and ⌘K opens search over it, Koklo coming back when search closes.
  Banners are said through one polite live region (`LiveAnnouncer`of`@koklo/ui`); Koklo's streamed answers use
  `StreamedText`, said once complete. Every control shows the focus ring (`--ko-ring`) on keyboard focus only.
- **Failures** (KO-028, FinComposants). Each window and each widget has its own error boundary: a screen that throws
  (or whose code cannot load) shows the shared error state ("Recharger l’app", "Code : 7F3A-21C9") in its window or
  slot only, and the rest of the desktop keeps working. The code is the failed request's correlation id when the
  error came from a request (`requestIdOf` of `@koklo/kit`), else a new id written to the console with the error.
  `connection="lost"` shows "Connexion perdue, nouvelle tentative…" under the top bar; windows stay mounted, so what
  a person was typing is kept.
- **Screens.** A route's or widget's file exports its component as `default`; it gets `AppWindowProps` or
  `WidgetProps`, and `useShell()` opens apps and panels.

Run `pnpm dev` in `apps/web` and open `/dev/shell` (add `?theme=dark`, or `?stage=idee` for a project whose idea is
not published yet) to see the desktop fed by demo modules.
