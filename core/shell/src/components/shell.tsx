import { type AnyModule, type Translate, textDirection } from "@koklo/kit";
import { cx } from "@koklo/ui";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { useBarReveal } from "../hooks/use-bar-reveal.ts";
import { useDesktopWindows } from "../hooks/use-desktop-windows.ts";
import { useViewport } from "../hooks/use-viewport.ts";
import { shellMessagesFor } from "../i18n.ts";
import { ShellContext, type ShellInternals } from "../shell-context.tsx";
import { startPath } from "../state/app-routes.ts";
import { desktopCatalog } from "../state/desktop-catalog.ts";
import {
  fullScreenHintKey,
  type KeyValueStorage,
  readFlag,
  writeFlag,
} from "../state/placement-storage.ts";
import type { WindowsParams } from "../state/window-state.ts";
import type { Crumb } from "../types.ts";
import { AppWindow } from "./app-window.tsx";
import { DesktopPages } from "./desktop-pages.tsx";
import { Dock } from "./dock.tsx";
import { FullScreenHint } from "./full-screen-hint.tsx";
import { KokloPanel } from "./koklo-panel.tsx";
import { LeftBar } from "./left-bar.tsx";
import { TopBar } from "./top-bar.tsx";

export interface ShellProps {
  /** The reader's locale (ADR 0007): the shell's texts and the layout direction follow it. */
  locale: string;
  /** The enabled modules: their apps and widgets are the desktop's content. */
  modules: readonly AnyModule[];
  /** Translates the modules' message keys (titles, sidebar labels) in the reader's locale. */
  translate: Translate;
  /** Whether the person holds a permission; apps and widgets they cannot use are left out. */
  can?: (permission: string) => boolean;
  /** Open windows as in the URL (`w`, `f`); the host keeps them there. */
  windows: WindowsParams;
  onWindowsChange(next: WindowsParams): void;
  /** Window positions are remembered for this person. */
  personId: string;
  /** Where positions are remembered; the browser's localStorage by default, `null` for nowhere. */
  storage?: KeyValueStorage | null;
  /** The app fixed at the end of the dock. */
  settingsApp?: string;
  breadcrumb?: readonly Crumb[];
  /** The end of the top bar: sync state, notifications and avatar (KO-011). */
  topBarEnd?: ReactNode;
  /** Koklo's panel content, opened from the dock. */
  koklo?: ReactNode;
  theme?: "light" | "dark" | "system";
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

function useShellState(props: ShellProps) {
  const direction = textDirection(props.locale);
  const m = useMemo(() => shellMessagesFor(props.locale), [props.locale]);
  const catalog = useMemo(
    () => desktopCatalog(props.modules, props.can ? { can: props.can } : {}),
    [props.modules, props.can],
  );
  const isKnown = useCallback((key: string) => catalog.find(key) !== undefined, [catalog]);
  const storage = props.storage === null ? undefined : (props.storage ?? browserStorage());
  const viewport = useViewport();
  const windows = useDesktopWindows({ ...props, isKnown, storage, viewport, direction });
  const [panel, setPanel] = useState<string | null>(null);
  const [paths, setPaths] = useState<Readonly<Record<string, string>>>({});
  const front = windows.front ? catalog.find(windows.front) : undefined;
  const fullScreen = front ? windows.placement(front.key).fullScreen : false;
  const reveal = useBarReveal({ active: fullScreen, frozen: panel !== null, direction });
  const pathOf = (key: string) => {
    const entry = catalog.find(key);
    return paths[key] ?? (entry ? startPath(entry.app) : "/");
  };
  const navigate = (key: string, path: string) => setPaths((all) => ({ ...all, [key]: path }));
  const internals: ShellInternals = {
    m,
    t: props.translate,
    catalog,
    direction,
    openApp: windows.open,
    closeApp: windows.close,
    showDesktop: windows.showDesktop,
    panel,
    openPanel: setPanel,
    closePanel: () => setPanel(null),
  };
  return { internals, windows, front, fullScreen, reveal, viewport, storage, pathOf, navigate };
}

type ShellState = ReturnType<typeof useShellState>;

function Windows({ state }: { state: ShellState }) {
  const { internals, windows, viewport, pathOf, navigate } = state;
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
        viewport={viewport}
        onFocus={() => windows.focus(key)}
        onClose={() => windows.close(key)}
        onMinimize={() => windows.minimize(key)}
        onToggleFullScreen={() => windows.toggleFullScreen(key)}
        onFrame={(frame) => windows.setFrame(key, frame)}
        onNavigate={(path) => navigate(key, path)}
      />
    );
  });
}

function Bars({ state, props }: { state: ShellState; props: ShellProps }) {
  const { internals, windows, front, reveal, pathOf, navigate } = state;
  const { catalog, panel } = internals;
  const settings = props.settingsApp ? catalog.find(props.settingsApp) : undefined;
  const others = windows.state.order
    .map((key) => catalog.find(key))
    .filter((entry) => entry && entry.page !== "journey" && entry !== settings);
  return (
    <>
      <TopBar
        shown={reveal.shown("top")}
        handlers={reveal.handlers("top")}
        breadcrumb={props.breadcrumb ?? []}
        appTitle={front ? internals.t(front.app.title) : undefined}
        end={props.topBarEnd}
        onHome={internals.showDesktop}
      />
      {front && front.app.sidebar.length > 0 ? (
        <LeftBar
          shown={reveal.shown("start")}
          handlers={reveal.handlers("start")}
          entry={front}
          path={pathOf(front.key)}
          onNavigate={(path) => navigate(front.key, path)}
        />
      ) : null}
      <Dock
        shown={reveal.shown("bottom")}
        handlers={reveal.handlers("bottom")}
        open={windows.state.order}
        others={others.filter((entry) => entry !== undefined)}
        settings={settings}
        kokloOpen={panel === "koklo"}
        onKoklo={() => (panel === "koklo" ? internals.closePanel() : internals.openPanel("koklo"))}
        onDesktop={() => {
          internals.closePanel();
          internals.showDesktop();
        }}
        onApp={internals.openApp}
      />
    </>
  );
}

/** The desktop: pages of tiles and widgets, floating bars, the dock, and the apps' windows. */
export function Shell(props: ShellProps) {
  const state = useShellState(props);
  const [page, setPage] = useState(0);
  const hintKey = fullScreenHintKey(props.personId);
  const [hintSeen, setHintSeen] = useState(() => readFlag(state.storage, hintKey));
  const { internals } = state;
  const { panel } = internals;
  return (
    <ShellContext.Provider value={internals}>
      <div
        className={cx("ko-surface", "ko-shell", state.fullScreen && "is-full-screen")}
        data-theme={props.theme ?? "system"}
        dir={internals.direction}
      >
        <DesktopPages current={page} onPage={setPage} />
        <Windows state={state} />
        <Bars state={state} props={props} />
        {panel === "koklo" ? (
          <KokloPanel onClose={internals.closePanel}>{props.koklo}</KokloPanel>
        ) : null}
        {state.fullScreen && !hintSeen ? (
          <FullScreenHint
            onDismiss={() => {
              writeFlag(state.storage, hintKey);
              setHintSeen(true);
            }}
          />
        ) : null}
        {props.children}
      </div>
    </ShellContext.Provider>
  );
}
