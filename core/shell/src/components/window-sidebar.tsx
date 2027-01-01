import {
  DELIVERABLES,
  type SidebarItem,
  type SidebarSection,
  type SidebarSectionProps,
} from "@koklo/kit";
import { Icon } from "@koklo/ui";
import { Suspense } from "react";
import type { useFrameDrag } from "../hooks/use-frame-drag.ts";
import { lazyComponent } from "../lazy-component.ts";
import { useShellInternals } from "../shell-context.tsx";
import type { DesktopApp } from "../state/desktop-catalog.ts";
import type { ShellAppInfo } from "../types.ts";
import { SectionBoundary } from "./error-boundary.tsx";
import { ModuleTile } from "./module-tile.tsx";
import { SharedSidebarHeader } from "./window-sidebar-section.tsx";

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

/** Sections drawn one after the other, under one header when they share it. */
interface SectionBlock {
  readonly key: string;
  /** The header drawn once for the block, already translated; absent for a section alone with its header. */
  readonly header?: string;
  readonly sections: readonly SidebarSection[];
}

const deliverableOrder = (section: SidebarSection) => {
  const at = (DELIVERABLES as readonly string[]).indexOf(section.id);
  return at === -1 ? DELIVERABLES.length : at;
};

/**
 * KO-1265: sections whose headers read the same (`Comment l’agence le construit` of the Data, the Architecture and the
 * Technical) are gathered where the first one stands, in the deliverables' order, under one header the window draws;
 * every other section stays where it is and draws its own.
 */
export function sectionBlocks(
  sections: readonly SidebarSection[],
  t: (key: string) => string,
): SectionBlock[] {
  const headerOf = (section: SidebarSection) =>
    section.group === undefined ? undefined : t(section.group);
  const shared = new Map<string, SidebarSection[]>();
  for (const section of sections) {
    const header = headerOf(section);
    if (header !== undefined) shared.set(header, [...(shared.get(header) ?? []), section]);
  }
  const blocks: SectionBlock[] = [];
  for (const section of sections) {
    const header = headerOf(section);
    const together = header === undefined ? undefined : shared.get(header);
    if (!together || together.length < 2 || header === undefined) {
      blocks.push({ key: section.id, sections: [section] });
    } else if (together[0] === section) {
      blocks.push({
        key: section.id,
        header,
        sections: [...together].sort((a, b) => deliverableOrder(a) - deliverableOrder(b)),
      });
    }
  }
  return blocks;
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
        : sectionBlocks(entry.app.sections ?? [], t).map((block) =>
            block.header === undefined ? (
              block.sections.map((section) => (
                <Section key={section.id} section={section} path={path} onNavigate={onNavigate} />
              ))
            ) : (
              // One header for the sections that share it, hidden while none of them has an entry to show.
              <div key={block.key} className="ko-shell-sidebar__shared">
                <ul className="ko-shell-sidebar__items" aria-hidden="true">
                  <li>
                    <span className="ko-shell-sidebar__group">{block.header}</span>
                  </li>
                </ul>
                <SharedSidebarHeader.Provider value={true}>
                  {block.sections.map((section) => (
                    <Section
                      key={section.id}
                      section={section}
                      path={path}
                      onNavigate={onNavigate}
                    />
                  ))}
                </SharedSidebarHeader.Provider>
              </div>
            ),
          )}
      {!step && entry.app.dynamicSidebar ? (
        <div ref={sectionRef} className="ko-shell-sidebar__given" />
      ) : null}
    </nav>
  );
}
