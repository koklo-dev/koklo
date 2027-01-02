import type { WidgetSize } from "@koklo/kit";
import type { ReactNode } from "react";
import type { AvatarTone } from "./state/people.ts";

export interface NavigateOptions {
  readonly replace?: boolean;
}

/** Props of the component a module's route loads (`export default`), rendered inside its window. */
export interface AppWindowProps {
  /** The window's app key, as in the URL. */
  readonly appKey: string;
  /** The path inside the window, such as `/sprints/2`. */
  readonly path: string;
  /** Parameters captured by `$name` segments of the route. */
  readonly params: Readonly<Record<string, string>>;
  /**
   * Goes to another path of the same window. `replace` takes the place of the current history entry, for a path that
   * follows what is being typed.
   */
  navigate(path: string, options?: NavigateOptions): void;
}

/** Props of a widget's component (`export default`). */
export interface WidgetProps {
  readonly size: WidgetSize;
  /** The widget's empty state, translated: the widget shows it with `EmptyState` when it has nothing yet. */
  readonly emptyState: { readonly message: string; readonly actionLabel?: string };
  /** Opens the window the empty state's action points to. */
  openEmptyStateAction(): void;
}

/** A project as the organization's desktop shows it: an icon with its monogram, its name and a line under it. */
export interface ShellProject {
  readonly id: string;
  readonly name: string;
  /** Under the name ("v0.1.0 · construction"). */
  readonly detail?: string | null;
  /** The colour of its monogram, `#rrggbb`; one picked from the name when left out. */
  readonly color?: string;
}

/**
 * The organization's projects as icons, after its widgets, and the "Nouveau projet" tile (KO-105, boards FinOrg and
 * FinOrgPremierJour). Shown on the page of the `organization` modules only.
 */
export interface ShellProjects {
  readonly items: readonly ShellProject[];
  onOpen(id: string): void;
  /** The "Nouveau projet" tile; none for someone who may not create projects. */
  onNew?(): void;
}

/** One of the six steps of the project on a client's desktop, with the line under it (who it is with). */
export interface ShellJourneyStep {
  readonly id: string;
  readonly label: string;
  readonly meta?: string;
}

/** What waits for the client: a line of the "Ce qui attend votre avis" card, which opens an app on a page. */
export interface ShellWaitingItem {
  readonly id: string;
  readonly app: string;
  readonly path?: string;
  readonly title: string;
  readonly detail?: string;
  /** Material Symbols Rounded icon on the app's tile. */
  readonly icon?: string;
  /** The button's text ("Relire"); a chevron when left out. */
  readonly action?: string;
  /** Said but not yet possible (KO-1012): shown muted, without a button nor a chevron. */
  readonly disabled?: boolean;
}

/**
 * The single page of a client's desktop (KO-306, boards FinMarieIdeeBureau and the stages after it): her project, in her
 * own words. The host gives every text already translated; the shell lays them out and opens the apps. The apps are
 * the shared views of the modules (`apps[].client`), given to the shell as its modules.
 */
export interface ShellClientDesktop {
  /** "Bonjour Marie". */
  readonly greeting: string;
  /** The sentence under it: where the project stands, and what she can do. */
  readonly lead: string;
  /** The window's accessible name ("Votre projet"). */
  readonly label: string;
  /** The person of the agency she talks to: their name and "Votre contact · Atelier Lumière". */
  readonly contact?: { readonly name: string; readonly detail: string; readonly tone?: AvatarTone };
  /** The six steps in order, the one the project stands at, and the list's accessible name. */
  readonly journey: {
    readonly label: string;
    readonly steps: readonly ShellJourneyStep[];
    readonly current: number;
  };
  readonly waiting: {
    readonly title: string;
    readonly items: readonly ShellWaitingItem[];
    /** Said when nothing waits: a title and a sentence. */
    readonly emptyTitle: string;
    readonly emptyText: string;
  };
  /** The card beside it ("Votre site, pas encore en ligne"). */
  readonly aside?: {
    readonly icon: string;
    readonly kicker: string;
    /** A large figure above the title ("7 sur 12", board FinMarieEssais). */
    readonly figure?: string;
    readonly title: string;
    readonly text: string;
  };
}

/** An option of a breadcrumb step that switches (another organization, another project). */
export interface CrumbOption {
  readonly id: string;
  readonly label: string;
  readonly selected?: boolean;
  onSelect(): void;
}

/** One version of the project in the badge's menu (KO-603, board FinParMenu), its texts already translated. */
export interface CrumbVersion {
  readonly id: string;
  /** "v0.2.0". */
  readonly label: string;
  /** Under the number, translated by the host: what is planned for it, or its planned go-live. */
  readonly detail?: string;
  /** Its state in words, at the end of the line: "en cadrage". */
  readonly state?: string;
}

/**
 * The badge's menu (KO-603, absorbs KO-1206): the project's open versions, the one the desktop follows checked, then the
 * actions (all the versions, a new version). The host gives every text translated, and follows the version picked.
 */
