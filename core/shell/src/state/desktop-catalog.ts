import type { AnyModule, App, DesktopPage, Widget, WidgetSize } from "@koklo/kit";

/**
 * What the desktop shows, read from the enabled modules' manifests: the shell lists no app by name, so a module's
 * tile and widgets appear as soon as the module is enabled, on the page its manifest asks for.
 */
export interface DesktopApp {
  /** Unique on the desktop and used in the URL: the module id, or `module.app` for a module's second window. */
  readonly key: string;
  readonly module: AnyModule;
  readonly app: App;
  readonly page: DesktopPage;
  readonly order: number | undefined;
}

export interface DesktopWidget {
  readonly key: string;
  readonly module: AnyModule;
  readonly widget: Widget;
  readonly page: DesktopPage;
  readonly order: number | undefined;
  readonly size: WidgetSize;
}

export interface DesktopPageContent {
  readonly page: DesktopPage;
  readonly apps: readonly DesktopApp[];
  readonly widgets: readonly DesktopWidget[];
}

export interface DesktopCatalog {
  readonly apps: readonly DesktopApp[];
  /** Only pages with something on them, journey first. */
  readonly pages: readonly DesktopPageContent[];
  /** The journey apps, in their order. */
  readonly journey: readonly DesktopApp[];
  /** The middle of the dock: the journey apps, or the organization's apps (Team, Agents, Activity), in their order. */
  readonly dock: readonly DesktopApp[];
  find(key: string): DesktopApp | undefined;
}

export interface CatalogOptions {
  /** Whether the person holds a permission; everything is allowed when left out. */
  readonly can?: (permission: string) => boolean;
}

const PAGES: readonly DesktopPage[] = ["journey", "more", "organization"];

export const appKey = (module: AnyModule, app: App) =>
  app.id === module.id ? module.id : `${module.id}.${app.id}`;

/** Ordered entries first, by order; the others keep the order of the module list. */
function byOrder<T extends { readonly order: number | undefined }>(entries: readonly T[]): T[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        (a.entry.order ?? Number.POSITIVE_INFINITY) - (b.entry.order ?? Number.POSITIVE_INFINITY) ||
        a.index - b.index,
    )
    .map(({ entry }) => entry);
}

function appsOf(modules: readonly AnyModule[], can: (permission: string) => boolean) {
  return modules.flatMap((module) =>
    (module.apps ?? [])
      .filter((app) => can(app.permission))
      .map(
        (app): DesktopApp => ({
          key: appKey(module, app),
          module,
          app,
          page: app.desktop?.page ?? "more",
          order: app.desktop?.order,
        }),
      ),
  );
}

function widgetsOf(modules: readonly AnyModule[], can: (permission: string) => boolean) {
  return modules.flatMap((module) =>
    (module.widgets ?? [])
      .filter((widget) => widget.permissions.every(can))
      .map(
        (widget): DesktopWidget => ({
          key: `${module.id}.${widget.id}`,
          module,
          widget,
          page: widget.desktop?.page ?? "journey",
          order: widget.desktop?.order,
          size: widget.defaultSize ?? widget.sizes[0] ?? "medium",
        }),
      ),
  );
}

export function desktopCatalog(
  modules: readonly AnyModule[],
  options: CatalogOptions = {},
): DesktopCatalog {
  const can = options.can ?? (() => true);
  const apps = byOrder(appsOf(modules, can));
  const widgets = byOrder(widgetsOf(modules, can));
  const pages = PAGES.map((page) => ({
    page,
    apps: apps.filter((entry) => entry.page === page),
    widgets: widgets.filter((entry) => entry.page === page),
  })).filter((content) => content.apps.length > 0 || content.widgets.length > 0);
  const index = new Map(apps.map((entry) => [entry.key, entry]));
  return {
    apps,
    pages,
    journey: apps.filter((entry) => entry.page === "journey"),
    dock: apps.filter((entry) => entry.page === "journey" || entry.page === "organization"),
    find: (key) => index.get(key),
  };
}
