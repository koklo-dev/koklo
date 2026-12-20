import { cx, SkeletonList } from "@koklo/ui";
import { type CSSProperties, Suspense } from "react";
import { type DragKind, useFrameDrag } from "../hooks/use-frame-drag.ts";
import { forgetComponent, lazyComponent } from "../lazy-component.ts";
import { useShellInternals } from "../shell-context.tsx";
import { resolveRoute } from "../state/app-routes.ts";
import type { DesktopApp } from "../state/desktop-catalog.ts";
import { BESIDE_SHORTCUT, platformOf } from "../state/shortcuts.ts";
import {
  BESIDE_RESERVE,
  besideFrame,
  type Frame,
  type Placement,
  type Size,
} from "../state/window-state.ts";
import type { AppWindowProps } from "../types.ts";
import { ComingUp } from "./coming-up.tsx";
import { WindowBoundary } from "./error-boundary.tsx";
import { ModuleTile } from "./module-tile.tsx";

export interface AppWindowFrameProps {
  entry: DesktopApp;
  placement: Placement;
  z: number;
  focused: boolean;
  path: string;
  viewport: Size;
  onFocus(): void;
  onClose(): void;
  onMinimize(): void;
  onToggleFullScreen(): void;
  /**
   * Koklo is set beside this window (KO-209): the purple light is pressed, also where the screen is too small to dock
   * and Koklo stays a side panel, so the light can still turn it off.
   */
  kokloBeside: boolean;
  /**
   * Koklo's panel stands beside this window: the window is drawn in the room that is left. Its own placement is not
   * touched, so closing Koklo gives back the exact previous frame.
   */
  kokloDocked: boolean;
  /**
   * Koklo is docked beside some window: any window that is not full screen is docked as soon as it comes to the
   * front, so none can start a move or a resize now.
   */
  kokloDocking: boolean;
  /** Koklo's full-screen panel covers the window: it takes no focus and no click until the panel shrinks. */
  inert?: boolean;
  onKoklo(): void;
  onFrame(frame: Frame): void;
  onNavigate(path: string): void;
}

function WindowBody({
  entry,
  path,
  onNavigate,
}: Pick<AppWindowFrameProps, "entry" | "path" | "onNavigate">) {
  const { t, comingUp } = useShellInternals();
  const step = comingUp(entry);
  if (step) return <ComingUp entry={entry} step={step} />;
  const matched = resolveRoute(entry.app, path);
  if (!matched) return null;
  const Screen = lazyComponent<AppWindowProps>(matched.route.load);
  return (
    <Suspense fallback={<SkeletonList label={t(entry.app.title)} />}>
      <Screen appKey={entry.key} path={path} params={matched.params} navigate={onNavigate} />
    </Suspense>
  );
}

