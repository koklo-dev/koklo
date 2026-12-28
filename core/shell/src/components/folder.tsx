import { Skeleton } from "@koklo/ui";
import {
  createContext,
  type ReactNode,
  Suspense,
  useContext,
  useEffect,
  useId,
  useRef,
} from "react";
import { forgetComponent, lazyComponent } from "../lazy-component.ts";
import { useShellInternals } from "../shell-context.tsx";
import type { DesktopApp } from "../state/desktop-catalog.ts";
import type { AppWindowProps } from "../types.ts";
import { WindowBoundary } from "./error-boundary.tsx";
import { ModuleTile } from "./module-tile.tsx";

/** One thing a folder gathers: its tile, its name, the line under it, and the app a click opens. */
export interface FolderItem {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  /** `#rrggbb` of the tile. */
  readonly color: string;
  readonly line?: string;
  /** The line's colour: `muted` (the default), `text`, `green` when done, `koklo` when Koklo speaks. */
  readonly tone?: "muted" | "text" | "green" | "koklo" | undefined;
  /** The app keys it may open, the preferred one first: the first one on this desktop is opened. */
  readonly apps: readonly string[];
}

export interface FolderViewProps {
  readonly title: string;
  readonly items?: readonly FolderItem[];
  /** The sentence under the folder. */
  readonly footer?: string;
  /** In place of the items: the loading and error states. */
  readonly children?: ReactNode;
}

const FolderTitle = createContext<string | undefined>(undefined);

/** What a folder app's screen draws (`App.folder`): the title, the card of its items in four columns, and a sentence. */
export function FolderView({ title, items, footer, children }: FolderViewProps) {
  const { openApp, catalog } = useShellInternals();
  const titleId = useContext(FolderTitle);
  return (
    <>
      <h2 id={titleId} className="ko-shell-folder-view__title">
        {title}
      </h2>
      {items ? (
        <ul className="ko-shell-folder-view__card">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="ko-shell-folder-view__item"
                onClick={() => {
                  const app = item.apps.find((key) => catalog.find(key));
                  if (app) openApp(app);
                }}
              >
                <ModuleTile color={item.color} icon={item.icon} size={68} iconSize={32} />
                <span className="ko-shell-folder-view__name">{item.name}</span>
                {item.line ? (
                  <span className="ko-shell-folder-view__line" data-tone={item.tone ?? "muted"}>
                    {item.line}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="ko-shell-folder-view__card ko-shell-folder-view__card--message">
          {children}
        </div>
      )}
      {footer ? <p className="ko-shell-folder-view__footer">{footer}</p> : null}
    </>
  );
}

/**
 * A folder app open over the blurred desktop (boards FinCadrageDossier*): a click outside closes it, Escape too (the
 * shell's shortcuts). From the veil or Escape the shell gives focus back to what opened it; a press on another control
 * (the bars and the dock stay usable, above the veil) closes it and leaves focus to that control. So it is a dialog that
 * does not trap focus.
 */
export function FolderLayer({
  entry,
  onClose,
  onDrop,
}: {
  entry: DesktopApp;
  onClose(): void;
  /** Closes without giving focus back. */
  onDrop(): void;
}) {
  const { t } = useShellInternals();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  useEffect(() => {
    // Captured on the document: a control that stops the event still counts as outside. The veil has its own click.
    const outside = ({ target }: PointerEvent) => {
      if (target === veil.current || dialog.current?.contains(target as Node)) return;
      drop.current();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, []);
  useEffect(() => {
    dialog.current?.focus({ preventScroll: true });
  }, []);
  const route = entry.app.routes[0];
  if (!route) return null;
  const Content = lazyComponent<AppWindowProps>(route.load);
  return (
    <>
      <div ref={veil} aria-hidden="true" className="ko-shell-folder-view__veil" onClick={onClose} />
      <dialog
        ref={dialog}
        open
        tabIndex={-1}
        aria-labelledby={titleId}
        data-app={entry.key}
        className="ko-shell-folder-view"
      >
        <FolderTitle.Provider value={titleId}>
          <WindowBoundary
            app={entry.key}
            title={t(entry.app.title)}
            onReload={() => forgetComponent(route.load)}
          >
            <Suspense fallback={<Skeleton width="240px" />}>
              <Content
                appKey={entry.key}
                path={route.path}
                params={{}}
                navigate={() => undefined}
              />
            </Suspense>
          </WindowBoundary>
        </FolderTitle.Provider>
      </dialog>
    </>
  );
}