export interface CrumbVersions {
  /** The sentence above the versions, which says why to pick one; none with a single version. */
  readonly intro?: string;
  readonly items: readonly CrumbVersion[];
  /** The id of the version the desktop follows. */
  readonly followed: string | undefined;
  /** Accessible name of the list of versions. */
  readonly label: string;
  onFollow(id: string): void;
  readonly actions?: readonly {
    readonly id: string;
    readonly label: string;
    readonly icon: string;
    onSelect(): void;
  }[];
}

/** One step of the breadcrumb in the top bar, from the organization down to the project. */
export interface Crumb {
  readonly id: string;
  readonly label: string;
  /** Opens something about this step (the project's info), when there is nothing to switch. */
  readonly onSelect?: () => void;
  /** Choices shown in a menu under the step. */
  readonly options?: readonly CrumbOption[];
  /** Accessible name when the label alone is not enough ("Atelier Lumière, change organization"). */
  readonly ariaLabel?: string;
  /** The step stays in the text's colour and weight even when something follows it: the project (FinProjetPersonnes). */
  readonly strong?: boolean;
  /** A badge after the step ("v0.1.0 · en cadrage"): the project's version and stage, for the agency only. */
  readonly badge?: string;
  /** `waiting`: the badge is amber, the version waits for the client ("v0.1.0 · à valider", KO-506). */
  readonly badgeTone?: "waiting";
  /**
   * The badge's menu of versions (KO-603): the arrow of the badge then chooses the version the desktop follows, in place
   * of `options`. The client side has none: her badge stays as it is.
   */
  readonly versions?: CrumbVersions;
}

/** Extra layers a host plugs into the desktop. */
export type ShellSlot = ReactNode;

/** A notification as the bell shows it: the host renders its texts in the reader's language when it reads it. */
export interface ShellNotification {
  readonly id: string;
  /** The app a click opens (its tile is shown), and the path inside its window. */
  readonly app: string;
  readonly path?: string | null;
  readonly title: string;
  readonly detail?: string | null;
  /** What happened, as a Material Symbols icon on the app's tile ("warning"); the app's own icon when left out. */
  readonly icon?: string | null;
  /** The banner's button ("Relire"); "Ouvrir" when left out. */
  readonly action?: string | null;
  /** ISO date; the shell writes it in the reader's locale ("10:42", "hier", "9 févr."). */
  readonly createdAt: string;
  readonly unread: boolean;
}

/** The bell, its panel and the banner (KO-011, boards FinNotifications and FinToast). */
export interface ShellNotifications {
  /** Newest first. */
  readonly items: readonly ShellNotification[];
  readonly unread: number;
  /** Older ones can be loaded ("Plus ancien"). */
  readonly hasMore?: boolean;
  /** The notification that just arrived: a banner shows it, unless Do not disturb is on. */
  readonly arrived?: ShellNotification | null;
  /** The person opened it from the panel or the banner: the shell opens its app, the host marks it read. */
  onRead(item: ShellNotification): void;
  onMarkAllRead(): void;
  onLoadOlder?(): void;
  /** The banner went away (closed, opened, or after a few seconds). */
  onArrivedDone?(): void;
}

export interface ShellOrganization {
  readonly id: string;
  readonly name: string;
  /** "Propriétaire", "Invitée comme développeuse". */
  readonly detail?: string;
  /** The colour of its logo, `#rrggbb`; near black when left out. */
  readonly color?: string;
  readonly current: boolean;
}

/** The person signed in, for the avatar and its quick actions (boards FinActionsRapides, FinActionsRapidesMarie). */
export interface ShellAccount {
  readonly name: string;
  readonly image?: string | null;
  /** Under the name: "Propriétaire · Atelier Lumière". */
  readonly detail: string;
  /** A client sees neither Organization nor My agents, and Settings is "My account". */
  readonly kind: "team" | "client";
  readonly organizations?: readonly ShellOrganization[];
  onOrganization?(id: string): void;
  readonly doNotDisturb: boolean;
  /** When Do not disturb ends, ISO date: "Jusqu'à 18 h" in the quick actions and the bell's panel. */
  readonly doNotDisturbUntil?: string | null;
  /** The avatar's colour; one picked from the name when left out. */
  readonly tone?: AvatarTone;
  onDoNotDisturbChange(on: boolean): void;
  /** Where My agents opens (team only): an app, and a path inside its window. */
  readonly agents?: { readonly app: string; readonly path?: string };
  /** Pages of the operator's own (privacy, legal notice): links in the account menu, texts already translated. */
  readonly links?: readonly {
    readonly label: string;
    readonly href: string;
    readonly icon?: string;
  }[];
  onSignOut(): void;
}

/** One result of search ⌘K from a module's `search` operation, its texts already in the reader's language. */
export interface ShellSearchItem {
  readonly id: string;
  readonly title: string;
  /** Where it sits, from its app: "Tickets › Sprint 2 · en relecture". */
  readonly detail?: string | null;
  /** The tile's colour when the item has its own, a deliverable of a folder app ("#2563eb"); the app's otherwise. */
  readonly color?: string | null;
  /** What the result is, as a Material Symbols icon on its app's tile ("description"); the app's icon otherwise. */
  readonly icon?: string | null;
  readonly app: string;
  readonly path?: string;
}

