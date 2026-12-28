import { createContext, useContext } from "react";
import { createPortal } from "react-dom";

/** The place in the window's sidebar for the entries a screen gives itself. */
export const WindowSidebarContext = createContext<HTMLElement | null>(null);

export interface WindowSidebarEntry {
  readonly id: string;
  /** Text already in the reader's language, or typed by a person. */
  readonly label: string;
  /** At the end of the line. */
  readonly count?: number;
  readonly current?: boolean;
  onSelect(): void;
}

export interface WindowSidebarSectionProps {
  /** The header above the entries. */
  readonly label: string;
  readonly entries: readonly WindowSidebarEntry[];
}

/**
 * Entries of the window's sidebar that are content, not fixed features (the Functional spec's groups), which a static
 * manifest cannot list: a screen of an app with `dynamicSidebar` renders this, and it is drawn inside the window's own
 * sidebar (rule "one window, one block"). Outside a window (a test) it is rendered where it stands. No icons: these are
 * content (ux-rules.md).
 */
export function WindowSidebarSection({ label, entries }: WindowSidebarSectionProps) {
  const target = useContext(WindowSidebarContext);
  const section = (
    <ul className="ko-shell-sidebar__items" aria-label={label}>
      <li aria-hidden="true">
        <span className="ko-shell-sidebar__group">{label}</span>
      </li>
      {entries.map((entry) => (
        <li key={entry.id}>
          <button
            type="button"
            className="ko-shell-sidebar__item"
            aria-current={entry.current ? "page" : undefined}
            title={entry.label}
            onClick={entry.onSelect}
          >
            <span className="ko-shell-sidebar__label">{entry.label}</span>
            {entry.count === undefined ? null : (
              <span className="ko-shell-sidebar__count">{entry.count}</span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
  return target ? createPortal(section, target) : section;
}
