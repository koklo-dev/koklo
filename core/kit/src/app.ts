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
  /**
   * The entry is also the current one on the pages under its route: `/system` stays highlighted on `/system/edit`
   * (KO-705). Off by default, since an entry and one of its sub-pages may both be listed.
   */
  readonly within?: boolean;
}

/**
 * The six stages of a project on a client's desktop, in order (ADR 0002, ADR 0006). The ids are the project stages'
 * (`PROJECT_STAGES` of the platform); the client reads them in her own words: Votre idée, Préparation, Votre validation,
 * Construction, Vos essais, Mise en ligne.
 */
export const JOURNEY_STAGES = [
  "idea",
  "framing",
  "validation",
  "construction",
  "acceptance",
  "delivery",
] as const;
export type JourneyStage = (typeof JOURNEY_STAGES)[number];

/** The event a client's desktop raises once the project reached a stage: what `client.waiting` apps wait for. */
export const journeyEvent = (stage: JourneyStage) => `journey.${stage}`;

export interface AppView {
  readonly routes: readonly AppRoute[];
  /** The left sidebar. */
  readonly sidebar: readonly SidebarItem[];
  /** The page the window opens on, one of its routes; its first sidebar entry (else its first route) when left out. */
  readonly start?: string;
}

/** What the shell gives the component of a sidebar section (`SidebarSection.load`). */
export interface SidebarSectionProps {
  /** The page the window shows, as its routes name it (`/functional/agenda`). */
  readonly path: string;
  /** Opens a page of the window. */
  navigate(path: string): void;
}

/**
 * A part of a window's sidebar drawn by a component, under the window's own entries: content entries a manifest cannot
 * list, and that must show whatever page the window is on (the Functional spec's groups and their state, in the client's
 * "Votre projet"). The component draws its header and entries with `WindowSidebarSection` of `@koklo/shell`.
 */
export interface SidebarSection {
  readonly id: string;
  /** Loads the component, given `SidebarSectionProps`. */
  readonly load: LoadComponent;
  /**
   * Message key of the header the section draws: sections whose headers read the same share one, drawn once by the host
   * with their entries under it in the deliverables' order (KO-1265: `Comment l’agence le construit` over the Data, the
   * Architecture and the Technical). Set by the host from a `clientGroup`'s label.
   */
  readonly group?: string;
}

export interface AppDefinition extends AppView {
  /**
   * The window's sidebar also holds entries the app's screen gives while it runs (the Functional spec's groups), with
   * `WindowSidebarSection` of `@koklo/shell`: the sidebar is drawn even when the manifest lists none.
   */
  readonly dynamicSidebar?: boolean;
  /**
   * The page shown in the app's window is kept in the desktop's address while the window is in front, so a link
   * reopens it and the browser's back button goes back to the page before.
   */
  readonly pathInUrl?: boolean;
  /**
   * Parts of the sidebar drawn by a component whatever the page (`SidebarSection`). The host fills it when it joins a
   * module's `clientGroup` to another app's client window; a module may also give its own.
   */
  readonly sections?: readonly SidebarSection[];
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
  /** `#rrggbb` of this app's tile, for a module whose apps have their own; the module's colour when left out. */
  readonly color?: string;
  /**
   * The app gathers other things, like the Framing folder of deliverables: its tile is plain and shows these colours
   * (`#rrggbb`, at most 6), in place of its icon, on the desktop and in the dock. It opens over the desktop, not in a
   * window: the screen of its first route draws the shell's `FolderView`.
   */
  readonly folder?: readonly string[];
  /** What a Client space sees of this app, if anything: the module's shared view (ADR 0006, KO-306). */
  readonly client?: ClientAppDefinition;
  /**
   * What a Client space sees of this app inside another app's client window, rather than as a tile of its own (KO-507):
   * a group of that window's sidebar, with its routes. The Functional spec joins the Idea's "Votre projet" as "Ce que fera
   * votre site", once the version is with the client.
   */
  readonly clientGroup?: ClientGroupDefinition;
}

/**
 * A module's part of another module's client window (KO-507): a header in that window's sidebar, entries under it
 * (fixed ones, and a component's), and routes inside the window. The host adds them to the joined app's client view when
 * both modules are enabled in her space and the project reached `stage`; before, nothing of it shows. The joined module
 * knows nothing of it: the routes live under `/<module id>` so they never meet the joined app's own.
 */
