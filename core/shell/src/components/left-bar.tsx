import { cx, Icon } from "@koklo/ui";
import type { BarHandlers } from "../hooks/use-bar-reveal.ts";
import { useShellInternals } from "../shell-context.tsx";
import type { DesktopApp } from "../state/desktop-catalog.ts";
import { ModuleTile } from "./module-tile.tsx";

export interface LeftBarProps {
  shown: boolean;
  handlers: BarHandlers;
  entry: DesktopApp;
  path: string;
  onNavigate(path: string): void;
}

/** The floating left bar: the sections of the app in front, from its manifest's sidebar. */
export function LeftBar({ shown, handlers, entry, path, onNavigate }: LeftBarProps) {
  const { m, t } = useShellInternals();
  const title = t(entry.app.title);
  return (
    <nav
      aria-label={m["shell.leftBar.label"]({ app: title })}
      data-state={shown ? "shown" : "hidden"}
      className={cx("ko-shell-bar", "ko-shell-left-bar", !shown && "is-hidden")}
      {...handlers}
    >
      <div className="ko-shell-left-bar__app">
        <ModuleTile color={entry.module.color} icon={entry.app.icon} size={32} />
        <span className="ko-shell-left-bar__title">{title}</span>
      </div>
      <ul className="ko-shell-left-bar__items">
        {entry.app.sidebar.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="ko-shell-left-bar__item"
              aria-current={item.route === path ? "page" : undefined}
              onClick={() => onNavigate(item.route)}
            >
              <Icon name={item.icon} size={20} />
              <span>{t(item.label)}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