/** The results of one module: the shell shows every module's results in one "In the project" group. */
export interface ShellSearchGroup {
  readonly module: string;
  readonly items: readonly ShellSearchItem[];
}

/** The modules' results for a query; the shell adds the matching apps and "Ask Koklo". */
export type ShellSearch = (
  query: string,
  signal: AbortSignal,
) => Promise<readonly ShellSearchGroup[]>;

/**
 * Where an app stands in the project, under its tile on the project's desktop and under its name in search ⌘K ("Sprint
 * 2 · 9 sur 14 terminés"). `current` marks
 * the apps of the project's stage (Tickets and Versions while it is built): search suggests them when the query
 * names no app.
 */
export interface ShellAppStatus {
  /** The line under the app's tile and in search; none when the app has nothing to say yet. */
  readonly line?: string;
  readonly current?: boolean;
}

/** What the window's sidebar adds to an app's sections, given by the host (KO-107, board FinProjetPersonnes). */
export interface ShellAppInfo {
  /** Under the app's name (the app's one-line purpose). */
  readonly subtitle?: string;
  /** A count at the end of a section, by sidebar item id ("Personnes", 4). */
  readonly counts?: Readonly<Record<string, number>>;
  /**
   * Sidebar item ids the person does not get: the sidebar leaves them out. For content the person may not read (the
   * idea's internal pages are not given to the client side), where a static manifest cannot know.
   */
  readonly hidden?: readonly string[];
  /** Replaces the group header the manifest gives the sections (already translated): the client side reads "Votre idée". */
  readonly group?: string;
  /** An icon drawn filled before that header. */
  readonly groupIcon?: string;
}

/** A project's sync with git, as the top bar shows it (KO-019): the `sync.status` operation's answer. */
export interface ShellSyncStatus {
  readonly status: "idle" | "pending" | "syncing" | "retrying" | "blocked";
  /** Changes saved in Koklo, not committed yet. */
  readonly pending: number;
  readonly conflicts: number;
  readonly committedSha: string | null;
  readonly lastError: string | null;
  /** ISO 8601: when the next try happens, while retrying. */
  readonly retryAt: string | null;
  /** The last commit's page, linked once everything is up to date. */
  readonly commitUrl?: string;
}

/** The open project's sync, given by the host; the shell shows it at the start of the top bar's end island. */
export interface ShellSync {
  /** Undefined while loading: nothing is shown. */
  readonly status: ShellSyncStatus | undefined;
  /** "Retry" after a failure: the host calls `sync.retry`. */
  onRetry(): void;
  /** The app whose window settles conflicts, opened by "Show" (its window renders `ConflictList`). */
  readonly conflictsApp: string;
}

/** An item changed both in Koklo and in git: the `conflicts.list` operation's entries. */
export interface ShellConflict {
  readonly id: string;
  /** The item's key, e.g. `F-003`. */
  readonly key: string;
  /** Its title, when the host can tell it. */
  readonly title?: string;
  /** The fields that differ; `*` for the whole item (created or deleted on one side). */
  readonly fields: readonly string[];
  /** Koklo's value, `null` when deleted in Koklo. */
  readonly ours: Readonly<Record<string, unknown>> | null;
  /** Git's value, `null` when deleted in git. */
  readonly theirs: Readonly<Record<string, unknown>> | null;
  /** The git commit the other value comes from. */
  readonly theirsSha: string;
}

/**
 * Where the person is on the desktop, for Koklo's panel (KO-206): the open app and the page of it they are on. It only
 * tells Koklo what "this page" means; it grants nothing.
 */
export interface KokloPanelContext {
  /** The open app's module id (`idea`); null on the desktop, with no window open. */
  readonly app: string | null;
  /** The window's title, in the person's language. */
  readonly appTitle: string | null;
  /** The route inside the app (`/pour-qui`). */
  readonly route: string | null;
  /** The title of the open page, in the person's language: what the page told (`useKokloPage`), else its sidebar entry. */
  readonly page: string | null;
  /** The ids of what the open page shows, as its window published them (`useKokloPage`, KO-505). */
  readonly subject?: Readonly<Record<string, string>> | undefined;
}

/**
 * How Koklo stands on the desktop: the side panel, enlarged over the desktop, a small floating window (KO-207), or
 * docked beside the window in front (KO-209). One at a time.
 */
export type KokloPanelMode = "panel" | "expanded" | "small" | "beside";

/** What the shell gives the function that draws Koklo's panel. */
export interface KokloPanelApi {
  /** How Koklo stands now; `context` is then what the window beside it, or the one in front, holds. */
  readonly mode: KokloPanelMode;
  /** The panel is enlarged over the desktop ("Koklo en plein écran"): `mode` is `expanded`. */
  readonly expanded: boolean;
  readonly context: KokloPanelContext;
  /** The open project; undefined on an organization's desktop. */
  readonly projectId: string | undefined;
}