export interface ClientGroupDefinition {
  /** The id of the app whose client view this group joins (`idea`: her "Votre projet"). */
  readonly joins: string;
  /** Message key of the group's header in the sidebar ("Ce que fera votre site"). */
  readonly label: string;
  /**
   * The stage the project must reach before the group shows; from the start ("idea") when left out. A client's desktop
   * counts the validation as reached once a version was handed to her, whatever the current version is.
   */
  readonly stage?: JourneyStage;
  /** Needed to see the group, on top of the joined app's permission. */
  readonly permission?: string;
  /** Routes inside the joined window; every path starts with `/<module id>` (`/functional/$group`). */
  readonly routes: readonly AppRoute[];
  /** Fixed entries under the header; they point at the group's routes. Often empty when `section` draws the entries. */
  readonly sidebar: readonly SidebarItem[];
  /** The component that draws the header and the entries a manifest cannot list (`SidebarSection`). */
  readonly section?: LoadComponent;
  /**
   * One of the group's routes the joined window opens on while the group shows: what waits for her comes first (the
   * window keeps its own start page before the stage).
   */
  readonly start?: string;
  /**
   * What the group asks of her on the desktop's "waiting for your opinion" card; its `path` is inside the joined window.
   * Several reads when the group waits for her on several things (the Design: "La charte" and the screens, KO-808).
   */
  readonly attention?: ClientAttention | readonly ClientAttention[];
}

/** One line of "what waits for you" on a client's desktop, already in her words (the module translates it). */
export interface ClientAttentionItem {
  readonly id: string;
  /** The path inside the app's shared view that a click opens. */
  readonly path?: string;
  readonly title: string;
  readonly detail?: string;
  /** Material Symbols Rounded icon name. */
  readonly icon?: string;
  /** The button's text ("Relire"). */
  readonly action?: string;
  /** Said but not yet possible (signing the acceptance report before it is sent, KO-1012): shown muted, not a button. */
  readonly disabled?: boolean;
}

/**
 * What an app tells the client's desktop it is waiting for (the card "Ce qui attend votre avis"), without the host
 * knowing the module's data: the host reads the module's own read operation and hands its output to the module's
 * function, which says what waits.
 */
export interface ClientAttention {
  /** A read operation of the module, called with `{ projectId }`. */
  readonly operation: string;
  /** The verb that makes a line useful to the person (`idea.comment`): without it the host does not ask at all. */
  readonly permission: string;
  /** Loads the function that reads the operation's output and gives the lines, in the language `locale`. */
  readonly load: () => Promise<{
    readonly default: (output: unknown, locale: string) => readonly ClientAttentionItem[];
  }>;
}

/**
 * The shared view of an app, on the desktop of a Client space: its own tile, name, routes and sidebar, which show
 * what the client may read and do, never the agency's window. It follows the same rules as the app's own view
 * (routes, sidebar, permissions), and the server still gives only what her permissions allow.
 */
export interface ClientAppDefinition extends AppView {
  /** Message key of the tile's name on her desktop ("Votre projet"). */
  readonly title: string;
  /** Material Symbols Rounded icon name. */
  readonly icon: string;
  /** `#rrggbb` of the tile; the module's color when left out. */
  readonly color?: string;
  /** Needed to see the app on her desktop; the app's `permission` when left out. */
  readonly permission?: string;
  /** Message key of the line under its name in the left bar. */
  readonly subtitle?: string;
  /**
   * The window's sidebar also holds entries the screen gives while it runs (`WindowSidebarSection` of `@koklo/shell`),
   * as `AppDefinition.dynamicSidebar` does for the agency's window: her `Avancement` lists the groups of her site and
   * how many of their features are ready (KO-912).
   */
  readonly dynamicSidebar?: boolean;
  /** Position among her apps, lowest first. */
  readonly order?: number;
  /** The stage the project must reach before the app is usable; "idea" (the default) is from the start. */
  readonly stage?: JourneyStage;
  /**
   * What the "coming up" screen says while the project has not reached `stage` (KO-012): what the app will be for,
   * what is needed first, and the words under its name in the left bar ("Après votre validation"). Required when
   * `stage` is not "idea".
   */
  readonly waiting?: {
    readonly purpose: string;
    readonly need: string;
    readonly stage: string;
  };
  /** What the app asks of her on the desktop's "waiting for your opinion" card, from the module's own data. */
  readonly attention?: ClientAttention;
  /**
   * What Koklo's small window may do with this app on her desktop (KO-308): `message` names the operation Koklo prepares
   * for her as a message to the team (an irreversible operation of the module, shown as a card she sends with her own
   * click). The names of the pages Koklo speaks of are the sidebar's entries.
   */
  readonly koklo?: { readonly message?: string };
}

export interface App extends AppDefinition {
  readonly kind: "app";
}

export function defineApp<const Definition extends AppDefinition>(
  definition: Definition,
): Definition & { readonly kind: "app" } {
  return Object.freeze({ ...definition, kind: "app" as const });
}
