import type { SidebarItem } from "@koklo/kit";
import { cx, Icon } from "@koklo/ui";
import type { BarHandlers } from "../hooks/use-bar-reveal.ts";
import { useShellInternals } from "../shell-context.tsx";
import type { DesktopApp } from "../state/desktop-catalog.ts";
import type { ShellAppInfo } from "../types.ts";
import { ModuleTile } from "./module-tile.tsx";

export interface LeftBarProps {
  shown: boolean;
  handlers: BarHandlers;
  entry: DesktopApp;
  path: string;
  /** The subtitle and the counts the host adds (KO-107). */
  info?: ShellAppInfo | undefined;
  onNavigate(path: string): void;
}

/**
 * The floating left bar: the sections of the app in front, from its manifest's sidebar. Before the app's stage, its
 * stage under its name and a single Home entry, on the coming-up screen (KO-012, FinIdeeAppAVenir).
 */
export function LeftBar({ shown, handlers, entry, path, info, onNavigate }: LeftBarProps) {
  const { m, t, comingUp } = useShellInternals();
  const title = t(entry.app.title);
  const step = comingUp(entry);
  const items: readonly SidebarItem[] = step
    ? [{ id: "home", label: m["shell.comingUp.home"](), icon: "home", route: path }]
    : entry.app.sidebar.filter((item) => !info?.hidden?.includes(item.id));
  const label = (item: SidebarItem) => (step ? item.label : t(item.label));
  return (
    <nav
      aria-label={m["shell.leftBar.label"]({ app: title })}
      data-state={shown ? "shown" : "hidden"}
      className={cx("ko-shell-bar", "ko-shell-left-bar", !shown && "is-hidden")}
      {...handlers}
    >
      <div className="ko-shell-left-bar__app">
        <ModuleTile
          color={entry.module.color}
          icon={entry.app.icon}
          folder={entry.app.folder}
          size={40}
          iconSize={22}
        />
        <span className="ko-shell-left-bar__name">
          <span className="ko-shell-left-bar__title">{title}</span>
          {step ? <span className="ko-shell-left-bar__stage">{t(step.stage)}</span> : null}
          {!step && (info?.subtitle ?? entry.app.subtitle) ? (
            <span className="ko-shell-left-bar__stage">
              {info?.subtitle ?? t(entry.app.subtitle ?? "")}
            </span>
          ) : null}
        </span>
      </div>
      <ul className="ko-shell-left-bar__items">
        {items.map((item, index) => (
          <li key={item.id}>
            {!step && item.group && item.group !== items[index - 1]?.group ? (
              <span className="ko-shell-left-bar__group">
                {info?.groupIcon ? (
                  <Icon
                    name={info.groupIcon}
                    size={16}
                    style={{ fontVariationSettings: '"FILL" 1' }}
                  />
                ) : null}
                {info?.group ?? t(item.group)}
              </span>
            ) : null}
            <button
              type="button"
              className="ko-shell-left-bar__item"
              aria-current={item.route === path ? "page" : undefined}
              onClick={() => onNavigate(item.route)}
            >
              {item.icon ? (
                <Icon name={item.icon} size={20} className="ko-shell-left-bar__icon" />
              ) : null}
              <span className="ko-shell-left-bar__label">{label(item)}</span>
              {!step && info?.counts?.[item.id] !== undefined ? (
                <span className="ko-shell-left-bar__count">{info.counts[item.id]}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
