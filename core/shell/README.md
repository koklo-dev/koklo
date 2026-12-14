# @koklo/shell

The desktop every module plugs into (KO-010, boards FinBarres, FinPleinEcran*, FinBureau*): pages of tiles and widget
slots, a fixed dock, floating top and left bars, and the apps' windows. It knows no app by name: it reads the enabled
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
  windows={{ w: search.w, f: search.f }} // open windows live in the URL
  onWindowsChange={(next) => navigate({ search: (prev) => ({ ...prev, ...next }) })}
  personId={me.user.id} // window positions are remembered per person
  settingsApp="settings"
  breadcrumb={[organizationCrumb, projectCrumb]}
  topBarEnd={<SyncIndicator />}
/>;
```

- **Pages.** `desktop: { page: "journey" | "more", order }` in a manifest places a tile; journey apps are also the
  middle of the dock (Koklo, Desktop | journey | Settings).
- **Windows.** Open, move, resize, full screen (green), minimize to the dock (yellow), close (red). Which windows are
  open is in the URL (`w`, `f`); positions, size, full screen and minimized are kept per person in `localStorage`
  until the API stores desktop preferences.
- **Full screen.** The bars and the dock hide in the edges; they come back when the pointer is within 8 px of their
  edge or when keyboard focus reaches them, and stay as they are while a panel is open (`useShell().openPanel`).
- **Screens.** A route's or widget's file exports its component as `default`; it gets `AppWindowProps` or
  `WidgetProps`, and `useShell()` opens apps and panels.

Run `pnpm dev` in `apps/web` and open `/dev/shell` (add `?theme=dark`) to see the desktop fed by demo modules.
