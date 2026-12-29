import { cx, Icon, Skeleton } from "@koklo/ui";
import { type CSSProperties, type KeyboardEvent, Suspense, useId, useRef, useState } from "react";
import { forgetComponent, lazyComponent } from "../lazy-component.ts";
import { useShellInternals } from "../shell-context.tsx";
import type { DesktopApp, DesktopPageContent, DesktopWidget } from "../state/desktop-catalog.ts";
import type { ShellAppStatus, ShellProjects, WidgetProps } from "../types.ts";
import { DesktopMenu, type DesktopMenuActions } from "./desktop-menu.tsx";
import { WidgetBoundary } from "./error-boundary.tsx";
import { ModuleTile } from "./module-tile.tsx";
import { OrganizationProjects } from "./organization-projects.tsx";
import { WidgetTitleContext } from "./widget-count.tsx";

export function AppGrid({
  apps,
  status,
}: {
  apps: readonly DesktopApp[];
  status: Readonly<Record<string, ShellAppStatus>> | undefined;
}) {
  const { m, t, openApp } = useShellInternals();
  if (apps.length === 0) return null;
  return (
    <ul aria-label={m["shell.desktop.apps"]()} className="ko-shell-grid">
      {apps.map((entry) => (
        <li key={entry.key}>
          <button
            type="button"
            className="ko-shell-grid__app"
            data-app={entry.key}
            onClick={() => openApp(entry.key)}
          >
            <ModuleTile
              color={entry.app.color ?? entry.module.color}
              icon={entry.app.icon}
              folder={entry.app.folder}
              size={68}
              iconSize={32}
            />
            <span className="ko-shell-grid__name">{t(entry.app.title)}</span>
            {status?.[entry.key]?.line ? (
              <span className="ko-shell-grid__status">{status[entry.key]?.line}</span>
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The widget's own component, looked up inside its boundary so a reload loads it again. */
function WidgetContent({ entry }: { entry: DesktopWidget }) {
  const { t, openApp } = useShellInternals();
  const { widget } = entry;
  const Content = lazyComponent<WidgetProps>(widget.load);
  const action = widget.emptyState.action;
  const emptyState = {
    message: t(widget.emptyState.message),
    ...(action ? { actionLabel: t(action.label) } : {}),
  };
  return (
    <Suspense fallback={<Skeleton width="60%" />}>
      <Content
        size={entry.size}
        emptyState={emptyState}
        openEmptyStateAction={() => (action ? openApp(action.route) : undefined)}
      />
    </Suspense>
  );
}

/** A module's widget in its slot, behind its own error boundary: one widget cannot break the rest (KO-028). */
function WidgetSlot({ entry }: { entry: DesktopWidget }) {
  const { t } = useShellInternals();
  const { widget } = entry;
  // The widget may say its own title (`WidgetTitle`); the manifest's meanwhile.
  const [own, setOwn] = useState<string | undefined>(undefined);
  const title = own ?? t(widget.title);
  return (
    <section aria-label={title} className="ko-shell-widget" data-size={entry.size}>
      <h2 className="ko-shell-widget__title">
        {widget.icon ? <Icon name={widget.icon} size={18} /> : null}
        {title}
      </h2>
      <WidgetBoundary
        widget={entry.key}
        title={t(widget.title)}
        onReload={() => forgetComponent(widget.load)}
      >
        <WidgetTitleContext.Provider value={setOwn}>
          <WidgetContent entry={entry} />
        </WidgetTitleContext.Provider>
      </WidgetBoundary>
    </section>
  );
}

function PageContent({
  content,
  projects,
  status,
}: {
  content: DesktopPageContent;
  projects: ShellProjects | undefined;
  status: Readonly<Record<string, ShellAppStatus>> | undefined;
}) {
  const widgets =
    content.widgets.length > 0 ? (
      <div className="ko-shell-widgets" data-page={content.page}>
        {content.widgets.map((entry) => (
          <WidgetSlot key={entry.key} entry={entry} />
        ))}
      </div>
    ) : null;
  // The organization's page: its widgets, then its projects as icons; its apps live in the dock (FinOrg).
  if (content.page === "organization")
    return (
      <>
        {widgets}
        {projects ? <OrganizationProjects projects={projects} /> : null}
      </>
    );
  // The journey page leads with what is going on; the second page leads with its apps (FinBureauPage2).
  return content.page === "journey" ? (
    <>
      {widgets}
      <AppGrid apps={content.apps} status={status} />
    </>
  ) : (
    <>
      <AppGrid apps={content.apps} status={status} />
      {widgets}
    </>
  );
}

function PageDots(props: {
  count: number;
  current: number;
  ids: string[];
  onSelect(page: number): void;
}) {
  const { m, direction } = useShellInternals();
  const dots = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: KeyboardEvent) => {
    const forward = direction === "rtl" ? "ArrowLeft" : "ArrowRight";
    const backward = direction === "rtl" ? "ArrowRight" : "ArrowLeft";
    const step = event.key === forward ? 1 : event.key === backward ? -1 : 0;
    if (step === 0) return;
    const next = (props.current + step + props.count) % props.count;
    props.onSelect(next);
    dots.current[next]?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={m["shell.desktop.pages"]()}
      className="ko-shell-dots"
      onKeyDown={onKeyDown}
    >
      {props.ids.map((id, page) => (
        <button
          key={id}
          ref={(element) => {
            dots.current[page] = element;
          }}
          type="button"
          role="tab"
          aria-controls={id}
          aria-selected={page === props.current}
          aria-label={m["shell.desktop.page"]({ page: page + 1, count: props.count })}
          tabIndex={page === props.current ? 0 : -1}
          className="ko-shell-dots__dot"
          onClick={() => props.onSelect(page)}
        />
      ))}
    </div>
  );
}

/** The desktop in pages: journey apps first, other apps next, with dots above the dock. */
export function DesktopPages(props: {
  current: number;
  onPage(page: number): void;
  client: boolean;
  menu?: DesktopMenuActions;
  projects?: ShellProjects | undefined;
  /** Each app's line under its tile (KO-107). */
  status?: Readonly<Record<string, ShellAppStatus>> | undefined;
  /** A window is open over the desktop: its pages are emptied and out of reach, as on the boards. */
  covered: boolean;
  /** A folder is open over the desktop: its pages stay, blurred behind it, out of reach. */
  veiled?: boolean;
}) {
  const { current, onPage } = props;
  const { m, catalog } = useShellInternals();
  const base = useId();
  const pages = catalog.pages;
  const page = Math.min(current, Math.max(0, pages.length - 1));
  const ids = pages.map((content) => `${base}-${content.page}`);
  return (
    <DesktopMenu client={props.client} actions={props.menu}>
      <main
        aria-label={m["shell.desktop.label"]()}
        className={cx("ko-shell-desktop", props.covered && "is-covered")}
        inert={props.covered || props.veiled}
        // Where "Skip to content" and a closing window without opener send focus (KO-025).
        tabIndex={-1}
      >
        <div className="ko-shell-pages" style={{ "--ko-shell-page": page } as CSSProperties}>
          {pages.map((content, index) => (
            <section
              key={content.page}
              id={ids[index]}
              role={pages.length > 1 ? "tabpanel" : undefined}
              aria-label={m["shell.desktop.page"]({ page: index + 1, count: pages.length })}
              data-page={content.page}
              inert={index !== page}
              className="ko-shell-page"
            >
              <PageContent content={content} projects={props.projects} status={props.status} />
            </section>
          ))}
        </div>
        {pages.length > 1 ? (
          <PageDots count={pages.length} current={page} ids={ids} onSelect={onPage} />
        ) : null}
      </main>
    </DesktopMenu>
  );
}
