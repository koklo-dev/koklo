import { Icon } from "@koklo/ui";
import { createContext, type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";

/**
 * True inside sections that share one header the window draws (KO-1265): each of them then leaves its own header out
 * and keeps it only as its list's name for a screen reader.
 */
export const SharedSidebarHeader = createContext(false);

/** The place in the window's sidebar for the entries a screen gives itself. */
export const WindowSidebarContext = createContext<HTMLElement | null>(null);

export interface WindowSidebarEntry {
  readonly id: string;
  /** Text already in the reader's language, or typed by a person. */
  readonly label: string;
  /** At the end of the line: a number, or a short word already in the reader's language ("relu"). */
  readonly count?: number | string;
  readonly current?: boolean;
  /**
   * Material Symbols Rounded icon name, for a fixed feature the screen gives because the manifest cannot hold what goes
   * with it (the Review's deliverables, with their counts). Content (the Functional spec's groups) has none.
   */
  readonly icon?: string;
  /** The entry opens nothing yet: shown, announced as unavailable (`aria-disabled`), not clickable. */
  readonly disabled?: boolean;
  /**
   * Content listed under the entry, one step in (the groups of the Review's Functional spec under "Fonctionnel"). No
   * icon of their own; hidden when the window is too narrow for words.
   */
  readonly children?: readonly WindowSidebarEntry[];
  onSelect(): void;
}

export interface WindowSidebarSectionProps {
  /** The header above the entries. */
  readonly label: string;
  /**
   * Entries that stand on their own under the window's, without a header shown (her "Ce qui change" above the groups,
   * KO-608): `label` then only names the list for a screen reader.
   */
  readonly hideLabel?: boolean;
  readonly entries: readonly WindowSidebarEntry[];
  /** Shown above the entries, at the top of the sidebar: a deliverable's one Koklo button (KO-1305). */
  readonly lead?: ReactNode;
}

/**
 * Entries of the window's sidebar that are content, not fixed features (the Functional spec's groups), which a static
 * manifest cannot list: a screen of an app with `dynamicSidebar` renders this, and it is drawn inside the window's own
 * sidebar (rule "one window, one block"). Outside a window (a test) it is rendered where it stands. Content has no
 * icon (ux-rules.md); a fixed feature given here keeps its own.
 */
export function WindowSidebarSection({
  label,
  hideLabel,
  entries,
  lead,
}: WindowSidebarSectionProps) {
  const target = useContext(WindowSidebarContext);
  const shared = useContext(SharedSidebarHeader);
  const list = (
    <ul className="ko-shell-sidebar__items" aria-label={label}>
      {hideLabel || shared ? null : (
        <li aria-hidden="true">
          <span className="ko-shell-sidebar__group">{label}</span>
        </li>
      )}
      {entries.map((entry) => (
        <li key={entry.id}>
          <Entry entry={entry} />
          {entry.children && entry.children.length > 0 ? (
            <ul
              className="ko-shell-sidebar__items ko-shell-sidebar__items--nested"
              aria-label={entry.label}
            >
              {entry.children.map((child) => (
                <li key={child.id}>
                  <Entry entry={child} />
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
  const section = lead ? (
    <>
      {lead}
      {list}
    </>
  ) : (
    list
  );
  return target ? createPortal(section, target) : section;
}

function Entry({ entry }: { entry: WindowSidebarEntry }) {
  return (
    <button
      type="button"
      // An entry of words only (content): a phone turns a sidebar holding one into a strip (KO-811).
      className={`ko-shell-sidebar__item${entry.icon ? "" : " ko-shell-sidebar__item--words"}`}
      aria-current={entry.current ? "page" : undefined}
      aria-disabled={entry.disabled ? true : undefined}
      title={entry.label}
      onClick={entry.disabled ? undefined : entry.onSelect}
    >
      {entry.icon ? <Icon name={entry.icon} size={20} className="ko-shell-sidebar__icon" /> : null}
      <span className="ko-shell-sidebar__label">{entry.label}</span>
      {entry.count === undefined ? null : (
        <span className="ko-shell-sidebar__count">{entry.count}</span>
      )}
    </button>
  );
}
