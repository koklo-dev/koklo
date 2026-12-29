import { type AnyModule, type Translate, textDirection } from "@koklo/kit";
import { cx, FormatProvider, LayerProvider, LiveAnnouncer, useAnnounce } from "@koklo/ui";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBarReveal } from "../hooks/use-bar-reveal.ts";
import { useDesktopWindows } from "../hooks/use-desktop-windows.ts";
import { contentOf, useKeyboardFocus } from "../hooks/use-keyboard-focus.ts";
import { useKokloLayout } from "../hooks/use-koklo-layout.ts";
import { useViewport } from "../hooks/use-viewport.ts";
import { shellMessagesFor } from "../i18n.ts";
import { type ModuleHost, ModuleHostProvider } from "../module-host.tsx";
import { ShellContext, type ShellInternals, useShellInternals } from "../shell-context.tsx";
import { pageOrStart, startPath } from "../state/app-routes.ts";
import { pendingStep } from "../state/coming-up.ts";
import { type DesktopApp, desktopCatalog } from "../state/desktop-catalog.ts";
import type { KokloView } from "../state/koklo-window.ts";
import {
  fullScreenHintKey,
  type KeyValueStorage,
  readFlag,
  writeFlag,
} from "../state/placement-storage.ts";
import { isBesideChord, isEditable } from "../state/shortcuts.ts";
import { besideFits, type WindowsParams } from "../state/window-state.ts";
import type {
  Crumb,
  KokloPanelApi,
  KokloPanelContext,
  NavigateOptions,
  ShellAccount,
  ShellAppInfo,
  ShellAppStatus,
  ShellClientDesktop,
  ShellNotifications,
  ShellProjects,
  ShellSearch,
  ShellSync,
} from "../types.ts";
import { AppWindow } from "./app-window.tsx";
import { ClientDesktopView } from "./client-desktop.tsx";
import { ConnectionBanner } from "./connection-banner.tsx";
import type { DesktopMenuActions } from "./desktop-menu.tsx";
import { DesktopPages } from "./desktop-pages.tsx";
import { Dock } from "./dock.tsx";
import { FolderLayer } from "./folder.tsx";
import { FullScreenHint, KokloBubble } from "./full-screen-hint.tsx";
import { KokloPanel } from "./koklo-panel.tsx";
import { NotificationBanner, NotificationBell } from "./notifications.tsx";
import { type Appearance, QuickActions } from "./quick-actions.tsx";
import { SearchPalette } from "./search-palette.tsx";
import { SyncIndicator } from "./sync-indicator.tsx";
import { TopBar } from "./top-bar.tsx";
import type { WindowKokloPage } from "./window-koklo.tsx";

