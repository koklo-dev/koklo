import { Icon } from "@koklo/ui";
import { createContext, useContext } from "react";
import { createPortal } from "react-dom";

/** The place in the window's title bar where a screen says where it is. */
export const WindowBreadcrumbContext = createContext<HTMLElement | null>(null);

export interface WindowCrumb {
  readonly id: string;
  /** Text already in the reader's language, or typed by a person. */
  readonly label: string;
  /** Goes there; without it the step is only text. The last step is where the screen is. */
  onSelect?(): void;
}

export interface WindowBreadcrumbProps {
  /** Accessible name of the trail ("Where you are"). */
  readonly label: string;
  readonly items: readonly WindowCrumb[];
}

/**
 * The trail in the window's title bar, in place of its title ("Cadrage › Fonctionnel › Rappels › F-016", board
 * FinCadrageFonctionnalite). Outside a window (a test) it is rendered where it stands.
 */
export function WindowBreadcrumb({ label, items }: WindowBreadcrumbProps) {
  const target = useContext(WindowBreadcrumbContext);
  const trail = (
    <nav aria-label={label} className="ko-shell-trail">
      <ol>
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={item.id}>
              {index > 0 ? (
                <Icon name="chevron_right" size={18} directional className="ko-shell-trail__sep" />
              ) : null}
              {item.onSelect && !last ? (
                <button type="button" title={item.label} onClick={item.onSelect}>
                  {item.label}
                </button>
              ) : (
                <span aria-current={last ? "page" : undefined} title={item.label}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
  return target ? createPortal(trail, target) : trail;
}