/** Green, yellow, red, as in the mockups: full screen, minimize to the dock, close; then purple, Koklo beside. */
function TrafficLights(
  props: Pick<
    AppWindowFrameProps,
    "placement" | "onClose" | "onMinimize" | "onToggleFullScreen" | "kokloBeside" | "onKoklo"
  >,
) {
  const { m } = useShellInternals();
  const fullLabel = props.placement.fullScreen
    ? m["shell.window.exitFullScreen"]()
    : m["shell.window.enterFullScreen"]();
  const beside = props.kokloBeside
    ? m["shell.window.kokloBesideOff"]()
    : m["shell.window.kokloBeside"]();
  const light = (tone: string, label: string, onClick: () => void) => (
    <button
      type="button"
      className={`ko-shell-light ko-shell-light--${tone}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    />
  );
  return (
    <fieldset aria-label={m["shell.window.controls"]()} className="ko-shell-window__lights">
      {light("green", fullLabel, props.onToggleFullScreen)}
      {light("yellow", m["shell.window.minimize"](), props.onMinimize)}
      {light("red", m["shell.window.close"](), props.onClose)}
      <button
        type="button"
        className="ko-shell-light ko-shell-light--koklo"
        aria-label={beside}
        aria-pressed={props.kokloBeside}
        aria-keyshortcuts={BESIDE_SHORTCUT[platformOf()]}
        title={beside}
        onClick={props.onKoklo}
      />
    </fieldset>
  );
}

function WindowHeader(
  props: AppWindowFrameProps & {
    locked: boolean;
    onPointerHandlers: ReturnType<ReturnType<typeof useFrameDrag>["handlers"]>;
  },
) {
  const { t, comingUp } = useShellInternals();
  const { entry, placement, path } = props;
  const title = t(entry.app.title);
  // Before its stage, the window shows the app itself (FinIdeeAppAVenir).
  const section = comingUp(entry)
    ? undefined
    : entry.app.sidebar.find((item) => item.route === path);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: dragging the title bar is a pointer shortcut; its actions are also buttons.
    <header
      className="ko-shell-window__header"
      onDoubleClick={(event) => {
        if (!(event.target as HTMLElement).closest("button")) props.onToggleFullScreen();
      }}
      {...(placement.fullScreen || props.locked ? {} : props.onPointerHandlers)}
    >
      {placement.fullScreen ? (
        <span className="ko-shell-window__app">
          <ModuleTile
            color={entry.module.color}
            icon={entry.app.icon}
            folder={entry.app.folder}
            size={28}
            iconSize={16}
          />
          <span>{title}</span>
        </span>
      ) : null}
      {/* Where the window is in its app: the section open, else the app itself (FinBarres, FinPleinEcran). */}
      <h2 className="ko-shell-window__title">{section ? t(section.label) : title}</h2>
      <TrafficLights {...props} />
    </header>
  );
}

/** Physical sides each handle drags: the inline-end side is on the left in right-to-left languages. */
function handleKinds(direction: "ltr" | "rtl"): [string, DragKind][] {
  const end = direction === "rtl" ? { left: true } : { right: true };
  return [
    ["inline", end],
    ["block", { bottom: true }],
    ["corner", { ...end, bottom: true }],
  ];
}

export function AppWindow(props: AppWindowFrameProps) {
  const { t, direction } = useShellInternals();
  const { entry, placement } = props;
  // Beside Koklo the window is docked: drawn in the room left and not movable or resizable until Koklo goes. A window
  // in the background is about to be docked when pressed, so it is locked too: a drag started by that very press
  // would lose its release.
  const docked = props.kokloDocked && !placement.fullScreen;
  const locked = props.kokloDocking && !placement.fullScreen;
  const drag = useFrameDrag(placement, props.viewport, props.onFrame, locked);
  const frame = docked ? besideFrame(props.viewport, direction) : drag.frame;
  const style: CSSProperties = placement.fullScreen
    ? { zIndex: props.z, ...(props.kokloDocked ? { insetInlineEnd: BESIDE_RESERVE } : {}) }
    : {
        transform: `translate(${frame.x}px, ${frame.y}px)`,
        inlineSize: frame.width,
        blockSize: frame.height,
        zIndex: props.z,
      };
  return (
    <section
      aria-label={t(entry.app.title)}
      data-app={entry.key}
      inert={props.inert || undefined}
      // Focused when it opens, so the next Tab is inside it (KO-025).
      tabIndex={-1}
      className={cx(
        "ko-shell-window",
        props.focused && "is-focused",
        placement.fullScreen && "is-full-screen",
        props.kokloDocked && "is-beside",
        drag.dragging && "is-dragging",
      )}
      style={style}
      onPointerDownCapture={props.onFocus}
      onFocusCapture={props.onFocus}
    >
      <WindowHeader {...props} locked={locked} onPointerHandlers={drag.handlers("move")} />
      <div className="ko-shell-window__body">
        {/* A screen that throws shows the error state in its window only (KO-028). */}
        <WindowBoundary
          app={entry.key}
          title={t(entry.app.title)}
          onReload={() => {
            for (const route of entry.app.routes) forgetComponent(route.load);
          }}
        >
          <WindowBody entry={entry} path={props.path} onNavigate={props.onNavigate} />
        </WindowBoundary>
      </div>
      {placement.fullScreen || locked
        ? null
        : handleKinds(direction).map(([name, kind]) => (
            <span
              key={name}
              aria-hidden="true"
              className={`ko-shell-window__resize ko-shell-window__resize--${name}`}
              {...drag.handlers(kind)}
            />
          ))}
    </section>
  );
}