export interface ShellProps {
  /** The reader's locale (ADR 0007): the shell's texts and the layout direction follow it. */
  locale: string;
  /**
   * The reader's IANA time zone (ADR 0007): dates on the desktop and in the windows (`useFormat()`) follow it. The
   * browser's by default.
   */
  timeZone?: string;
  /** The enabled modules: their apps and widgets are the desktop's content. */
  modules: readonly AnyModule[];
  /** Translates the modules' message keys (titles, sidebar labels) in the reader's locale. */
  translate: Translate;
  /** Whether the person holds a permission; apps and widgets they cannot use are left out. */
  can?: (permission: string) => boolean;
  /**
   * Whether an event (`idea.published`) has happened in the project. An app whose module declares `availableWhen`
   * opens on its coming-up screen until its steps' events have happened (KO-012). Every app is available when left
   * out.
   */
  happened?: (event: string) => boolean;
  /** Open windows as in the URL (`w`, `f`); the host keeps them there. */
  windows: WindowsParams;
  onWindowsChange(next: WindowsParams, options?: NavigateOptions): void;
  /** Window positions are remembered for this person. */
  personId: string;
  /** Where positions are remembered; the browser's localStorage by default, `null` for nowhere. */
  storage?: KeyValueStorage | null;
  /** The app fixed at the end of the dock. */
  settingsApp?: string;
  breadcrumb?: readonly Crumb[];
  /** The open project's sync with git (KO-019), first in the top bar's end island; none without a project. */
  sync?: ShellSync;
  /** What the host adds to the top bar's end island, after the sync state and before the bell and the avatar. */
  topBarEnd?: ReactNode;
  /** The bell, its panel and the banner (KO-011). */
  notifications?: ShellNotifications;
  /** The person signed in: the avatar and its quick actions (KO-011). */
  account?: ShellAccount;
  /** The modules' results of search ⌘K; the apps and "Ask Koklo" are always there (KO-011). */
  search?: ShellSearch;
  /** Where search looks, for its placeholder ("Portail de réservation"). */
  searchScope?: string;
  /**
   * Where each app stands in the open project, by app key: its line under the app in search ⌘K, and the apps search
   * suggests when the query names none (`current`). The project desktop gives it (KO-107); no line without a project.
   */
  appStatus?: Readonly<Record<string, ShellAppStatus>>;
  /** What the window's sidebar adds to an app, by app key: a subtitle under its name and counts on its sections (KO-107). */
  appInfo?: Readonly<Record<string, ShellAppInfo>>;
  /** What the desktop's right-click menu offers besides the wallpaper and Settings (FinMenuBureau). */
  desktopMenu?: DesktopMenuActions;
  /**
   * The organization's projects as icons and the "Nouveau projet" tile, on the page of the `organization` modules
   * (KO-105); none on a project's desktop.
   */
  projects?: ShellProjects;
  /**
   * A client's desktop (KO-306): in place of the pages and the dots, one page that tells her where her project stands.
   * Her apps are the modules given to the shell; the dock holds those and no Settings tile (My account is in the
   * quick actions).
   */
  clientDesktop?: ShellClientDesktop;
  /**
   * Koklo's panel content, opened from the dock. A function gets what the panel knows of the desktop (which app and
   * page are open, whether it is full screen) to give the conversation its context (KO-206).
   */
  koklo?: ReactNode | ((panel: KokloPanelApi) => ReactNode);
  theme?: "light" | "dark" | "system";
  /** Light or dark, chosen in the quick actions; the host keeps it and gives it back as `theme`. */
  onThemeChange?: (theme: Appearance) => void;
  /**
   * Whether the host reaches its API (KO-028): `lost` shows "Connexion perdue, nouvelle tentative…" until it is back.
   * The host retries by itself; windows stay open meanwhile.
   */
  connection?: "online" | "lost";
  /** What module windows ask of the host: the open project and the operations (`useModuleHost`). */
  host?: ModuleHost;
  /** Layers over the desktop (search, banners), rendered inside the shell so they can use `useShell`. */
  children?: ReactNode;
}

function browserStorage(): KeyValueStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * The folder app open over the desktop (`App.folder`), and the focus around it: it is given back to what opened it,
 * or to the app's tile when that is gone (search, a deep link).
 */
function useFolder(layer: HTMLElement | null, projectId: string | undefined) {
  const [open, setOpen] = useState<{ key: string; projectId: string | undefined } | null>(null);
  const opener = useRef<HTMLElement | undefined>(undefined);
  const restore = useRef<string | null>(null);
  // Another project's folder is another folder: it closes with the project.
  const key = open && open.projectId === projectId ? open.key : undefined;
  useEffect(() => {
    const closed = restore.current;
    if (!closed || key || !layer) return;
    restore.current = null;
    const from = opener.current;
    const target =
      from?.isConnected && from.closest("[inert]") === null
        ? from
        : layer.querySelector<HTMLElement>(`.ko-shell-grid__app[data-app="${closed}"]`);
    (target ?? contentOf(layer))?.focus({ preventScroll: true });
  });
  return {
    key,
    opener: () => opener.current,
    show(next: string) {
      const active = document.activeElement;
      // Opened again from inside itself, it keeps what first opened it.
      if (!key && active instanceof HTMLElement && active !== document.body)
        opener.current = active;
      setOpen({ key: next, projectId });
    },
    close() {
      if (!key) return;
      restore.current = key;
      setOpen(null);
    },
    /** Closes without giving focus back: what closed it takes the focus. */
    drop() {
      setOpen(null);
    },
  };
}

