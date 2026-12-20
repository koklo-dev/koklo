/**
 * A module's window. UI code is only referenced through lazy loaders, so the Kit's server entry stays free of any
 * UI library: the shell (`@koklo/shell`) resolves them in the browser.
 */
export type LoadComponent = () => Promise<unknown>;

/**
 * The desktop's pages: `journey` is page 1, the apps of the project's journey in their order, also kept in the dock;
 * `more` is page 2, the other apps and the catalog; `organization` is the organization's only page (KO-105): its
 * widgets and the projects as icons, its apps (Team, Agents, Activity) in the dock only; `hidden` apps have no tile and
 * no place in the dock: a button on the desktop, search ⌘K or a notification opens them.
 */
export const DESKTOP_PAGES = ["journey", "more", "organization", "hidden"] as const;
export type DesktopPage = (typeof DESKTOP_PAGES)[number];

/** Where the shell puts a tile or a widget. The module says it; the shell never lists apps by name. */
export interface DesktopPlacement {
  readonly page: DesktopPage;
  /** Position on the page, lowest first (the journey order for journey apps). Unordered entries come last. */
  readonly order?: number;
}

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
  /**
   * Material Symbols Rounded icon name. Left out for entries that are content, not fixed features: a project's pages
   * (the idea's need, audience, goals…) have no icon (ux-rules.md).
   */
  readonly icon?: string;
  readonly route: string;
  readonly permission?: string;
  /**
   * Message key of a group header. The header is shown above this entry when it differs from the previous entry's
   * group (the idea's pages sit under "Your idea").
   */
  readonly group?: string;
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
  /** Message key of the line under the app's name in its left bar (the host can still replace it with a live one). */
  readonly subtitle?: string;
  /** Where its tile goes on the desktop; `{ page: "more" }` when left out. */
  readonly desktop?: DesktopPlacement;
  /**
   * The app gathers other things, like the Framing folder of deliverables: its tile is plain and shows these colours
   * (`#rrggbb`, at most 6), in place of its icon, on the desktop and in the dock.
   */
  readonly folder?: readonly string[];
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
