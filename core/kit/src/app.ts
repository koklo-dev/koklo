/**
 * A module's window. UI code is only referenced through lazy loaders, so the Kit's server entry stays free of any
 * UI library: the shell (`@koklo/shell`) resolves them in the browser.
 */
export type LoadComponent = () => Promise<unknown>;

export interface AppRoute {
  /** Path inside the window, relative to `/p/$projectId/<module>`, e.g. `/sprints/$sprintId`. */
  readonly path: string;
  readonly load: LoadComponent;
  /** Needed to open this route, on top of the app's permission. */
  readonly permission?: string;
}

export interface SidebarItem {
  readonly id: string;
  /** Message key `module.area.meaning`. */
  readonly label: string;
  /** Material Symbols Rounded icon name. */
  readonly icon: string;
  readonly route: string;
  readonly permission?: string;
}

export interface AppView {
  readonly routes: readonly AppRoute[];
  /** The left sidebar. */
  readonly sidebar: readonly SidebarItem[];
}

export interface AppDefinition extends AppView {
  /** Unique in the module; the main window is usually named after the module. */
  readonly id: string;
  /** Message key of the window title. */
  readonly title: string;
  readonly icon: string;
  /** Needed to see the app on the desktop. */
  readonly permission: string;
  /** What a Client space sees of this app, if anything (the client's view, ADR 0006). */
  readonly clientView?: AppView;
}

export interface App extends AppDefinition {
  readonly kind: "app";
}

export function defineApp<const Definition extends AppDefinition>(
  definition: Definition,
): Definition & { readonly kind: "app" } {
  return Object.freeze({ ...definition, kind: "app" as const });
}