function useShellState(props: ShellProps) {
  const direction = textDirection(props.locale);
  const m = useMemo(() => shellMessagesFor(props.locale), [props.locale]);
  const catalog = useMemo(
    () => desktopCatalog(props.modules, props.can ? { can: props.can } : {}),
    [props.modules, props.can],
  );
  const happened = props.happened;
  /** A folder app opens over the desktop, not in a window; before its stage, its window says what it waits for. */
  const isFolder = useCallback(
    (entry: DesktopApp) =>
      (entry.app.folder?.length ?? 0) > 0 && pendingStep(entry.module, happened) === undefined,
    [happened],
  );
  const isKnown = useCallback(
    (key: string) => {
      const entry = catalog.find(key);
      return entry !== undefined && !isFolder(entry);
    },
    [catalog, isFolder],
  );
  const storage = props.storage === null ? undefined : (props.storage ?? browserStorage());
  const viewport = useViewport();
  // The page of each window. A ref too, so the address written in the same event already holds the new one.
  const [paths, setPaths] = useState<Readonly<Record<string, string>>>({});
  const pathsNow = useRef(paths);
  pathsNow.current = paths;
  const inUrl = (key: string) => catalog.find(key)?.app.pathInUrl === true;
  const windows = useDesktopWindows({
    ...props,
    isKnown,
    storage,
    viewport,
    direction,
    pathOf: (key) => (inUrl(key) ? pathsNow.current[key] : undefined),
  });
  // The address decides for the window in front: a link opens its page, and the browser's back button goes back.
  const urlKey = windows.state.focused;
  const urlPath = props.windows.at;
  const urlKept = urlKey !== undefined && inUrl(urlKey);
  useEffect(() => {
    const entry = urlKept ? catalog.find(urlKey) : undefined;
    if (!entry) return;
    const next = pageOrStart(entry.app, urlPath);
    setPaths((all) =>
      all[urlKey as string] === next ? all : { ...all, [urlKey as string]: next },
    );
  }, [catalog, urlKept, urlKey, urlPath]);
  const [panel, setPanel] = useState<string | null>(null);
  // A docked Koklo (small or beside) stays on the desktop under a panel that opens over it (search, the bell): it is
  // not closed by them, and comes back when that panel closes.
  const [behind, setBehind] = useState(false);
  const koklo = useKokloLayout(storage, props.personId);
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  // An app with no tile (Project info) is opened by the project's name in the top bar; restored from the dock, its
  // window has no dock button to give focus back to when it closes, so focus returns to that name.
  const focus = useKeyboardFocus(layer, (key) =>
    catalog.find(key)?.page === "hidden"
      ? (layer?.ownerDocument.querySelector<HTMLElement>(".ko-shell-top-bar [data-crumb-strong]") ??
        undefined)
      : undefined,
  );
  const folder = useFolder(layer, props.host?.projectId);
  const front = windows.front ? catalog.find(windows.front) : undefined;
  const fullScreen = front ? windows.placement(front.key).fullScreen : false;
  /** An app in front empties the desktop behind it, as on the boards (FinBarres). */
  const windowShown = windows.state.order.some(
    (key) => catalog.find(key) !== undefined && !windows.placement(key).minimized,
  );
  // Popovers and search freeze the bars; Koklo's side panel does not, so a bar can come back beside it
  // (FinPleinEcranKoklo).
  const kokloShown = panel === "koklo" || behind;
  // Beside the window in front: it follows the front window, and falls back to the side panel when no window is
  // there or the screen is too small to leave the window room.
  // The light stays pressed while Koklo is set beside the window, also where it falls back to the side panel, so the
  // light can still turn it off.
  const besideSetKey = koklo.view === "beside" && kokloShown && front ? front.key : undefined;
  const besideKey = besideSetKey && besideFits(viewport) ? besideSetKey : undefined;
  const kokloView: KokloView =
    koklo.view === "beside" && !(front && besideFits(viewport)) ? "panel" : koklo.view;
  const kokloDocked = kokloShown && (kokloView === "small" || kokloView === "beside");
  const reveal = useBarReveal({
    active: fullScreen,
    frozen: panel !== null && panel !== "koklo",
  });
  // What each window's page tells Koklo (KO-505), by window.
  const [kokloPages, setKokloPages] = useState<Readonly<Record<string, WindowKokloPage>>>({});
  const setKokloPage = useCallback((key: string, page: WindowKokloPage | undefined) => {
    setKokloPages((all) => {
      if (page) return { ...all, [key]: page };
      if (!(key in all)) return all;
      const { [key]: _gone, ...rest } = all;
      return rest;
    });
  }, []);
  const pathOf = (key: string) => {
    const entry = catalog.find(key);
    if (entry && key === urlKey && urlKept) return pageOrStart(entry.app, urlPath);
    return paths[key] ?? (entry ? startPath(entry.app) : "/");
  };
  const navigate = (key: string, path: string, options?: NavigateOptions) => {
    pathsNow.current = { ...pathsNow.current, [key]: path };
    setPaths((all) => ({ ...all, [key]: path }));
    if (key === urlKey && urlKept) windows.remember(options);
  };
  const internals: ShellInternals = {
    m,
    t: props.translate,
    catalog,
    direction,
    locale: props.locale,
    layer,
    settingsApp:
      props.settingsApp && catalog.find(props.settingsApp) ? props.settingsApp : undefined,
    hasApp: (key) => catalog.find(key) !== undefined,
    openApp: (key, path) => {
      const entry = catalog.find(key);
      if (entry && isFolder(entry)) {
        folder.show(key);
        return;
      }
      if (path !== undefined && entry) navigate(key, path);
      // Opened from a folder, the window gives focus back to what opened the folder.
      if (entry) focus.opening(key, folder.key ? folder.opener() : undefined);
      folder.drop();
      windows.open(key);
    },
    closeApp: (key) => {
      focus.leaving(key);
      windows.close(key);
    },
    comingUp: (entry) => pendingStep(entry.module, props.happened),
    showDesktop: () => {
      folder.close();
      windows.showDesktop();
    },
    panel,
    openPanel: (id) => {
      if (id === "koklo") {
        if (!kokloShown) koklo.rest();
        setBehind(false);
      } else if (kokloShown && !behind) {
        // Docked, Koklo waits under the panel; enlarged or a side panel, it gives way to it.
        if (kokloDocked) setBehind(true);
        else koklo.rest();
      }
      setPanel(id);
    },
    closePanel: () => {
      setPanel(behind && panel !== "koklo" ? "koklo" : null);
      setBehind(false);
    },
    kokloShown,
    closeKoklo: () => {
      koklo.rest();
      setBehind(false);
      setPanel((current) => (current === "koklo" ? null : current));
    },
  };
  /** The purple light: Koklo beside this window, or, pressed again, back as it was with the window's own frame. */
  const toggleBeside = (key: string) => {
    if (besideSetKey === key) {
      // The mode is saved first: `closeKoklo` then goes back to the panel, not to a stale `beside`.
      koklo.setMode("panel");
      internals.closeKoklo();
      return;
    }
    windows.focus(key);
    internals.openPanel("koklo");
    koklo.setMode("beside");
  };
  return {
    internals,
    folder: {
      entry: folder.key ? catalog.find(folder.key) : undefined,
      close: folder.close,
      drop: folder.drop,
    },
    focus,
    windows,
    front,
    fullScreen,
    windowShown,
    reveal,
    viewport,
    storage,
    koklo: {
      ...koklo,
      shown: kokloShown,
      view: kokloView,
      docked: kokloDocked,
      besideKey,
      besideSetKey,
      toggleBeside,
    },
    pathOf,
    navigate,
    setLayer,
    kokloPages,
    setKokloPage,
  };
}

