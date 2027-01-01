import type { SidebarItem, SidebarSection, SidebarSectionProps } from "@koklo/kit";
import { Icon } from "@koklo/ui";
import { Suspense } from "react";
import type { useFrameDrag } from "../hooks/use-frame-drag.ts";
import { lazyComponent } from "../lazy-component.ts";
import { useShellInternals } from "../shell-context.tsx";
import type { DesktopApp } from "../state/desktop-catalog.ts";
import type { ShellAppInfo } from "../types.ts";
import { SectionBoundary } from "./error-boundary.tsx";
import { ModuleTile } from "./module-tile.tsx";

/** A part of the sidebar drawn by a module's component (KO-507), under the window's own entries, whatever the page. */
function Section({
  section,
  path,
  onNavigate,
}: {
  section: SidebarSection;
  path: string;
  onNavigate(path: string): void;
}) {
  const Drawn = lazyComponent<SidebarSectionProps>(section.load);
  return (
    <SectionBoundary section={section.id}>
      <Suspense fallback={null}>
        <Drawn path={path} navigate={onNavigate} />
      </Suspense>
    </SectionBoundary>
  );
}

/** The entry of the page shown: its own route, or with `within` a page under it (`/system/edit` for `/system`). */
export const isCurrent = (item: Pick<SidebarItem, "route" | "within">, path: string): boolean =>
  item.route === path ||
  (item.within === true &&
    item.route !== "/" &&
    path.startsWith(`${item.route.replace(/\/$/, "")}/`));

export interface WindowSidebarProps {
  entry: DesktopApp;
  path: string;
  /** The subtitle and the counts the host adds (KO-107). */
  info?: ShellAppInfo | undefined;
  onNavigate(path: string): void;
  /** The app's name and tile at the top move the window, like its title bar. */
  dragHandlers?: ReturnType<ReturnType<typeof useFrameDrag>["handlers"]> | undefined;
  /** Where the screen's own entries go (`WindowSidebarSection`). */
  sectionRef?: (element: HTMLElement | null) => void;
}

/**
 * The window's own sidebar: the sections of its app, from its manifest's sidebar, inside the window's frame as in any
 * desktop app (one block that moves, resizes and overlaps as a whole; rule "one window, one block" of ux-rules.md).
 * Before the app's stage, its stage under its name and a single Home entry, on the coming-up screen (KO-012,
 * FinIdeeAppAVenir).
 */
export function WindowSidebar({
  entry,
  path,
  info,
  onNavigate,
  dragHandlers,
  sectionRef,
}: WindowSidebarProps) {
  const { m, t, comingUp } = useShellInternals();
  const title = t(entry.app.title);
  const step = comingUp(entry);
  const items: readonly SidebarItem[] = step
    ? [{ id: "home", label: m["shell.comingUp.home"](), icon: "home", route: path }]
    : entry.app.sidebar.filter((item) => !info?.hidden?.includes(item.id));
  const label = (item: SidebarItem) => (step ? item.label : t(item.label));
  return (
    <nav aria-label={m["shell.sidebar.label"]({ app: title })} className="ko-shell-sidebar">
      <div className="ko-shell-sidebar__app" {...dragHandlers}>
        <ModuleTile
          color={entry.app.color ?? entry.module.color}
          icon={entry.app.icon}
          folder={entry.app.folder}
          size={40}
          iconSize={22}
        />
        <span className="ko-shell-sidebar__name">
          <span className="ko-shell-sidebar__title">{title}</span>
          {step ? <span className="ko-shell-sidebar__stage">{t(step.stage)}</span> : null}
          {!step && (info?.subtitle ?? entry.app.subtitle) ? (
            <span className="ko-shell-sidebar__stage">
              {info?.subtitle ?? t(entry.app.subtitle ?? "")}
            </span>
          ) : null}
        </span>
      </div>
      <ul className="ko-shell-sidebar__items">
        {items.map((item, index) => (
          <li key={item.id}>
            {!step && item.group && item.group !== items[index - 1]?.group ? (
              <span className="ko-shell-sidebar__group">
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
              className={`ko-shell-sidebar__item${item.icon ? "" : " ko-shell-sidebar__item--words"}`}
              aria-current={isCurrent(item, path) ? "page" : undefined}
              onClick={() => onNavigate(item.route)}
            >
              {item.icon ? (
                <Icon name={item.icon} size={20} className="ko-shell-sidebar__icon" />
              ) : null}
              <span className="ko-shell-sidebar__label">{label(item)}</span>
              {!step && info?.counts?.[item.id] !== undefined ? (
                <span className="ko-shell-sidebar__count">{info.counts[item.id]}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
      {step
        ? null
        : (entry.app.sections ?? []).map((section) => (
            <Section key={section.id} section={section} path={path} onNavigate={onNavigate} />
          ))}
      {!step && entry.app.dynamicSidebar ? (
        <div ref={sectionRef} className="ko-shell-sidebar__given" />
      ) : null}
    </nav>
  );
}