type ShellState = ReturnType<typeof useShellState>;

function Windows({
  state,
  inert,
  appInfo,
}: {
  state: ShellState;
  inert: boolean;
  appInfo: ShellProps["appInfo"];
}) {
  const { internals, windows, viewport, pathOf, navigate, focus, koklo } = state;
  return windows.state.order.map((key, index) => {
    const entry = internals.catalog.find(key);
    const placement = windows.placement(key);
    if (!entry || placement.minimized) return null;
    return (
      <AppWindow
        key={key}
        entry={entry}
        placement={placement}
        z={10 + index}
        focused={key === windows.front}
        path={pathOf(key)}
        info={appInfo?.[key]}
        viewport={viewport}
        onFocus={() => windows.focus(key)}
        onClose={() => internals.closeApp(key)}
        onMinimize={() => {
          focus.leaving(key);
          windows.minimize(key);
        }}
        onToggleFullScreen={() => windows.toggleFullScreen(key)}
        kokloBeside={koklo.besideSetKey === key}
        kokloDocked={koklo.besideKey === key}
        kokloDocking={koklo.besideKey !== undefined}
        inert={inert}
        onKoklo={() => koklo.toggleBeside(key)}
        onKokloPage={(page) => state.setKokloPage(key, page)}
        onFrame={(frame) => windows.setFrame(key, frame)}
        onNavigate={(path, options) => navigate(key, path, options)}
      />
    );
  });
}

const appearanceOf = (theme: ShellProps["theme"]): Appearance =>
  theme === "dark" ||
  (theme === "system" &&
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches)
    ? "dark"
    : "light";

/** Sync state, then the bell and the avatar (FinNotifications, FinActionsRapides). */
function TopBarEnd({ state, props }: { state: ShellState; props: ShellProps }) {
  const { panel, openPanel, closePanel } = state.internals;
  const toggle = (id: string) => (open: boolean) => (open ? openPanel(id) : closePanel());
  if (!props.sync && !props.topBarEnd && !props.notifications && !props.account) return null;
  return (
    <>
      {props.sync ? <SyncIndicator sync={props.sync} /> : null}
      {props.topBarEnd}
      {props.notifications ? (
        <NotificationBell
          notifications={props.notifications}
          doNotDisturb={props.account?.doNotDisturb ?? false}
          doNotDisturbUntil={props.account?.doNotDisturbUntil}
          open={panel === "notifications"}
          onOpenChange={toggle("notifications")}
        />
      ) : null}
      {props.account ? (
        <QuickActions
          account={props.account}
          appearance={appearanceOf(props.theme)}
          onAppearanceChange={props.onThemeChange}
          open={panel === "account"}
          onOpenChange={toggle("account")}
        />
      ) : null}
    </>
  );
}

/**
 * ⌘K (Ctrl+K) opens search, ⌘J (Ctrl+J) Koklo, ⌘⇧L (Ctrl+Shift+L) puts Koklo beside the window in front or, pressed
 * again, takes it away, ⌘, (Ctrl+,) Settings, wherever focus is (the beside chord is left to fields and dialogs). Ctrl+` brings the next window to the front
 * (Ctrl+Shift+` the previous one) and Escape closes Koklo's panel (KO-025); the other panels close on Escape
 * themselves.
 *
 * Koklo docked as a small window or beside a window (KO-207, KO-209) is something the person keeps working next to, so
 * a global shortcut never closes it by accident: Escape closes it only while focus is inside Koklo (in an app window
 * it belongs to the app: a field, a dialog), and ⌘K opens search over it instead of replacing it (the shell keeps
 * Koklo under the search and gives it back when search closes). The side panel and the enlarged panel stay modal
 * layers: Escape closes them from anywhere, and search takes their place.
 */
/** A dialog (the proposal dialog, a confirmation) holds the keyboard: a chord of the desktop waits for it to close. */
function modalOpen(target: EventTarget | null): boolean {
  const doc = target instanceof Node ? target.ownerDocument : document;
  return doc?.querySelector('[aria-modal="true"], dialog[open]') != null;
}

function useShortcuts(state: ShellState) {
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { internals, windows, focus, koklo, front } = latest.current;
      const { openPanel, closePanel, openApp, settingsApp, panel } = internals;
      const inKoklo = event.target instanceof Element && event.target.closest(".ko-shell-koklo");
      const { folder } = latest.current;
      // The folder is on top of the desktop: Escape closes it, unless search, a panel or Koklo has the keyboard.
      if (
        event.key === "Escape" &&
        folder.entry &&
        !event.defaultPrevented &&
        (panel === null || (panel === "koklo" && !inKoklo))
      ) {
        folder.close();
        return;
      }
      if (event.key === "Escape" && panel === "koklo" && !event.defaultPrevented) {
        if (inKoklo || !koklo.docked) internals.closeKoklo();
        return;
      }
      if (isBesideChord(event)) {
        // Left alone while the person types, or while search or a dialog is open over the desktop.
        if (isEditable(event.target) || panel === "search" || modalOpen(event.target)) return;
        event.preventDefault();
        if (front) koklo.toggleBeside(front.key);
        return;
      }
      // Ctrl on every platform: ⌘` belongs to macOS, which cycles the browser's own windows with it.
      if (event.ctrlKey && !event.metaKey && !event.altKey && event.code === "Backquote") {
        event.preventDefault();
        const front = windows.cycle(event.shiftKey);
        if (front) focus.focusWindow(front);
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        openPanel("search");
      } else if (event.key.toLowerCase() === "j") {
        event.preventDefault();
        openPanel("koklo");
      } else if (event.key === "," && settingsApp) {
        event.preventDefault();
        closePanel();
        openApp(settingsApp);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

/** The top bar: first in the Tab order, before the desktop and the windows (KO-025). */
function TopBars({ state, props }: { state: ShellState; props: ShellProps }) {
  const { internals, front, reveal } = state;
  return (
    <TopBar
      shown={reveal.shown("top")}
      handlers={reveal.handlers("top")}
      breadcrumb={props.breadcrumb ?? []}
      appTitle={front ? internals.t(front.app.title) : undefined}
      end={<TopBarEnd state={state} props={props} />}
      onHome={internals.showDesktop}
      onSearch={() => internals.openPanel("search")}
    />
  );
}

/** The dock: last in the Tab order, after the desktop and the windows (KO-025). */
function ShellDock({ state, props }: { state: ShellState; props: ShellProps }) {
  const { internals, windows, reveal } = state;
  const { catalog } = internals;
  const settings =
    props.settingsApp && !props.clientDesktop ? catalog.find(props.settingsApp) : undefined;
  // An app that has no tile of its own (Project info) has none in the dock while its window is up; minimized, it keeps
  // one so that it can be brought back (FinProjetPersonnes).
  const others = windows.state.order
    .map((key) => catalog.find(key))
    .filter(
      (entry) =>
        entry &&
        !catalog.dock.includes(entry) &&
        entry !== settings &&
        !(entry.page === "hidden" && !windows.placement(entry.key).minimized),
    );
  return (
    <Dock
      shown={reveal.shown("bottom")}
      handlers={reveal.handlers("bottom")}
      open={windows.state.order}
      others={others.filter((entry) => entry !== undefined)}
      settings={settings}
      kokloOpen={internals.kokloShown}
      onKoklo={() => (internals.kokloShown ? internals.closeKoklo() : internals.openPanel("koklo"))}
      onDesktop={() => {
        internals.closePanel();
        internals.closeKoklo();
        internals.showDesktop();
      }}
      onApp={internals.openApp}
    />
  );
}

/** "Skip to content": the first Tab stop, straight to the window in front, else to the desktop (KO-025). */
function SkipToContent({ layer }: { layer: HTMLElement | null }) {
  const { m } = useShellInternals();
  return (
    <button
      type="button"
      className="ko-shell-skip"
      onClick={() => contentOf(layer)?.focus({ preventScroll: true })}
    >
      {m["shell.desktop.skipToContent"]()}
    </button>
  );
}

/**
 * Each app's line on a project's desktop: the host's own, else the stage an app still waits for: the last step it
 * waits for, since that is when its work starts (FinBureauCadrage). Nothing without a project: the host gives no
 * status then.
 */
function useAppLines(props: ShellProps, state: ShellState) {
  const { catalog, t } = state.internals;
  const { appStatus: status, happened } = props;
  return useMemo(() => {
    if (!status) return undefined;
    const merged: Record<string, ShellAppStatus> = { ...status };
    for (const entry of catalog.apps) {
      const step = happened
        ? entry.module.availableWhen?.after.filter((one) => !happened(one.event)).at(-1)
        : undefined;
      if (step && !merged[entry.key]?.line) {
        merged[entry.key] = { ...merged[entry.key], line: t(step.stage) };
      }
    }
    return merged;
  }, [status, happened, catalog, t]);
}

/** Says, politely, that Koklo docks beside a window or follows another one to the front (KO-209). */
function BesideAnnouncer({ app }: { app: string | undefined }) {
  const { m } = useShellInternals();
  const announce = useAnnounce();
  const said = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (app && app !== said.current) announce(m["shell.koklo.besideAnnounce"]({ app }));
    said.current = app;
  }, [app, announce, m]);
  return null;
}

/** The desktop: pages of tiles and widgets, floating bars, the dock, and the apps' windows. */
export function Shell(props: ShellProps) {
  const state = useShellState(props);
  const appLines = useAppLines(props, state);
  const [page, setPage] = useState(0);
  const hintKey = fullScreenHintKey(props.personId);
  const [hintSeen, setHintSeen] = useState(() => readFlag(state.storage, hintKey));
  const { internals } = state;
  const { panel } = internals;
  const { koklo } = state;
  const open =
    state.front && !state.windows.placement(state.front.key).minimized ? state.front : undefined;
  const openPath = open ? state.pathOf(open.key) : null;
  const section = open?.app.sidebar.find((item) => item.route === openPath);
  // What the page itself told Koklo wins over the sidebar's entry (KO-505).
  const told = open ? state.kokloPages[open.key] : undefined;
  const kokloContext: KokloPanelContext = {
    app: open?.module.id ?? null,
    appTitle: open ? internals.t(open.app.title) : null,
    route: openPath,
    page: told?.title ?? (section ? internals.t(section.label) : null),
    ...(told?.subject ? { subject: told.subject } : {}),
  };
  const kokloWhere = open
    ? internals.m[koklo.view === "beside" ? "shell.koklo.whereBeside" : "shell.koklo.whereApp"]({
        app: internals.t(open.app.title),
      })
    : props.host?.projectId
      ? internals.m["shell.koklo.whereProject"]()
      : internals.m["shell.koklo.whereDesktop"]();
  useShortcuts(state);
  const quiet = props.account?.doNotDisturb ?? false;
  return (
    <ShellContext.Provider value={internals}>
      <ModuleHostProvider host={props.host}>
        <FormatProvider
          locale={props.locale}
          timeZone={props.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}
        >
          <div
            ref={state.setLayer}
            className={cx("ko-surface", "ko-shell", state.fullScreen && "is-full-screen")}
            data-theme={props.theme ?? "system"}
            dir={internals.direction}
          >
            <LayerProvider container={internals.layer}>
              <LiveAnnouncer>
                <SkipToContent layer={internals.layer} />
                <BesideAnnouncer
                  app={state.koklo.besideKey && open ? internals.t(open.app.title) : undefined}
                />
                <TopBars state={state} props={props} />
                {props.clientDesktop ? (
                  <ClientDesktopView
                    desktop={props.clientDesktop}
                    covered={state.windowShown}
                    status={appLines}
                  />
                ) : (
                  <DesktopPages
                    current={page}
                    onPage={setPage}
                    client={props.account?.kind === "client"}
                    covered={state.windowShown}
                    veiled={state.folder.entry !== undefined}
                    menu={props.desktopMenu}
                    projects={props.projects}
                    status={appLines}
                  />
                )}
                <Windows
                  state={state}
                  inert={koklo.shown && koklo.view === "expanded"}
                  appInfo={props.appInfo}
                />
                {state.folder.entry ? (
                  <FolderLayer
                    key={state.folder.entry.key}
                    entry={state.folder.entry}
                    onClose={state.folder.close}
                    onDrop={state.folder.drop}
                  />
                ) : null}
                <ShellDock state={state} props={props} />
                {koklo.shown ? (
                  <KokloPanel
                    where={kokloWhere}
                    view={koklo.view}
                    corner={koklo.corner}
                    onToggleExpanded={() =>
                      koklo.view === "expanded" ? koklo.rest() : koklo.expand()
                    }
                    onToggleSmall={() => koklo.setMode(koklo.view === "small" ? "panel" : "small")}
                    onCorner={koklo.setCorner}
                    onClose={internals.closeKoklo}
                  >
                    {typeof props.koklo === "function"
                      ? props.koklo({
                          mode: koklo.view,
                          expanded: koklo.view === "expanded",
                          context: kokloContext,
                          projectId: props.host?.projectId,
                        })
                      : props.koklo}
                  </KokloPanel>
                ) : null}
                {state.fullScreen && !state.reveal.shown("bottom") && !koklo.shown ? (
                  <KokloBubble onOpen={() => internals.openPanel("koklo")} />
                ) : null}
                {state.fullScreen && !hintSeen ? (
                  <FullScreenHint
                    onDismiss={() => {
                      writeFlag(state.storage, hintKey);
                      setHintSeen(true);
                    }}
                  />
                ) : null}
                {props.notifications && !quiet ? (
                  <NotificationBanner
                    notifications={props.notifications}
                    overWindow={state.windowShown}
                  />
                ) : null}
                <ConnectionBanner
                  lost={props.connection === "lost"}
                  overWindow={state.windowShown}
                />
                <SearchPalette
                  open={panel === "search"}
                  onOpenChange={(open) =>
                    open ? internals.openPanel("search") : internals.closePanel()
                  }
                  search={props.search}
                  scope={props.searchScope}
                  status={appLines}
                  onAskKoklo={() => internals.openPanel("koklo")}
                />
                {props.children}
              </LiveAnnouncer>
            </LayerProvider>
          </div>
        </FormatProvider>
      </ModuleHostProvider>
    </ShellContext.Provider>
  );
}
